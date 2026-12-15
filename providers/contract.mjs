// Provider adapter contract and the shared pieces every adapter uses: key lookup, cache, cost ledger, cost cap.
//
// An adapter module exports createProvider(ctxOptions) returning an object with these jobs. Every job resolves to
// { files: {name: absolutePath}, usd, cached } and copies its outputs into opts.outDir (default: the video folder).
//
/**
 * @typedef {Object} ContextOptions
 * @property {string} videoDir         the video's data folder; holds cache/ and cost.csv
 * @property {number} [capUsd=5]       spend cap for this video; a call that would pass it is refused
 * @property {typeof fetch} [fetch]    injected fetch (tests pass a mock)
 * @property {string} [key]            API key; when absent it is read from the environment or ~/.diorama-studio/.env
 * @property {(file: string) => (number|null)} [probeDuration]  audio length in seconds (default: ffprobe)
 *
 * @typedef {{w: string, s: number, e: number}} Word   one spoken word, start and end in seconds
 *
 * @typedef {Object} Provider
 * @property {(o: {text: string, voice?: string, language?: string, outDir?: string}) => Promise<Result>} voice
 *           writes vo.mp3 + words.json ([Word], validated against the script)
 * @property {(o: {prompt: string, seconds: number, outDir?: string}) => Promise<Result>} music   writes music.mp3
 * @property {(o: {text: string, seconds: number, name?: string, outDir?: string}) => Promise<Result>} sfx
 *           writes sfx/<name>.mp3
 * @property {(o: {prompt: string, aspect?: string, cheap?: boolean, outDir?: string}) => Promise<Result>} image
 *           writes image.png
 * @property {(o: {imageUrl?: string, imagePath?: string, outDir?: string}) => Promise<Result>} imageTo3d
 *           writes model.glb
 *
 * @typedef {{files: Object<string, string>, usd: number, cached: boolean, meta?: any}} Result
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const DEFAULT_CAP_USD = 5;
const LEDGER_HEAD = "time,provider,model,job,inputs_hash,usd,cached\n";

/** Reads a key from the environment, else from ~/.diorama-studio/.env. Never logs or writes it. */
export function readKey(name, homeDir = os.homedir()) {
  if (process.env[name]) return process.env[name].trim();
  const file = path.join(homeDir, ".diorama-studio", ".env");
  if (!fs.existsSync(file)) return null;
  const m = fs.readFileSync(file, "utf8").match(new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\r\\n]*)`, "m"));
  return m ? m[1].trim() || null : null;
}

/** JSON with sorted keys, so the same inputs always hash the same. */
export function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export const hashOf = (provider, model, inputs) =>
  crypto.createHash("sha256").update(stableJson({ provider, model, inputs })).digest("hex");

/** Removes anything that looks like the key from a message before it is shown. */
export function scrub(text, key) {
  let s = String(text);
  if (key) for (const part of [key, ...key.split(":")]) if (part.length >= 6) s = s.split(part).join("<hidden>");
  return s;
}

export function ledgerPath(videoDir) { return path.join(videoDir, "cost.csv"); }

/** Sum of the usd column of cost.csv. */
export function ledgerTotal(videoDir) {
  const f = ledgerPath(videoDir);
  if (!fs.existsSync(f)) return 0;
  return fs.readFileSync(f, "utf8").split(/\r?\n/).slice(1).filter(Boolean)
    .reduce((t, line) => t + (Number(line.split(",")[5]) || 0), 0);
}

export function appendLedger(videoDir, row) {
  const f = ledgerPath(videoDir);
  if (!fs.existsSync(f)) fs.writeFileSync(f, LEDGER_HEAD);
  const cells = [row.time ?? new Date().toISOString(), row.provider, row.model, row.job, row.hash, row.usd.toFixed(4), row.cached ? 1 : 0];
  fs.appendFileSync(f, cells.map((c) => String(c).replace(/[,\r\n]/g, " ")).join(",") + "\n");
}

/** Default audio length probe: ffprobe, or null when it is not available. */
export function ffprobeDuration(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const d = Number((r.stdout || "").trim());
  return r.status === 0 && d > 0 ? d : null;
}

/** Downloads one output URL (or data: URI) to dest at once, because provider URLs are temporary. */
export async function download(fetchImpl, url, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (url.startsWith("data:")) {
    fs.writeFileSync(dest, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
    return dest;
  }
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`download failed (${res.status}) for an output file`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

/**
 * Builds the shared context: run(job) does cache lookup, cap check, the call, and the ledger row.
 * @param {ContextOptions & {provider: string}} o
 */
export function createContext(o) {
  if (!o.videoDir) throw new Error("videoDir is required");
  fs.mkdirSync(o.videoDir, { recursive: true });
  const ctx = {
    provider: o.provider,
    videoDir: o.videoDir,
    capUsd: o.capUsd ?? DEFAULT_CAP_USD,
    fetch: o.fetch ?? globalThis.fetch,
    key: o.key,
    probeDuration: o.probeDuration ?? ffprobeDuration,
    /**
     * @param {{model: string, job: string, inputs: any, estimateUsd: number,
     *          call: (cacheDir: string) => Promise<{files: Object<string,string>, meta?: any}>}} j
     *   call() must write its outputs into cacheDir and return their file names (relative to cacheDir).
     */
    async run(j) {
      const hash = hashOf(ctx.provider, j.model, j.inputs);
      const dir = path.join(ctx.videoDir, "cache", hash);
      const metaFile = path.join(dir, "meta.json");
      const base = { provider: ctx.provider, model: j.model, job: j.job, hash };
      if (fs.existsSync(metaFile)) {
        const m = JSON.parse(fs.readFileSync(metaFile, "utf8"));
        appendLedger(ctx.videoDir, { ...base, usd: 0, cached: true });
        return { files: absolute(dir, m.files), meta: m.meta, usd: 0, cached: true, dir };
      }
      const spent = ledgerTotal(ctx.videoDir);
      if (spent + j.estimateUsd > ctx.capUsd + 1e-9) {
        throw new Error(`cost cap: ${j.job} would cost about $${j.estimateUsd.toFixed(2)}, and $${spent.toFixed(2)} of the ` +
          `$${ctx.capUsd.toFixed(2)} cap is already spent on this video. Raise the cap only with the user's yes.`);
      }
      fs.mkdirSync(dir, { recursive: true });
      const res = await j.call(dir);
      appendLedger(ctx.videoDir, { ...base, usd: j.estimateUsd, cached: false });
      fs.writeFileSync(metaFile, JSON.stringify({ ...base, files: res.files, meta: res.meta ?? null, usd: j.estimateUsd }, null, 2));
      return { files: absolute(dir, res.files), meta: res.meta, usd: j.estimateUsd, cached: false, dir };
    },
  };
  return ctx;
}

function absolute(dir, files) {
  return Object.fromEntries(Object.entries(files || {}).map(([k, v]) => [k, path.join(dir, v)]));
}

/** Copies a cached file into the output folder under the contract's name. */
export function deliver(src, outDir, name) {
  const dest = path.join(outDir, name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return dest;
}
