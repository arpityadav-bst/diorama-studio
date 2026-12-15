// The one delivery file from work/raw.mp4 (captions are already drawn by the Remotion component: one caption path, TXT-05).
//   node encode.mjs <videoDir> [--out <dir>] [--only final|srt]
// final.mp4 is the only video output (Appy, 2026-12-15: no phone or share copies, one encode per video):
// x264 CRF 19, preset medium, tune animation, the mix muxed in (RND-04), portrait 1080x1920 (nothing above 1080p), with
// a VBV cap from the length so it lands under 70 MB (delivery.mjs): short videos stay at CRF quality, long ones are
// capped, and a cap under about 4 Mbps (pixelation at 1080x1920) stops the encode with "split or shorten" instead of
// shipping a starved file. Preset slow took 3x the render for under 4% smaller files (DRYRUN-3 row 17).
// captions.srt: from words.json, phrase groups as in the video (TXT-08).
// Audio is always mapped explicitly (-map 0:v:0 -map 1:a:0) and cut to the picture's length (RND-07).
// ffmpeg is a heavy job: one encode at a time on the machine.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { stage } from "./runstate.mjs";
import { groupWords } from "./text/groups.mjs";
import { DELIVERY, finalCapKbps } from "./delivery.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = path.resolve(args[0] ?? "");
if (!args[0] || !fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node encode.mjs <videoDir> [--out dir] [--only final|srt]"); process.exit(2); }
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

if (!only || only === "final") {
  const f = path.join(out, "final.mp4"), cap = finalCapKbps(dur);
  if (plan.width !== DELIVERY.width || plan.height !== DELIVERY.height) { console.error(`FAIL: the plan is ${plan.width}x${plan.height}; every video is portrait ${DELIVERY.width}x${DELIVERY.height}`); process.exit(1); }
  if (cap < DELIVERY.minKbps) { console.error(`FAIL: ${dur.toFixed(0)} s needs ${cap} kbps to stay under ${DELIVERY.finalMB} MB, below the ${DELIVERY.minKbps} kbps where 1080x1920 pixelates: split the video into parts or shorten it`); process.exit(1); }
  ff([...inputs, "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-tune", "animation", "-maxrate", `${cap}k`, "-bufsize", `${cap * 2}k`, "-pix_fmt", "yuv420p", ...aac(DELIVERY.audioKbps), ...T, "-movflags", "+faststart", f]);
  done.final = `${mb(f)} MB`;
  console.log(`final.mp4 ${done.final}`);
}
// copies from earlier versions of the skill are removed: final.mp4 is the deliverable
for (const old of ["phone.mp4", "share.mp4"]) fs.rmSync(path.join(out, old), { force: true });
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
