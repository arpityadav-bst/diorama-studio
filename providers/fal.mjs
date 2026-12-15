// fal.ai adapter (the default provider). Model ids and list prices come from config/models.json (see FAL.md).
// Short jobs use the sync endpoint https://fal.run/<id>; long jobs (music, image to 3D) use the queue
// https://queue.fal.run/<id> and poll the status_url it returns. Every output is downloaded into the cache at once.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, deliver, download, readKey, scrub } from "./contract.mjs";
import { normaliseTimestamps, validateWords } from "./words.mjs";

const MODELS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "config", "models.json");
export const loadModels = () => JSON.parse(fs.readFileSync(MODELS_FILE, "utf8")).fal;

const SIZES = { "9:16": { width: 2160, height: 3840 }, "16:9": { width: 3840, height: 2160 }, "1:1": { width: 2048, height: 2048 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const urlOf = (v) => (typeof v === "string" ? v : v?.url);

/**
 * @param {import("./contract.mjs").ContextOptions & {pollMs?: number, timeoutMs?: number}} o
 * @returns {import("./contract.mjs").Provider}
 */
export function createProvider(o) {
  const ctx = createContext({ ...o, provider: "fal" });
  const models = o.models ?? loadModels();
  const pollMs = o.pollMs ?? 2000;
  const timeoutMs = o.timeoutMs ?? 15 * 60 * 1000;
  const outDirOf = (opts) => opts.outDir ?? ctx.videoDir;

  function getKey() {
    const key = ctx.key ?? readKey("FAL_KEY");
    if (!key) throw new Error("FAL_KEY is not set: run `node doctor.mjs` and follow its fix line");
    return key;
  }

  async function request(url, init, key) {
    const res = await ctx.fetch(url, init);
    if (res.ok) return res.json();
    const body = scrub((await res.text().catch(() => "")).slice(0, 300), key);
    let hint = "";
    if (res.status === 401 || res.status === 403) hint = " (check FAL_KEY with `node doctor.mjs`)";
    else if (/balance|credit|payment|funds/i.test(body)) hint = " (the fal balance is empty: top up at https://fal.ai/dashboard/billing, then run again; finished steps are cached)";
    throw new Error(`fal ${res.status}${hint}: ${body}`);
  }

  /** One fal call. queue=true uses the queue API and polls until COMPLETED. */
  async function falCall(id, input, queue = false) {
    const key = getKey();
    const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
    const init = { method: "POST", headers, body: JSON.stringify(input) };
    if (!queue) return request(`https://fal.run/${id}`, init, key);
    const sub = await request(`https://queue.fal.run/${id}`, init, key);
    const t0 = Date.now();
    for (;;) {
      const st = await request(sub.status_url, { headers }, key);
      if (st.status === "COMPLETED") break;
      if (st.status === "FAILED" || st.error) throw new Error(`fal job failed: ${scrub(JSON.stringify(st).slice(0, 300), key)}`);
      if (Date.now() - t0 > timeoutMs) throw new Error(`fal job timed out after ${timeoutMs / 1000}s (request ${sub.request_id})`);
      await sleep(pollMs);
    }
    return request(sub.response_url, { headers }, key);
  }

  return {
    async voice({ text, voice = "Chris", language, outDir, ...extra }) {
      if (!text || !text.trim()) throw new Error("voice: text is empty");
      const m = extra.speed ? models.voiceSpeed : models.voice; // only multilingual-v2 takes a speed (FAL.md)
      const inputs = { text, voice, timestamps: true, ...(language ? { language_code: language } : {}), ...extra };
      const r = await ctx.run({
        model: m.id, job: "voice", inputs, estimateUsd: (text.length / 1000) * m.usd,
        call: async (dir) => {
          const res = await falCall(m.id, inputs);
          const audio = urlOf(res.audio);
          if (!audio) throw new Error("voice: fal returned no audio url");
          await download(ctx.fetch, audio, path.join(dir, "vo.mp3"));
          fs.writeFileSync(path.join(dir, "timestamps.json"), JSON.stringify(res.timestamps ?? null));
          return { files: { vo: "vo.mp3", timestamps: "timestamps.json" } };
        },
      });
      // Normalise and validate on every run, cached or not, so a bad result is never passed on silently.
      const { words, level } = normaliseTimestamps(JSON.parse(fs.readFileSync(r.files.timestamps, "utf8")));
      validateWords(words, text, ctx.probeDuration(r.files.vo));
      const dir = outDirOf({ outDir });
      const vo = deliver(r.files.vo, dir, "vo.mp3");
      const wordsFile = path.join(dir, "words.json");
      fs.writeFileSync(wordsFile, JSON.stringify(words, null, 1));
      return { files: { vo, words: wordsFile }, usd: r.usd, cached: r.cached, meta: { level, count: words.length } };
    },

    async music({ prompt, seconds = 60, instrumental = true, outDir }) {
      // One call at full length: fal bills music by the started minute.
      const m = models.music;
      const ms = Math.round(Math.min(600, Math.max(3, seconds)) * 1000);
      const inputs = { prompt, music_length_ms: ms, force_instrumental: instrumental };
      const r = await ctx.run({
        model: m.id, job: "music", inputs, estimateUsd: Math.ceil(ms / 60000) * m.usd,
        call: async (dir) => {
          const res = await falCall(m.id, inputs, true);
          const url = urlOf(res.audio);
          if (!url) throw new Error("music: fal returned no audio url");
          await download(ctx.fetch, url, path.join(dir, "music.mp3"));
          return { files: { music: "music.mp3" } };
        },
      });
      return { ...r, files: { music: deliver(r.files.music, outDirOf({ outDir }), "music.mp3") } };
    },

    async sfx({ text, seconds = 3, name, outDir }) {
      const m = models.sfx;
      const dur = Math.min(22, Math.max(0.5, seconds));
      const inputs = { text, duration_seconds: dur };
      const slug = name ?? (text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sfx");
      const r = await ctx.run({
        model: m.id, job: "sfx", inputs, estimateUsd: dur * m.usd,
        call: async (dir) => {
          const res = await falCall(m.id, inputs);
          const url = urlOf(res.audio);
          if (!url) throw new Error("sfx: fal returned no audio url");
          await download(ctx.fetch, url, path.join(dir, "sfx.mp3"));
          return { files: { sfx: "sfx.mp3" } };
        },
      });
      return { ...r, files: { sfx: deliver(r.files.sfx, outDirOf({ outDir }), path.join("sfx", `${slug}.mp3`)) } };
    },

    async image({ prompt, aspect = "9:16", cheap = false, resolution = "1K", outDir }) {
      const m = cheap ? models.imageCheap : models.image;
      const inputs = cheap
        ? { prompt, image_size: SIZES[aspect] ?? SIZES["9:16"], num_images: 1 }
        : { prompt, aspect_ratio: aspect, resolution, num_images: 1, output_format: "png" };
      const usd = cheap ? m.usd : m.usd * (resolution === "4K" ? 2 : 1);
      const r = await ctx.run({
        model: m.id, job: "image", inputs, estimateUsd: usd,
        call: async (dir) => {
          const res = await falCall(m.id, inputs);
          const url = urlOf(res.images?.[0]);
          if (!url) throw new Error("image: fal returned no image url");
          await download(ctx.fetch, url, path.join(dir, "image.png"));
          return { files: { image: "image.png" }, meta: { url } };
        },
      });
      return { ...r, files: { image: deliver(r.files.image, outDirOf({ outDir }), "image.png") } };
    },

    async transcribe({ audioPath, language = "en", outDir }) {
      // the VO heard back (DRYRUN-2 row 6): fal whisper on the voice file, cached by its bytes
      const m = models.transcribe, buf = fs.readFileSync(audioPath), sha = (await import("node:crypto")).createHash("sha256").update(buf).digest("hex");
      const r = await ctx.run({
        model: m.id, job: "transcribe", inputs: { audio: `sha256:${sha}`, language }, estimateUsd: 0.01,
        call: async (dir) => {
          const res = await falCall(m.id, { audio_url: `data:audio/mpeg;base64,${buf.toString("base64")}`, language, task: "transcribe", chunk_level: "word" }, true);
          fs.writeFileSync(path.join(dir, "transcript.json"), JSON.stringify({ text: res.text, chunks: res.chunks ?? [] }));
          return { files: { transcript: "transcript.json" } };
        },
      });
      return { ...r, files: { transcript: deliver(r.files.transcript, outDirOf({ outDir }), "transcript.json") } };
    },
    async imageTo3d({ imageUrl, imagePath, outDir, cheap = false }) {
      // cheap: Hunyuan 3D rapid ($0.225) instead of Tripo h3.5 with standard texture ($0.40)
      const m = cheap ? models.imageTo3dCheap : models.imageTo3d;
      let url = imageUrl;
      let hashInput = imageUrl;
      if (!url && imagePath) {
        const buf = fs.readFileSync(imagePath);
        const ext = path.extname(imagePath).slice(1).toLowerCase().replace("jpg", "jpeg") || "png";
        url = `data:image/${ext};base64,${buf.toString("base64")}`;
        hashInput = `sha256:${(await import("node:crypto")).createHash("sha256").update(buf).digest("hex")}`;
      }
      if (!url) throw new Error("imageTo3d: give imageUrl or imagePath");
      const inputs = cheap ? { input_image_url: url } : { image_url: url, texture: "standard" };
      const hashed = cheap ? { input_image_url: hashInput } : { ...inputs, image_url: hashInput };
      const r = await ctx.run({
        model: m.id, job: "imageTo3d", inputs: hashed, estimateUsd: m.usd,
        call: async (dir) => {
          const res = await falCall(m.id, inputs, true);
          const glb = urlOf(res.model_mesh) ?? urlOf(res.model_glb);
          if (!glb) throw new Error("imageTo3d: fal returned no model_mesh url");
          await download(ctx.fetch, glb, path.join(dir, "model.glb"));
          return { files: { model: "model.glb" } };
        },
      });
      return { ...r, files: { model: deliver(r.files.model, outDirOf({ outDir }), "model.glb") } };
    },
  };
}
