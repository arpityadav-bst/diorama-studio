// Render a video folder with the engine. Bundles once, then stills or the full video.
//   node render.mjs <videoDir> preview            one small still in the middle of every shot, on one contact sheet
//        (work/stills/sheet.jpg, scale 0.3): fix the plan here, before the one full render
//   node render.mjs <videoDir> stills <f1,f2,...> [--out <dir>] [--scale 0.5] [--no-captions]
//   node render.mjs <videoDir> video [--frames a-b] [--chunk 600] [--fresh]
// The full render is chunked (work/chunks/c<a>-<b>.mp4, silent): a crash or a closed window loses one chunk at most;
// rerun the same command and finished chunks are kept (RND-02). The chunks are joined without a re-encode into
// work/raw.mp4; encode.mjs adds the audio and makes the delivery files. Also writes work/trans.json (the planned
// transitions, for render_qa), stage lines in run.json (SET-13) and the measured s/frame into the config (RND-01).
// The video folder is linked into public/v and the per-user assets folder (~/.diorama-studio/assets, licensed
// files that never ship, e.g. the Labrador) into public/user. GL backend, concurrency and the temp folder come from
// ~/.diorama-studio/config.json (doctor.mjs writes it). On our PCs wrap the call in the heavy lock.
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import crypto from "crypto";
import { stage, transitions, addAsset, savedCuts } from "./runstate.mjs";

const ENGINE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [videoArg, mode0, list0] = args;
if (!videoArg || !["stills", "video", "preview"].includes(mode0)) { console.log("usage: node render.mjs <videoDir> preview | stills <frames> | video"); process.exit(2); }
const mode = mode0 === "preview" ? "stills" : mode0, list = mode0 === "preview" ? JSON.parse(fs.readFileSync(path.join(path.resolve(videoArg), "plan.json"), "utf8")).shots.map((s) => Math.floor((s.a + s.b) / 2)).join(",") : list0;
const videoDir = path.resolve(videoArg), CWD = process.cwd();
process.chdir(ENGINE); // Remotion keeps its browser in <cwd>/node_modules/.remotion: from anywhere else it downloads another copy
const home = path.join(os.homedir(), ".diorama-studio");
const cfgPath = path.join(home, "config.json");
const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, "utf8")) : {};
const gl = cfg.gl ?? "angle";
const concurrency = Math.min(4, cfg.concurrency ?? 4);
const tmp = cfg.tmpDir ?? path.join(ENGINE, ".rtmp");
fs.mkdirSync(tmp, { recursive: true });
process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp; // the bundle copies public/: keep it off C: (SET-05)

const link = (name, target) => {
  const p = path.join(ENGINE, "public", name);
  try { fs.lstatSync(p); fs.rmSync(p, { recursive: false, force: true }); } catch { /* not there */ }
  if (fs.existsSync(target)) fs.symlinkSync(target, p, "junction");
};
link("v", videoDir);
{ // the per-user animal gets its licence row from config/animals.json (never copied into the video folder)
  const plan = JSON.parse(fs.readFileSync(path.join(videoDir, "plan.json"), "utf8")), A = plan.animal;
  const kinds = JSON.parse(fs.readFileSync(path.join(ENGINE, "..", "config", "animals.json"), "utf8")).kinds;
  if (A?.file?.startsWith("user/") && kinds[A.kind]) addAsset(videoDir, { file: A.file, source: kinds[A.kind].source, url: "https://www.fab.com", licence: "Fab Standard (per user)" });
}
link("user", path.join(home, "assets"));

const { quiet } = await import("./bundle.mjs"); // the ANGLE warning filter (row 17)
const { bundle } = await import("@remotion/bundler");
const { selectComposition, renderStill, renderMedia } = await import("@remotion/renderer");
const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(ENGINE, "index.ts"), publicDir: path.join(ENGINE, "public") });
const inputProps = { plan: "v/plan.json", captions: !args.includes("--no-captions") };
const chromiumOptions = { gl };
const composition = await selectComposition({ serveUrl, id: "Video", inputProps, chromiumOptions });
console.log(`bundled in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${composition.width}x${composition.height}, ${composition.durationInFrames} frames, gl ${gl}`);

if (mode === "stills") {
  const out = path.resolve(CWD, opt("--out", path.join(videoDir, "work", "stills")));
  fs.mkdirSync(out, { recursive: true });
  const scale = Number(opt("--scale", mode0 === "preview" ? "0.3" : "0.5"));
  for (const f of list.split(",").map(Number)) {
    const t = Date.now(), file = path.join(out, `f${String(f).padStart(4, "0")}.png`);
    await renderStill({ serveUrl, composition, frame: f, output: file, inputProps, chromiumOptions, scale, timeoutInMilliseconds: 240000, ...quiet });
    console.log(`still ${f} -> ${path.basename(file)} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  }
  // one contact sheet of this batch, 5 across, small (DRYRUN-1 row 16): look at it instead of every file
  const tw = 216, th = 384; // 9:16 tiles
  const shots = list.split(",").map((f) => path.join(out, `f${String(Number(f)).padStart(4, "0")}.png`)), cols = Math.min(5, shots.length), rows = Math.ceil(shots.length / cols);
  const ins = shots.flatMap((f) => ["-i", f]), lay = shots.map((_, i) => `${(i % cols) * tw}_${Math.floor(i / cols) * th}`).join("|");
  const fc = shots.map((_, i) => `[${i}:v]scale=${tw}:${th}[v${i}]`).join(";") + ";" + shots.map((_, i) => `[v${i}]`).join("") + (shots.length > 1 ? `xstack=inputs=${shots.length}:layout=${lay}:fill=black[o]` : "null[o]");
  const sheet = path.join(out, "sheet.jpg"), r = spawnSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fc, "-map", "[o]", "-q:v", "4", sheet], { encoding: "utf8" });
  console.log(r.status === 0 ? `sheet -> ${sheet} (${cols}x${rows}, in frame order)` : `sheet failed: ${r.stderr.slice(0, 200)}`);
} else {
  const work = path.join(videoDir, "work"), cdir = path.join(work, "chunks"), out = path.join(work, "raw.mp4");
  fs.mkdirSync(cdir, { recursive: true });
  fs.writeFileSync(path.join(work, "trans.json"), JSON.stringify(transitions(JSON.parse(fs.readFileSync(path.join(videoDir, "plan.json"), "utf8")), savedCuts(videoDir))));
  if (args.includes("--fresh")) for (const f of fs.readdirSync(cdir)) fs.rmSync(path.join(cdir, f));
  const fr = opt("--frames"), [A, B] = fr ? fr.split("-").map(Number) : [0, composition.durationInFrames - 1], size = Number(opt("--chunk", "600"));
  const parts = [], miss = [], cuts = new Set();
  // the page reports frames drawn without a decal or model (DS_MISS) and glides turned into cuts (DS_CUT): DRYRUN-4 rows 9, 12
  const onBrowserLog = (l) => { const m = /^DS_MISS (\d+) (.*)$/.exec(l.text), c = /^DS_CUT (\d+)$/.exec(l.text); if (m) miss.push([Number(m[1]), m[2]]); else if (c) cuts.add(Number(c[1])); else quiet.onBrowserLog(l); };
  let drawn = 0;
  // a chunk is kept only if it was drawn from this plan, these audio and words files and this engine (DRYRUN-1 rebuild:
  // a bare .done kept the tester's old chunks under a new plan)
  const H = crypto.createHash("sha1"), walkSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (["node_modules", "public", ".rtmp"].includes(e.name) ? [] : walkSrc(path.join(d, e.name))) : /\.(ts|tsx|json)$/.test(e.name) ? [path.join(d, e.name)] : []);
  for (const f of ["plan.json", "words.json"]) if (fs.existsSync(path.join(videoDir, f))) H.update(fs.readFileSync(path.join(videoDir, f)));
  for (const f of walkSrc(ENGINE).sort()) H.update(f + fs.statSync(f).mtimeMs);
  const key = H.digest("hex").slice(0, 16);
  for (let a = A; a <= B; a += size) {
    const b = Math.min(B, a + size - 1), file = path.join(cdir, `c${String(a).padStart(5, "0")}-${String(b).padStart(5, "0")}.mp4`);
    parts.push(file);
    if (fs.existsSync(file + ".done") && fs.readFileSync(file + ".done", "utf8").startsWith(key)) { console.log(`chunk ${a}-${b}: kept (same plan and engine)`); continue; }
    const t = Date.now();
    const m0 = miss.length;
    await renderMedia({ serveUrl, composition, codec: "h264", crf: 12, outputLocation: file, inputProps, chromiumOptions, concurrency, frameRange: [a, b], muted: true, ...quiet, onBrowserLog,
      onProgress: ({ progress }) => { if (Math.round(progress * 100) % 25 === 0) process.stdout.write(`\rchunk ${a}-${b} ${Math.round(progress * 100)}%`); } });
    fs.writeFileSync(file + ".miss.json", JSON.stringify(miss.slice(m0)));
    fs.writeFileSync(file + ".done", `${key} ${(Date.now() - t) / 1000}`);
    drawn += b - a + 1;
    console.log(`\nchunk ${a}-${b} in ${((Date.now() - t) / 1000).toFixed(0)} s`);
  }
  const list = path.join(cdir, "list.txt");
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
  const j = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out], { stdio: "inherit" });
  if (j.status !== 0) { console.error("FAIL: joining the chunks; rerun with --fresh"); process.exit(1); }
  const allMiss = parts.flatMap((p) => (fs.existsSync(p + ".miss.json") ? JSON.parse(fs.readFileSync(p + ".miss.json", "utf8")) : [])).sort((x, y) => x[0] - y[0]);
  fs.writeFileSync(path.join(work, "missing.json"), JSON.stringify(allMiss));
  if (allMiss.length) console.log(`WARNING: ${allMiss.length} frames drawn without a decal, texture or model (work/missing.json); render_qa will fail`);
  if (cuts.size) fs.writeFileSync(path.join(work, "cuts.json"), JSON.stringify([...cuts].sort((x, y) => x - y)));
  { const plan = JSON.parse(fs.readFileSync(path.join(videoDir, "plan.json"), "utf8")); fs.writeFileSync(path.join(work, "trans.json"), JSON.stringify(transitions(plan, savedCuts(videoDir)))); }
  const secs = (Date.now() - t0) / 1000;
  if (drawn > 0 && !fr) { cfg.secPerFrameScene = Number((secs / drawn).toFixed(3)); cfg.sceneMeasured = true; fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2)); }
  stage(videoDir, "render", { raw: path.relative(videoDir, out), frames: B - A + 1, seconds: Math.round(secs) });
  console.log(`video -> ${out} in ${secs.toFixed(0)} s (${drawn} frames drawn)`);
}
fs.rmSync(serveUrl, { recursive: true, force: true }); // the bundle copies public/ (about 130 MB): never leave it behind
for (const n of ["v", "user"]) fs.rmSync(path.join(ENGINE, "public", n), { recursive: false, force: true }); // links to user files never stay (SHR-04)
