// Retime a plan to a new voice take (LESSONS 74): every frame number in plan.json moves with the words. Each word start
// of the old take is an anchor to the same word in the new one, and frames between anchors are mapped linearly (before
// the first word and after the last, they shift with the nearest anchor). Shot starts then snap to the score's beat
// (config/pace.json bpm) when one is within 4 frames, so cuts land on the music. plan.frames follows the new mix.
//   node engine/retime.mjs <videoDir> <old words.json>   (the video-root words.json the plan was timed to)
// Run it after providers/run.mjs voice and engine/mix.mjs; the old plan is kept as work/plan.before-retime.json.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { PACE } from "../checks/lib.mjs";

const [dirArg, oldArg] = process.argv.slice(2);
if (!dirArg || !oldArg) { console.log("usage: node engine/retime.mjs <videoDir> <old words.json>"); process.exit(2); }
const dir = path.resolve(dirArg), P = path.join(dir, "plan.json"), plan = JSON.parse(fs.readFileSync(P, "utf8")), fps = plan.fps;
const rd = (p) => { const j = JSON.parse(fs.readFileSync(p, "utf8")); return Array.isArray(j) ? j : j.words; };
const A = rd(path.resolve(oldArg)), B = rd(path.join(dir, plan.words ?? "words.json"));
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
if (A.length !== B.length || A.some((w, i) => norm(w.w) !== norm(B[i].w))) { console.log("FAIL the two takes do not have the same words in the same order\n     fix: retime only a re-voice of the same script"); process.exit(1); }

// anchors in frames: old word start -> new word start, plus the end of the last word
const K = A.map((w, i) => [w.s * fps, B[i].s * fps]).concat([[A[A.length - 1].e * fps, B[B.length - 1].e * fps]]);
const map = (f) => {
  if (f <= 0) return 0; // the first frame stays the first frame (shot one and whatever is visible from the start)
  if (f <= K[0][0]) return Math.round((f / K[0][0]) * K[0][1]);
  for (let i = 1; i < K.length; i++) if (f <= K[i][0]) { const [a0, b0] = K[i - 1], [a1, b1] = K[i]; return Math.round(b0 + ((f - a0) / Math.max(1e-6, a1 - a0)) * (b1 - b0)); }
  const [a, b] = K[K.length - 1]; return Math.round(f + b - a);
};
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(dir, plan.audio ?? "audio/mix.wav")], { encoding: "utf8" });
const frames = Math.round(Number(probe.stdout) * fps), old = plan.frames, end = (f) => (f >= old ? frames : Math.min(frames, map(f)));

const rows0 = (L) => L?.forEach((r) => { r[0] = end(r[0]); });
const spans = (L) => L?.forEach((r) => { r[0] = end(r[0]); r[1] = end(r[1]); });
const ab = (L) => L?.forEach((x) => { if (Number.isFinite(x.a)) x.a = end(x.a); if (Number.isFinite(x.b)) x.b = end(x.b); });
fs.writeFileSync(path.join(dir, "work", "plan.before-retime.json"), JSON.stringify(plan, null, 1));
ab(plan.shots); ab(plan.text); ab(plan.fx); plan.fx?.forEach((x) => rows0(x.keys));
plan.shots.forEach((s) => rows0(s.cam?.look));
for (const c of plan.creatures ?? []) { rows0(c.path); spans(c.vis); ab(c.acts); }
for (const c of plan.cast ?? []) { rows0(c.walk); spans(c.vis); spans(c.sit); ab(c.acts); }
for (const t of [...(plan.set?.things ?? []), ...(plan.set?.vehicles ?? [])]) ab(t.drive);
for (const a of Object.values(plan.anim ?? {})) { rows0(a.keys); spans(a.vis); }
for (const t of Object.values(plan.props?.tracks ?? {})) rows0(t);
rows0(plan.animal?.path);
if (Number.isFinite(plan.engage?.turn)) plan.engage.turn = end(plan.engage.turn);

// cuts on the beat: a shot start within 4 frames of a beat moves onto it (the shot before ends there too)
const beat = (60 / PACE.bpm) * fps;
let snapped = 0;
for (let i = 1; i < plan.shots.length; i++) {
  const s = plan.shots[i], t = Math.round(Math.round(s.a / beat) * beat);
  if (t !== s.a && Math.abs(t - s.a) <= 4 && t > plan.shots[i - 1].a + fps && t < s.b - fps) { s.a = t; plan.shots[i - 1].b = t; snapped++; }
}
plan.frames = frames; plan.shots[plan.shots.length - 1].b = frames;
fs.writeFileSync(P, JSON.stringify(plan, null, 1));
const avg = plan.shots.reduce((q, s) => q + s.b - s.a, 0) / plan.shots.length / fps;
console.log(`retime: ${old} -> ${frames} frames (${(old / fps).toFixed(1)} s -> ${(frames / fps).toFixed(1)} s), ${plan.shots.length} shots, average ${avg.toFixed(2)} s, ${snapped} cuts moved onto a ${PACE.bpm} bpm beat; old plan in work/plan.before-retime.json`);
