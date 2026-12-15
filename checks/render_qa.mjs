// render_qa: the rendered file, frame by frame (ghost-army short_qa + cut_check in one pass; RND-07, LOOK-03, QA-01).
//   node checks/render_qa.mjs <videoDir> [--file out/final.mp4] [--sheets]
// Specs and loudness (integrated -16 to -12 LUFS, true peak at most -1 dBTP), audio and video lengths within one
// frame, black frames, unplanned white flashes, frozen spans (12 frames or more), unplanned frame-diff spikes, and
// every scene change inside a planned transition (work/trans.json, written by render.mjs) or the last second.
// Per-shot luma and saturation go to work/qa/report.md; --sheets also writes contact sheets (5 fps, 12 s each) for the reviewer.
// It decodes the whole video: one heavy job at a time on the machine.
import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { reporter, readJSON } from "./lib.mjs";
import { FROZEN } from "./probe_more.mjs";
import { groupWords } from "../engine/text/groups.mjs";
import { endcardRules } from "./story_rules.mjs";
import { textJitter } from "./text_jitter.mjs";
import { deliveryRules } from "./delivery_rules.mjs";
import { sharpRules } from "./sharp_rules.mjs";

const args = process.argv.slice(2), dir = path.resolve(args[0] ?? "");
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node checks/render_qa.mjs <videoDir> [--file out/final.mp4] [--sheets]"); process.exit(2); }
const plan = readJSON(path.join(dir, "plan.json")), vid = path.join(dir, opt("--file", "out/final.mp4")), qa = path.join(dir, "work", "qa");
const R = reporter("render_qa", dir), rep = [];
if (!fs.existsSync(vid)) { R.fail("file", `no ${path.relative(dir, vid)}`, "run node engine/encode.mjs <videoDir> first"); R.end(); }
fs.mkdirSync(qa, { recursive: true });
// frames the renderer drew without a decal, its texture or a model (work/missing.json from render.mjs: DRYRUN-4 row 12)
{ const p = path.join(dir, "work", "missing.json"), M = fs.existsSync(p) ? readJSON(p) : [];
  if (M.length) R.fail("missing", `${M.length} frames drawn without ${[...new Set(M.map((m) => m[1]))].join(", ")} (frames ${M.slice(0, 6).map((m) => m[0]).join(", ")})`, "rerun the render; if it repeats, check the decal's host id and file (the frame waits for every decal it can find)"); }
// the end card owns its zone and time: at least 2.5 s, no caption left under it (DRYRUN-4 rows 14, 23)
if (plan.words && fs.existsSync(path.join(dir, plan.words))) { const j = readJSON(path.join(dir, plan.words)); endcardRules(plan, Array.isArray(j) ? j : j.words, (id, m, fx) => R.fail(id, m, fx)); }
const trans = fs.existsSync(path.join(dir, "work", "trans.json")) ? readJSON(path.join(dir, "work", "trans.json")) : [];
const fps = plan.fps, planned = (f, pad = 3) => trans.some((t) => f >= t.at - t.h - pad && f <= t.at + t.h + pad) || f >= plan.frames - fps;
// planned changes: a jump within 3 frames of a title, callout or chip edge, an effect's start or end, or a mark
// (arrow, breath, ribbon) switching on or off, is planned. The caption band is left out of the frame diff: its
// spoken-word highlight changes every word by design.
const flips = (keys = []) => keys.filter((k, i, a) => i > 0 && k[k.length - 1] !== a[i - 1][k.length - 1]).map((k) => k[0]);
const events = new Set([...(plan.text ?? []).flatMap((t) => [t.a, t.b]), ...(plan.fx ?? []).flatMap((x) => [x.a, x.b, ...flips(x.keys)])].filter(Number.isFinite));
// build steps (props.tracks visibility flips) are planned too, but they also pop: scene_probe reports those
const steps = new Set(Object.values(plan.props?.tracks ?? {}).flatMap(flips));
// anim vis edges (a lamp switched off) and a room screen's job ticks and sleep are planned changes too (DRYRUN-4 fix run)
const uiEv = (plan.set?.rooms ?? []).flatMap((R) => (R.items ?? []).filter((I) => I.ui).flatMap(({ ui: U }) => {
  const a = U.a ?? 0, b = U.b ?? a + 10 * fps, J = Math.max(1, Array.isArray(U.jobs) ? U.jobs.length : U.jobs ?? 1);
  return [...(Array.isArray(U.jobs) ? U.jobs : Array.from({ length: J }, (_, k) => Math.round(a + ((b - a) * (k + 1)) / J))), ...(U.dark ?? []).flat()];
}));
for (const f of [...Object.values(plan.anim ?? {}).flatMap((A) => (A.vis ?? []).flat()), ...uiEv]) if (Number.isFinite(f)) events.add(f);
const nearText = (f) => [...events, ...steps].some((t) => Math.abs(t - f) <= 3);
// the caption band, from the same layout the captions use (engine/text/layout.json), and every phrase start: a caption
// swapping to its next phrase is planned, never a spike (DRYRUN-3 row 15)
const LAY = readJSON(new URL("../engine/text/layout.json", import.meta.url));
const k = Math.min(plan.width, plan.height) / 1080, ct = plan.captions?.top, capTop = ct === undefined ? LAY.capTop : ct <= 1 ? ct : (ct * k) / plan.height;
const W = 180, H = 320, capRows = [Math.floor((Math.min(capTop, LAY.cap.y0) - 0.03) * H), Math.ceil(Math.max(capTop + 0.16, LAY.cap.y1) * H)];
// planned steps in plan.anim (an escapement tick, a bag that drops, a phone that flips): a move of up to 1 s that
// starts after a hold is planned, frame by frame
for (const A of Object.values(plan.anim ?? {})) for (let i = 1; i + 1 < (A.keys ?? []).length; i++) {
  const K = A.keys, same = (x, y) => x.slice(1).every((v, n) => v === y[n + 1]);
  if (!same(K[i - 1], K[i]) || same(K[i], K[i + 1])) continue;
  let j = i + 1; while (j + 1 < K.length && !same(K[j], K[j + 1]) && K[j + 1][0] - K[i][0] <= 30) j++; // the quick move after the hold (a drop, a flip)
  for (let f = K[i][0]; f <= K[j][0]; f++) events.add(f);
}
if (plan.words && fs.existsSync(path.join(dir, plan.words))) {
  const j = readJSON(path.join(dir, plan.words)), WS = Array.isArray(j) ? j : j.words, G = groupWords(WS, 4);
  WS.forEach((w, i) => { if (i === 0 || G[i] !== G[i - 1]) events.add(Math.round(w.s * fps)); });
}

// ---- specs, lengths, loudness ----
const pr = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration,sample_rate,channels:format=duration", "-of", "json", vid], { encoding: "utf8" }).stdout);
const v = pr.streams.find((s) => s.codec_type === "video"), a = pr.streams.find((s) => s.codec_type === "audio");
rep.push(`SPECS ${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate}, ${v.nb_frames} frames, ${Number(pr.format.duration).toFixed(3)} s; audio ${a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels}ch` : "NONE"}`);
if (v.width !== plan.width || v.height !== plan.height) R.fail("size", `${v.width}x${v.height}, the plan says ${plan.width}x${plan.height}`, "re-render; do not scale in the encode");
if (Math.abs(Number(v.nb_frames) - plan.frames) > 1) R.fail("frames", `${v.nb_frames} frames, the plan has ${plan.frames}`, "a chunk is missing: rerun render.mjs (finished chunks are kept)");
if (!a) R.fail("audio", "no audio stream", "encode with the mix: node engine/encode.mjs <videoDir>");
else {
  const vd = Number(v.duration), ad = Number(a.duration);
  if (Math.abs(vd - ad) > 1 / fps + 0.03) R.fail("length", `audio ${ad.toFixed(3)} s vs video ${vd.toFixed(3)} s`, "pad or trim the mix to the picture (encode.mjs cuts to the plan length)");
  const e = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", vid, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const tail = e.slice(e.lastIndexOf("Summary:")), I = Number(/I:\s+(-?[\d.]+)/.exec(tail)?.[1]), P = Number(/Peak:\s+(-?[\d.]+)/.exec(tail)?.[1]);
  rep.push(`LOUDNESS I ${I} LUFS, true peak ${P} dBTP`);
  if (!(I >= -16 && I <= -12)) R.fail("loudness", `integrated loudness ${I} LUFS`, "normalise the mix to -14 LUFS (loudnorm) before the encode");
  if (P > -1) R.fail("peak", `true peak ${P} dBTP`, "limit the mix to -1 dBTP");
}

// ---- per-frame stats: one decode at 180x320 ----
const FS = W * H * 3;
const luma = [], sat = [], diff = [];
let prev = null, buf = Buffer.alloc(0);
const take = (fr) => {
  let L = 0, S = 0, D = 0;
  for (let i = 0; i < FS; i += 3) {
    const r = fr[i] / 255, g = fr[i + 1] / 255, b = fr[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    L += 0.2126 * r + 0.7152 * g + 0.0722 * b; S += mx > 0.06 ? (mx - mn) / mx : 0;
    const row = (i / 3 / W) | 0; // caption rows are masked out of the diff
    if (prev && (row < capRows[0] || row > capRows[1])) D += Math.abs(fr[i] - prev[i]) + Math.abs(fr[i + 1] - prev[i + 1]) + Math.abs(fr[i + 2] - prev[i + 2]);
  }
  luma.push(L / (W * H)); sat.push(S / (W * H)); if (prev) diff.push(D / FS);
  prev = Buffer.from(fr);
};
const cache = path.join(qa, "stats.json"), fresh = !fs.existsSync(cache) || fs.statSync(cache).mtimeMs < fs.statSync(vid).mtimeMs || args.includes("--fresh");
if (!fresh) { const c = readJSON(cache); luma.push(...c.luma); sat.push(...c.sat); diff.push(...c.diff); }
else await new Promise((res) => {
  const p = spawn("ffmpeg", ["-v", "error", "-i", vid, "-vf", `scale=${W}:${H}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  p.stdout.on("data", (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= FS) { take(buf.subarray(0, FS)); buf = buf.subarray(FS); } });
  p.on("close", res);
});
if (fresh) fs.writeFileSync(cache, JSON.stringify({ luma, sat, diff }));
const n = luma.length, med = diff.map((_, i) => { const w = diff.slice(Math.max(0, i - 8), i + 9).sort((x, y) => x - y); return w[w.length >> 1]; });
const spikes = diff.map((d, i) => (d > 3 * med[i] + 1 && !planned(i + 1) && !nearText(i + 1) ? i + 1 : -1)).filter((x) => x >= 0);
const black = luma.map((l, i) => (l < 0.04 ? i : -1)).filter((x) => x >= 0), white = luma.map((l, i) => (l > 0.93 && !planned(i) ? i : -1)).filter((x) => x >= 0);
const frozen = [];
for (let i = 0, s = -1; i <= diff.length; i++) { if (i < diff.length && diff[i] < 0.02) { if (s < 0) s = i; } else { if (s >= 0 && i - s >= FROZEN) frozen.push([s, i]); s = -1; } }
const span = (l) => (l.length ? `${l.slice(0, 12).join(", ")}${l.length > 12 ? ` (+${l.length - 12})` : ""}` : "none");
if (black.length) R.fail("black", `${black.length} black frames: ${span(black)}`, "a frame was drawn before its models landed, or the camera is inside a wall: render those frames as stills to see");
if (white.length) R.fail("white", `unplanned white frames: ${span(white)}`, "an exposure or bloom spike: check the mood's exposure at those frames");
for (const [s, e] of frozen) R.fail(`frozen@${s}`, `frames ${s} to ${e} do not change (${((e - s) / fps).toFixed(1)} s)`, "a stalled render or a dead hold: add a slow push-in or ambient motion");
for (const f of spikes) R.fail(`spike@${f}`, `frame ${f} jumps (diff ${diff[f - 1].toFixed(1)} vs local ${med[f - 1].toFixed(1)}) outside a transition`, "a pop or a flash: look at frames around it; move the change into a transition");
rep.push(`FRAMES ${n}; motion mean diff ${(diff.reduce((x, y) => x + y, 0) / diff.length).toFixed(2)}`);

// ---- cuts (cut_check): every scene change inside a planned transition ----
const sc = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", vid, "-vf", "scale=270:-2,select='gt(scene,0.3)',showinfo", "-an", "-f", "null", "-"], { encoding: "utf8" }).stderr;
const cuts = [...sc.matchAll(/pts_time:([0-9.]+)/g)].map((m) => Math.round(Number(m[1]) * fps));
for (const f of cuts.filter((f) => !planned(f))) R.fail(`cut@${f}`, `an unplanned cut at frame ${f} (${(f / fps).toFixed(2)} s)`, "a visibility or camera snap: move it into a glide or whip (plan.shots)");
rep.push(`CUTS ${cuts.length} scene changes, ${cuts.filter((f) => !planned(f)).length} unplanned`);

// ---- per-shot stats (LOOK-03: ranges come with look.json; reported for now) ----
rep.push("\nPER SHOT luma mean / saturation mean");
for (const s of plan.shots) { const L = luma.slice(s.a, s.b), S = sat.slice(s.a, s.b); if (L.length) rep.push(`  ${s.id} f${s.a}-${s.b - 1}: ${(L.reduce((x, y) => x + y) / L.length).toFixed(3)} / ${(S.reduce((x, y) => x + y) / S.length).toFixed(3)}`); }
fs.writeFileSync(path.join(qa, "report.md"), rep.join("\n") + "\n");
if (args.includes("--sheets")) spawnSync("ffmpeg", ["-v", "error", "-y", "-i", vid, "-vf", "fps=5,scale=108:192,tile=10x6", path.join(qa, "sheet_%02d.jpg")]);
for (const l of rep.slice(0, 4)) R.note(l);
// ---- held text never moves (LESSONS 63): captions, titles, chips and the end card, after their pop-in ----
{ const j = plan.words && fs.existsSync(path.join(dir, plan.words)) ? readJSON(path.join(dir, plan.words)) : [];
  const T = await textJitter(plan, Array.isArray(j) ? j : j.words, vid, path.join(dir, "work", "scan.jsonl"));
  for (const b of T.bad) R.fail(`jitter.${b.kind.split(" ")[0]}@${b.a}`, `${b.kind} moves while held (frame ${b.f}: best match ${b.dx} px across, ${b.dy} px down; ${b.grow}% of its pixels off their place)`, "held text must sit on whole pixels at a steady size: check engine/text (fonts.ts face order, Captions and Overlay rounding, the pop settling to 1)");
  rep.push(`TEXT ${T.spans} held spans, ${T.bad.length} jitter`); R.note(`text: ${T.spans} held spans measured, ${T.bad.length} move`); }
// ---- sharpness (LESSONS 73): the shot's subject sharp, the frame never mush outside the caption band ----
{ const S = await sharpRules(vid, path.join(dir, "work", "scan.jsonl"), plan.frames, [capRows[0] / H, capRows[1] / H], (f) => planned(f) || f >= plan.frames - fps, (id, m, fx) => R.fail(id, m, fx));
  const sv = S.filter((r) => r.subj !== null).map((r) => r.subj).sort((a, b) => a - b);
  R.note(`sharpness: ${S.length} frames, subject in ${sv.length} (lowest ${sv[0]?.toFixed(0) ?? "-"}), frame lowest ${Math.min(...S.map((r) => r.frame)).toFixed(0)}`); }
// ---- delivery (LESSONS 65): final under 70 MB, portrait 1080x1920, never pixelated (SSIM against the render master) ----
{ const before = rep.length; deliveryRules(dir, plan, R, rep); for (const l of rep.slice(before)) R.note(l.toLowerCase()); }
R.end(`${n} frames, ${cuts.length} scene changes`);
