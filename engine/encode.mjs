// Delivery files from work/raw.mp4 (captions are already drawn by the Remotion component: one caption path, TXT-05).
//   node encode.mjs <videoDir> [--out <dir>] [--share-mb 45] [--only final|share|srt]
// final.mp4: x264 CRF 19, preset medium, tune animation, the mix muxed in (RND-04). Preset slow took 3x the render
// for under 4% smaller files (DRYRUN-3 row 17); --share-only skips the master when only a chat copy is needed.
// share.mp4: two-pass x265 (preset medium) tagged hvc1 (plays on phones and in Safari), sized under --share-mb.
// --share-name renames it; --phone also writes phone.mp4 (under 28 MB, for a phone) and keeps share.mp4.
// captions.srt: from words.json, phrase groups as in the video (TXT-08).
// Audio is always mapped explicitly (-map 0:v:0 -map 1:a:0) and cut to the picture's length (RND-07).
// ffmpeg is a heavy job: one encode at a time on the machine.
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { stage } from "./runstate.mjs";
import { groupWords } from "./text/groups.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = path.resolve(args[0] ?? "");
if (!args[0] || !fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node encode.mjs <videoDir> [--out dir] [--share-mb 45]"); process.exit(2); }
const plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
const raw = path.join(dir, "work", "raw.mp4"), out = path.resolve(opt("--out", path.join(dir, "out"))), only = opt("--only");
const audio = plan.audio ? path.join(dir, plan.audio) : null;
fs.mkdirSync(out, { recursive: true });
const ff = (a, cwd) => { const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...a], { stdio: ["ignore", "inherit", "inherit"], cwd }); if (r.status !== 0) { console.error("FAIL: ffmpeg", a.join(" ")); process.exit(1); } };
const dur = plan.frames / plan.fps, T = ["-t", dur.toFixed(3)];
const mb = (f) => (fs.statSync(f).size / 1048576).toFixed(1);
const inputs = audio ? ["-i", raw, "-i", audio, "-map", "0:v:0", "-map", "1:a:0"] : ["-i", raw, "-map", "0:v:0"];
// a true-peak guard: AAC overshoots the mix's sample peaks by up to about 0.5 dB, so limit at -1.5 dBFS (render_qa wants -1 dBTP)
const aac = (k) => (audio ? ["-af", "alimiter=limit=0.84:level=false:attack=1:release=50", "-c:a", "aac", "-b:a", `${k}k`, "-ar", "48000"] : []);
const done = {};

if ((!only || only === "final") && !args.includes("--share-only")) {
  const f = path.join(out, "final.mp4");
  ff([...inputs, "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-tune", "animation", "-pix_fmt", "yuv420p", ...aac(192), ...T, "-movflags", "+faststart", f]);
  done.final = `${mb(f)} MB`;
  console.log(`final.mp4 ${done.final}`);
}
// --phone adds out/phone.mp4 (under 28 MB) next to share.mp4 instead of replacing it (DRYRUN-4 row 17)
const shares = [[opt("--share-name", "share.mp4"), Number(opt("--share-mb", "45"))], ...(args.includes("--phone") ? [["phone.mp4", 28]] : [])];
const master = path.join(out, "final.mp4");
if (!only || only === "share") for (const [name, target] of shares) {
  const f = path.join(out, name);
  // a master already under the limit is the share copy (DRYRUN-5 row 19: a size-targeted encode came out larger)
  if (fs.existsSync(master) && fs.statSync(master).size < target * 1048576 * 0.97) { fs.copyFileSync(master, f); done[name === "share.mp4" ? "share" : name] = `${mb(f)} MB`; console.log(`${name} ${mb(f)} MB (the master, already under ${target} MB)`); continue; }
  const kbps = Math.floor(((target * 8 * 1024 * 0.94) / dur) - (audio ? 128 : 0));
  const log = `ds-x265-${process.pid}`; // relative, in out/: a drive colon would break the x265-params list
  const v = ["-c:v", "libx265", "-preset", "medium", "-b:v", `${kbps}k`, "-tag:v", "hvc1", "-pix_fmt", "yuv420p"];
  ff(["-i", raw, "-map", "0:v:0", ...v, "-x265-params", `pass=1:stats=${log}.log:log-level=error`, "-an", ...T, "-f", "mp4", os.platform() === "win32" ? "NUL" : "/dev/null"], out);
  ff([...inputs, ...v, "-x265-params", `pass=2:stats=${log}.log:log-level=error`, ...aac(128), ...T, "-movflags", "+faststart", f], out);
  for (const x of fs.readdirSync(out)) if (x.startsWith(log)) fs.rmSync(path.join(out, x), { force: true });
  done[name === "share.mp4" ? "share" : name] = `${mb(f)} MB`;
  console.log(`${path.basename(f)} ${mb(f)} MB (target under ${target} MB, ${kbps} kbps)`);
}
if ((!only || only === "srt") && plan.words) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, plan.words), "utf8")), W = Array.isArray(j) ? j : j.words;
  const ts = (s) => { const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  const G = groupWords(W, 4), groups = [];
  W.forEach((w, i) => { if (i === 0 || G[i] !== G[i - 1]) groups.push([]); groups[groups.length - 1].push(w); });
  const srt = groups.map((g, i) => `${i + 1}\n${ts(g[0].s)} --> ${ts(g[g.length - 1].e)}\n${g.map((w) => (w.show !== undefined ? w.show : w.w)).filter(Boolean).join(" ")}\n`).join("\n");
  fs.writeFileSync(path.join(out, "captions.srt"), srt);
  done.srt = `${groups.length} cues`;
  console.log(`captions.srt ${done.srt}`);
}
stage(dir, "encode", { out: path.relative(dir, out), ...done });
