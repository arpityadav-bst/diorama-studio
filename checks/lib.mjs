// Shared helpers for the checks: one result reporter (every FAIL line carries its exact fix; exit 1 on any FAIL),
// markdown table parsing for brief.md, the caption fonts' glyph sets (read from the bundled WOFF files) and the
// accepted-issues list (accepted.json, QA-05: each entry has a reason; a check skips what is accepted).
import fs from "fs";
import path from "path";
import zlib from "zlib";
import os from "os";
import { fileURLToPath } from "url";
import { stage } from "../engine/runstate.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ENGINE = path.join(ROOT, "engine");

export const CHECKS = ["brief_check", "vo_check", "engage_check", "asset_check", "scene_probe", "render_qa", "release_check"];
export const reporter = (name, dir) => {
  const acc = dir && fs.existsSync(path.join(dir, "accepted.json")) ? JSON.parse(fs.readFileSync(path.join(dir, "accepted.json"), "utf8")) : [];
  const fails = [], warns = [], notes = [];
  const used = new Set(), accepted = (id) => { const a = acc.find((x) => x.check === name && (x.id === id || (x.prefix && id.startsWith(x.prefix)))); if (a) used.add(a); return a; };
  return {
    fail(id, msg, fix) { const a = accepted(id); if (a) notes.push(`accepted ${id}: ${a.reason}`); else fails.push(`FAIL ${id}: ${msg}\n     fix: ${fix}`); },
    warn(id, msg) { warns.push(`warn ${id}: ${msg}`); },
    note(msg) { notes.push(msg); },
    end(summary = "") {
      // an accepted entry that names no checker, or that matched nothing in this run, is a typo or stale (DRYRUN-4 row 11)
      for (const a of acc) {
        if (!CHECKS.includes(a.check)) warns.push(`warn accepted: entry ${JSON.stringify(a)} names no checker; "check" is one of ${CHECKS.join(", ")} (example: { "check": "scene_probe", "id": "hold.s3", "reason": "..." })`);
        else if (a.check === name && !used.has(a)) warns.push(`warn accepted: entry ${a.id ?? a.prefix} matched nothing in this run; the id is the FAIL line's id, word for word`);
      }
      for (const l of [...notes, ...warns, ...fails]) console.log(l);
      console.log(fails.length ? `${name}: FAIL (${fails.length})${summary ? ", " + summary : ""}` : `${name}: PASS${summary ? ", " + summary : ""}`);
      if (!fails.length && dir && fs.existsSync(dir)) stage(dir, name, { summary }); // run.json: a resume skips a passed check (DRYRUN-1 row 18)
      process.exit(fails.length ? 1 : 0);
    },
  };
};

/** markdown sections: { heading: lines[] } (## headings) and tables under a heading as row objects */
export const sections = (md) => {
  const out = {}; let cur = "_top";
  for (const l of md.split(/\r?\n/)) { const m = /^##\s+(.*)$/.exec(l); if (m) { cur = m[1].trim().toLowerCase(); out[cur] = []; } else (out[cur] ??= []).push(l); }
  return out;
};
export const table = (lines = []) => {
  const rows = lines.map((l, i) => ({ l: l.trim(), i })).filter((r) => r.l.startsWith("|"));
  if (rows.length < 2) return [];
  const cells = (l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const head = cells(rows[0].l).map((h) => h.toLowerCase());
  return rows.slice(2).map((r) => Object.fromEntries([...head.map((h, k) => [h, cells(r.l)[k] ?? ""]), ["_line", r.i]]));
};

/** the set of code points covered by a WOFF (1.0) font's cmap (formats 4 and 12) */
export const woffGlyphs = (file) => {
  const b = fs.readFileSync(file), n = b.readUInt16BE(12);
  let cmap = null;
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, tag = b.toString("latin1", o, o + 4), off = b.readUInt32BE(o + 4), comp = b.readUInt32BE(o + 8), orig = b.readUInt32BE(o + 12);
    if (tag === "cmap") { const d = b.subarray(off, off + comp); cmap = comp < orig ? zlib.inflateSync(d) : d; }
  }
  const set = new Set();
  if (!cmap) return set;
  const nt = cmap.readUInt16BE(2);
  for (let i = 0; i < nt; i++) {
    const off = cmap.readUInt32BE(4 + i * 8 + 4), fmt = cmap.readUInt16BE(off);
    if (fmt === 4) {
      const segX2 = cmap.readUInt16BE(off + 6), ends = off + 14, starts = ends + segX2 + 2;
      for (let s = 0; s < segX2 / 2; s++) { const e = cmap.readUInt16BE(ends + 2 * s), st = cmap.readUInt16BE(starts + 2 * s); for (let c = st; c <= e && c !== 0xffff; c++) set.add(c); }
    } else if (fmt === 12) {
      const ng = cmap.readUInt32BE(off + 12);
      for (let g = 0; g < ng; g++) { const p = off + 16 + g * 12, st = cmap.readUInt32BE(p), e = cmap.readUInt32BE(p + 4); for (let c = st; c <= e; c++) set.add(c); }
    }
  }
  return set;
};
export const captionGlyphs = () => {
  const dir = path.join(ENGINE, "public", "fonts"), all = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".woff"))) for (const c of woffGlyphs(path.join(dir, f))) all.add(c);
  return all;
};
export const EM = "\u2014";
export const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'.,-]*/gu) ?? []).filter((w) => /[\p{L}\p{N}]/u.test(w));
export const readJSON = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

// ---- the one length contract (DRYRUN-1 row 7): brief_check and vo_check share it ----
// A video of L seconds = head + spoken words + tail. The words that fit are (L - head - tail) x the voice's measured
// words per second (providers/run.mjs voice writes it to ~/.diorama-studio/config.json voices), else the language's
// rate in config/languages.json. Both checks allow the same tolerance.
export const LENGTH = { tol: 0.06, head: 0.4, tail: 1.2, endcard: 3.1 }; // endcard: the caption clears (0.6 s) and the card holds 2.5 s
export const userConfig = () => { const p = path.join(os.homedir(), ".diorama-studio", "config.json"); return fs.existsSync(p) ? readJSON(p) : {}; };
export const PACE = readJSON(path.join(ROOT, "config", "pace.json"));
/** the delivered rate: the voice's measured (or stock) rate, and the speed it is read at to reach the pace contract
 *  (config/pace.json: a voice under wps[0] is sped up toward target, at most maxSpeed); a take at that speed is
 *  measured and cached under `<voice>|<lang>@<speed>` and wins once it exists */
export const voiceRate = (voice, lang) => {
  const LANG = readJSON(path.join(ROOT, "config", "languages.json")), V = userConfig().voices ?? {}, v = V[`${voice}|${lang}`];
  const base = v?.wps ? { wps: v.wps, from: `measured on ${voice} (${v.words} words)` } : { wps: LANG[lang]?.wps ?? 2.95, from: `config/languages.json ${lang}` };
  if (base.wps >= PACE.wps[0]) return { ...base, speed: 1 };
  // the speed model reads at its own base rate (George: 2.54 words/s on the default model, 2.92 on the speed model at
  // 1.0, so 1.18 overshot to 3.45): a measured sped take gives that base, and the next speed is solved from it
  const sped = Object.entries(V).filter(([k, x]) => k.startsWith(`${voice}|${lang}@`) && x.wps).map(([k, x]) => x.wps / Number(k.split("@")[1]));
  const mBase = sped.length ? sped.reduce((a, b) => a + b, 0) / sped.length : base.wps;
  // two or more measured speeds: a straight line through (speed, words/s) is solved for the target (takes are not
  // proportional: 2.74 at 1.03 and 3.45 at 1.18 on one voice)
  const pts = Object.entries(V).filter(([k, x]) => k.startsWith(`${voice}|${lang}@`) && x.wps).map(([k, x]) => [Number(k.split("@")[1]), x.wps]);
  // a measured speed already inside the band is kept (the closest to target): a rerun hits the cached take
  const good = pts.filter((p) => p[1] >= PACE.wps[0] && p[1] <= PACE.wps[1]).sort((x, y) => Math.abs(x[1] - PACE.target) - Math.abs(y[1] - PACE.target))[0];
  if (good) { const m = V[`${voice}|${lang}@${good[0]}`]; return { wps: m.wps, speed: good[0], from: `measured on ${voice} at speed ${good[0]} (${m.words} words)` }; }
  let raw = PACE.target / mBase;
  if (pts.length >= 2) {
    const n = pts.length, sx = pts.reduce((a, p) => a + p[0], 0) / n, sy = pts.reduce((a, p) => a + p[1], 0) / n;
    const a = pts.reduce((q, p) => q + (p[0] - sx) * (p[1] - sy), 0) / Math.max(1e-6, pts.reduce((q, p) => q + (p[0] - sx) ** 2, 0));
    if (a > 0.1) raw = sx + (PACE.target - sy) / a;
  }
  const speed = +Math.max(0.9, Math.min(PACE.maxSpeed, raw)).toFixed(2);
  const m = V[`${voice}|${lang}@${speed}`];
  return m?.wps ? { wps: m.wps, speed, from: `measured on ${voice} at speed ${speed} (${m.words} words)` } : { wps: +(pts.length >= 2 ? PACE.target : mBase * speed).toFixed(3), speed, from: `${sped.length ? `the speed model measured on ${voice}` : base.from}, read at speed ${speed}` };
};
/** words that fit L seconds; a branded video reserves the end card's 2.5 s hold instead of the plain tail */
export const wordsFor = (len, wps, endcard = false) => Math.max(1, (len - LENGTH.head - (endcard ? LENGTH.endcard : LENGTH.tail)) * wps);
