#!/usr/bin/env node
// diorama-studio doctor: checks this PC can build a video, then writes ~/.diorama-studio/config.json.
// Node built-ins only. Usage: node doctor.mjs [--quick] [--animals]
//   --quick    skip the WebGL backend probe and the speed test (keeps the stored gl and speed values)
//   --animals  also check the Labrador GLB
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.join(SKILL, "engine");
const HOME_DIR = path.join(os.homedir(), ".diorama-studio");
const CONFIG = path.join(HOME_DIR, "config.json");
const TMP = path.join(ENGINE, ".rtmp");
const GL_BACKENDS = ["angle", "swangle", "egl", "vulkan"];
const args = new Set(process.argv.slice(2));
const QUICK = args.has("--quick");
const isWin = process.platform === "win32";

const tty = process.stdout.isTTY;
const green = (s) => (tty ? `\x1b[32m${s}\x1b[0m` : s);
const red = (s) => (tty ? `\x1b[31m${s}\x1b[0m` : s);
let nOk = 0;
let nFail = 0;
const ok = (msg) => { nOk++; console.log(green(`ok    ${msg}`)); };
const fail = (msg, fix) => { nFail++; console.log(red(`FAIL  ${msg}  fix: ${fix}`)); };

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
const prev = readJson(CONFIG, {});
const out = { ...prev };

// Runs a command; on Windows npx is a .cmd, so it needs the shell. All args used here have no spaces.
function run(cmd, argv, opts = {}) {
  const viaShell = isWin && cmd === "npx";
  const r = spawnSync(viaShell ? [cmd, ...argv].join(" ") : cmd, viaShell ? [] : argv, {
    encoding: opts.binary ? "buffer" : "utf8", shell: viaShell, maxBuffer: 64 << 20,
    timeout: opts.timeout ?? 120000, cwd: opts.cwd, env: opts.env ?? process.env,
  });
  return { code: r.error ? -1 : r.status, out: r.stdout ?? "", err: r.stderr ?? "" };
}

// Child env for Remotion: temp files on the skill's drive, not C:.
const renderEnv = { ...process.env, TEMP: TMP, TMP, TMPDIR: TMP, REMOTION_TMP: TMP };

function checkNode() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 20) ok(`node ${process.versions.node}`);
  else fail(`node ${process.versions.node} is older than 20`, "install Node 20 LTS or later from https://nodejs.org");
}

function checkFfmpeg() {
  const v = run("ffmpeg", ["-hide_banner", "-version"]);
  const fixOs = isWin ? "winget install Gyan.FFmpeg" : process.platform === "darwin" ? "brew install ffmpeg" : "sudo apt install ffmpeg";
  if (v.code !== 0) return fail("ffmpeg not found", fixOs);
  const ver = (v.out.match(/ffmpeg version (\S+)/) || [])[1] || "?";
  const enc = run("ffmpeg", ["-hide_banner", "-encoders"]).out;
  const fil = run("ffmpeg", ["-hide_banner", "-filters"]).out;
  const missing = [];
  for (const e of ["libx264", "libx265"]) if (!new RegExp(`\\s${e}\\s`).test(enc)) missing.push(e);
  if (!/\ssubtitles\s/.test(fil)) missing.push("subtitles filter");
  if (missing.length) fail(`ffmpeg ${ver} lacks ${missing.join(", ")}`, `install a full ffmpeg build (${fixOs})`);
  else ok(`ffmpeg ${ver} (libx264, libx265, subtitles)`);
}

function checkPython() {
  for (const cmd of ["python3", "python"]) {
    const r = run(cmd, ["--version"]);
    const m = `${r.out}${r.err}`.match(/Python (3\.\d+\.\d+)/);
    if (r.code === 0 && m) return ok(`python ${m[1]} (${cmd})`);
  }
  fail("python 3 not found", isWin ? "winget install Python.Python.3.12" : "install Python 3 from https://www.python.org");
}

function checkBrowser() {
  const r = run("npx", ["remotion", "browser", "ensure"], { cwd: ENGINE, timeout: 600000, env: renderEnv });
  if (r.code === 0) ok("Remotion Chrome Headless Shell ready");
  else fail("Remotion browser ensure failed", `cd engine && npx remotion browser ensure (behind a proxy set HTTPS_PROXY first)`);
}

function checkRamDisk() {
  const freeGB = os.freemem() / 2 ** 30;
  if (freeGB >= 4) ok(`free RAM ${freeGB.toFixed(1)} GB`);
  else fail(`free RAM ${freeGB.toFixed(1)} GB, under 4 GB`, "close other apps and renders, then run doctor again");
  try {
    const s = fs.statfsSync(SKILL);
    const diskGB = (s.bavail * s.bsize) / 2 ** 30;
    if (diskGB >= 20) ok(`free disk ${diskGB.toFixed(0)} GB on the skill's drive`);
    else fail(`free disk ${diskGB.toFixed(0)} GB on the skill's drive, under 20 GB`, "free space on that drive, or move the skill folder to a bigger drive");
  } catch (e) { fail(`could not read free disk (${e.code || e.message})`, "check the skill folder is on a local drive"); }
  return freeGB;
}

// Spread of a still's pixels: scale to 32x32 grey with ffmpeg and measure the standard deviation and the mean.
function pixelStats(png) {
  const r = run("ffmpeg", ["-v", "error", "-i", png, "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"], { binary: true });
  if (r.code !== 0 || !r.out.length) return null;
  const px = [...r.out];
  const mean = px.reduce((a, b) => a + b, 0) / px.length;
  const sd = Math.sqrt(px.reduce((a, b) => a + (b - mean) ** 2, 0) / px.length);
  return { mean, sd };
}

function bundle() {
  if (!fs.existsSync(path.join(ENGINE, "index.ts"))) return "engine/index.ts is missing";
  const r = run("npx", ["remotion", "bundle", "index.ts", "--out-dir=.rtmp/doctor-bundle", "--log=error"], { cwd: ENGINE, timeout: 600000, env: renderEnv });
  return r.code === 0 ? null : `remotion bundle failed: ${(r.err || r.out).trim().split("\n").pop()}`;
}

function probeGl() {
  for (const gl of GL_BACKENDS) {
    const rel = `.rtmp/doctor-probe-${gl}.png`;
    const r = run("npx", ["remotion", "still", ".rtmp/doctor-bundle", "Probe", rel, "--frame=10", `--gl=${gl}`, "--scale=0.25", "--log=error"],
      { cwd: ENGINE, timeout: 300000, env: renderEnv });
    const st = r.code === 0 ? pixelStats(path.join(ENGINE, rel)) : null;
    // A working backend draws a lit scene: a real spread of greys and not a black frame.
    if (st && st.sd > 6 && st.mean > 15) return gl;
  }
  return null;
}

function speedTest(gl, concurrency) {
  const t0 = process.hrtime.bigint();
  const r = run("npx", ["remotion", "render", ".rtmp/doctor-bundle", "Probe", ".rtmp/doctor-speed.mp4", "--frames=0-29",
    "--scale=0.5", `--gl=${gl}`, `--concurrency=${concurrency}`, "--log=error", "--overwrite"], { cwd: ENGINE, timeout: 900000, env: renderEnv });
  if (r.code !== 0) return null;
  // Includes browser start-up, so it errs on the slow side.
  return Number(process.hrtime.bigint() - t0) / 1e9 / 30;
}

function checkRender(freeGB) {
  if (QUICK) {
    if (prev.gl) ok(`gl ${prev.gl}, ${prev.secPerFrame} s/frame (stored; --quick skipped the probe)`);
    else fail("no stored WebGL backend and --quick skipped the probe", "node doctor.mjs (without --quick)");
    return;
  }
  const bErr = bundle();
  if (bErr) return fail(bErr, "wait for the engine to register the Probe composition in engine/index.ts, then run doctor again");
  const gl = probeGl();
  if (!gl) return fail(`no WebGL backend drew the probe (${GL_BACKENDS.join(", ")})`, "update the GPU driver, then run doctor again");
  ok(`WebGL backend ${gl}`);
  out.gl = gl;
  const concurrency = Math.max(1, Math.min(4, Math.floor(freeGB / 3)));
  const spf = speedTest(gl, concurrency);
  if (spf == null) return fail("speed test render failed", "cd engine && npx remotion render index.ts Probe out.mp4 --frames=0-29 to see the error");
  out.concurrency = concurrency;
  out.secPerFrame = Number(spf.toFixed(3));
  // Calibrated 2026-12-14: the 107 s dog-house film rendered at 0.042 s/frame where this probe read 0.074, so a
  // scene is about 0.6x the probe (the probe pays bundle and browser start on only 30 frames). A real render
  // (render.mjs) stores its measured figure with sceneMeasured, and that one wins over the estimate.
  if (!prev.sceneMeasured) out.secPerFrameScene = Number((spf * 0.6).toFixed(3));
  ok(`speed ${out.secPerFrame} s/frame at concurrency ${concurrency} (scene estimate ${out.secPerFrameScene} s/frame)`);
}

function checkFalKey() {
  let key = process.env.FAL_KEY;
  let where = "environment";
  if (!key) {
    const envFile = path.join(HOME_DIR, ".env");
    if (fs.existsSync(envFile)) {
      const m = fs.readFileSync(envFile, "utf8").match(/^\s*FAL_KEY\s*=\s*["']?([^"'\r\n]*)/m);
      if (m) { key = m[1].trim(); where = "~/.diorama-studio/.env"; }
    }
  }
  const fix = "create a key at https://fal.ai/dashboard/keys and put the line FAL_KEY=<id>:<secret> in ~/.diorama-studio/.env";
  if (!key) return fail("FAL_KEY not set", fix);
  if (!/^[A-Za-z0-9_-]{8,}:[A-Za-z0-9_-]{8,}$/.test(key)) return fail(`FAL_KEY in the ${where} is not shaped like <id>:<secret>`, fix);
  ok(`FAL_KEY present (${where})`);
}

const LAB_CLIPS = Object.keys(JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "config", "animals.json"), "utf8")).kinds.labrador.clips); // the one clip list
function checkLabrador() {
  const file = path.join(HOME_DIR, "assets", "labrador.glb");
  const fix = "sign in to Fab (fab.com), add the free FeralMotion \"Labrador\" item to your library, download the GLB and put it at ~/.diorama-studio/assets/labrador.glb";
  if (!fs.existsSync(file)) return fail("labrador.glb not found", fix);
  try {
    const buf = fs.readFileSync(file);
    if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB file");
    const len = buf.readUInt32LE(12);
    if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error("first chunk is not JSON");
    const gltf = JSON.parse(buf.subarray(20, 20 + len).toString("utf8"));
    const joints = gltf.skins?.[0]?.joints?.length ?? 0;
    const names = (gltf.animations || []).map((a) => a.name || "");
    const lacking = LAB_CLIPS.filter((c) => !names.some((n) => n === c || n.endsWith(`|${c}`) || n.endsWith(`_${c}`)));
    if (joints !== 47) return fail(`labrador.glb has ${joints} joints, expected 47`, fix);
    if (lacking.length) return fail(`labrador.glb lacks clips ${lacking.join(", ")}`, fix);
    ok(`labrador.glb (47 joints, all ${LAB_CLIPS.length} clips of config/animals.json)`);
  } catch (e) { fail(`labrador.glb unreadable (${e.message})`, fix); }
}

function cleanup() {
  for (const f of fs.existsSync(TMP) ? fs.readdirSync(TMP) : []) {
    if (f.startsWith("doctor-")) fs.rmSync(path.join(TMP, f), { recursive: true, force: true });
  }
}

fs.mkdirSync(HOME_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const animals = args.has("--animals") || prev.animals === true;
checkNode();
checkFfmpeg();
checkPython();
const freeGB = checkRamDisk();
checkBrowser();
checkRender(freeGB);
checkFalKey();
if (animals) checkLabrador();
cleanup();
console.log("note  companies with more than 3 people need a Remotion Company License (remotion.dev/license)");

Object.assign(out, { tmpDir: TMP, provider: prev.provider || "fal", animals, checkedAt: new Date().toISOString() });
fs.writeFileSync(CONFIG, JSON.stringify(out, null, 2) + "\n");
console.log(`doctor: ${nOk} ok, ${nFail} fail; config written ${CONFIG}. Run it again only when doctor.mjs is newer than that file, or the PC changed`);
process.exitCode = nFail ? 1 : 0;
