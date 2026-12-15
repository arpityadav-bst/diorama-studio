// engage_check: the plan's pace and camera, before any render (ENGAGEMENT.md). Reads plan.json and words.json only,
// so it costs nothing: shot length, how often the angle or distance changes, distinct framings, no framing repeated
// back to back, the hero close-up at the turn, places for 30 s and over, motion in every shot, the hook, varied
// transitions, and the 9:16 frame.
//   node checks/engage_check.mjs <videoDir>
// plan.engage = { "hero": "<node id>", "size": <hero height in metres>, "turn": <frame> } names what the close-up
// rule looks for. A framing is place + angle (yaw in 30 degree steps, pitch low / eye / high / top) + distance
// (how much of the frame height the framed thing fills: macro 0.6+, close 0.25+, medium 0.08+, wide).
import fs from "fs";
import path from "path";
import { reporter, readJSON } from "./lib.mjs";
import { transitions } from "../engine/runstate.mjs";
import { paceRules } from "./pace_rules.mjs";

const dir = path.resolve(process.argv[2] ?? "");
if (!fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node checks/engage_check.mjs <videoDir> (no plan.json)"); process.exit(2); }
const R = reporter("engage_check", dir), plan = readJSON(path.join(dir, "plan.json")), fps = plan.fps ?? 30, S = plan.shots ?? [];
const E = plan.engage ?? {}, dur = plan.frames / fps, unit = plan.set?.unit ?? 1;
const W = plan.words && fs.existsSync(path.join(dir, plan.words)) ? readJSON(path.join(dir, plan.words)) : [];
const words = Array.isArray(W) ? W : W.words ?? [];
const sec = (f) => (f / fps).toFixed(1);
const BI = fs.existsSync(path.join(dir, "bi", "plan.json")) ? readJSON(path.join(dir, "bi", "plan.json")) : null; // a brand plan (BRAND-HOOK.md)

if (plan.width !== 1080 || plan.height !== 1920) R.fail("frame", `the plan is ${plan.width}x${plan.height}`, "set width 1080 and height 1920: the skill makes 9:16 only");
if (!E.hero) R.fail("engage.hero", "plan.engage names no hero", 'add "engage": { "hero": "<the product or subject id>", "size": <its height in m>, "turn": <frame of the turn> }');

// ---- where things are (metres), for distance and the close-up ----
const room = (id) => (plan.set?.rooms ?? []).find((r) => (r.items ?? []).some((i) => i.id === id));
const nodePos = (id, f = 0) => {
  const cr = (plan.creatures ?? []).find((x) => id === x.id || id.startsWith(x.id + ":"));
  if (cr) { const r = cr.path ? cr.path.reduce((a, q) => (q[0] <= f ? q : a), cr.path[0]) : null; return r ? [r[1], 0.5, r[2]] : cr.at ? [cr.at[0], 0.5, cr.at[1]] : null; }
  const s = (plan.solids ?? []).find((x) => x.id === id) ?? (plan.set?.things ?? []).find((x) => x.id === id) ?? (plan.set?.products ?? []).find((x) => x.id === id) ?? (plan.set?.vehicles ?? []).find((x) => x.id === id);
  if (s?.at) return s.at;
  const c = (plan.cast ?? []).find((x) => x.id === id);
  if (c?.walk?.length) { const r = c.walk.reduce((a, q) => (q[0] <= f ? q : a), c.walk[0]); return [r[1], r[2] + 1, r[3]]; }
  const R0 = room(id), it = R0?.items.find((i) => i.id === id);
  return it ? [R0.at[0] + it.at[0], (R0.y ?? 0.1) + 0.75, R0.at[1] + it.at[1]] : null;
};
const heroAt = E.hero ? nodePos(E.hero) : null, size = (E.size ?? 0.5) * 1;
if (E.hero && !E.size) R.warn("engage.size", "no engage.size: the hero is taken as 0.5 m tall");

// ---- one framing per shot end: { share, yaw, pitch, on (the framed thing is the hero) } ----
const DEG = 180 / Math.PI;
const fromLook = (row) => {
  const [, ex, ey, ez, tx, ty, tz, fov = 40] = row, D = Math.hypot(ex - tx, ey - ty, ez - tz) || 1e-3;
  const onHero = !!heroAt && Math.hypot(tx - heroAt[0], ty - heroAt[1], tz - heroAt[2]) < Math.max(0.6 * unit, 2 * size);
  // aimed off the hero: a person (1.7 m) is the yardstick, scaled so a full figure reads as medium (share 0.4 x 5)
  const share = (onHero ? size : (1.7 * unit) / 5) / (2 * D * Math.tan(fov / 2 / DEG));
  return { share, yaw: Math.atan2(ex - tx, ez - tz) * DEG, pitch: Math.atan2(ey - ty, Math.hypot(ex - tx, ez - tz)) * DEG, D, eye: [ex, ey, ez], fov, onHero };
};
const framing = (s, end) => {
  let c = s.cam ?? {};
  if (c.match === "first") c = S[0].cam ?? {};
  if (c.look?.length) return fromLook(end ? c.look[c.look.length - 1] : c.look[0]);
  const P = c.place ?? c.frame;
  if (!P) return null;
  const drift = P.drift ?? (c.frame ? 0.06 : 0.05), base = c.place ? P.size ?? 0.3 : P.fill ?? 0.55;
  const on = [].concat(P.on ?? []), onHero = on.includes(E.hero);
  return { share: end ? base / (1 - drift) : base, yaw: (P.yaw ?? 0) * DEG, pitch: (P.pitch ?? 0.25) * DEG, D: 1, fov: P.fov ?? 40, onHero, drift };
};
const dist = (x) => (x.share >= 0.6 ? "macro" : x.share >= 0.25 ? "close" : x.share >= 0.08 ? "medium" : "wide");
const tilt = (x) => (x.pitch < 8 ? "low" : x.pitch < 28 ? "eye" : x.pitch < 55 ? "high" : "top");
const key = (s, x) => `${s.place ?? "-"}|${Math.round(x.yaw / 30)}|${tilt(x)}|${dist(x)}`;

// ---- motion inside a shot: the camera travels, or something keyed changes ----
const keyedIn = (a, b) => Object.values(plan.anim ?? {}).some((A) => (A.keys ?? []).some((r, q, K) => q > 0 && r[0] > a && K[q - 1][0] < b && r.slice(1).some((v, m) => v !== K[q - 1][m + 1])))
  || (plan.cast ?? []).some((c) => (c.walk ?? []).some((r, q, K) => q > 0 && r[0] > a && K[q - 1][0] < b && Math.hypot(r[1] - K[q - 1][1], r[3] - K[q - 1][3]) > 0.1) && (c.vis ?? [[0, 1e9]]).some(([x, y]) => x < b && y > a))
  || (plan.set?.vehicles ?? []).some((v) => (v.drive ?? []).some((d) => d.a < b && d.b > a)) || (plan.animal?.path ?? []).some((r, q, K) => q > 0 && r[0] > a && K[q - 1][0] < b)
  || (plan.creatures ?? []).some((c) => (c.vis ?? [[0, 1e9]]).some(([x, y]) => x < b && y > a)) // creatures always move (gait, wander, breath)
  || (plan.set?.things ?? []).some((t) => (t.drive ?? []).some((d) => d.a < b && d.b > a));

const T = transitions(plan), endcard = (plan.text ?? []).find((t) => t.kind === "endcard");
const info = S.map((s) => {
  const A = framing(s, false), B = framing(s, true);
  if (!A || !B) return { s, A, B, len: (s.b - s.a) / fps, moves: false, two: false };
  const travel = A.eye && B.eye ? Math.hypot(A.eye[0] - B.eye[0], A.eye[1] - B.eye[1], A.eye[2] - B.eye[2]) / A.D : A.drift ?? 0;
  const turn = Math.abs(((B.yaw - A.yaw + 540) % 360) - 180), zoom = Math.abs(B.fov - A.fov) / A.fov;
  const camMoves = travel >= 0.1 || turn >= 10 || zoom >= 0.1, two = key(s, A) !== key(s, B);
  const under = endcard ? Math.max(0, Math.min(s.b, endcard.b) - Math.max(s.a, endcard.a)) : 0; // the end card's hold is not a held shot
  return { s, A, B, len: (s.b - s.a - under) / fps, moves: camMoves || keyedIn(s.a, s.b), two };
});

// ---- shot length and change rate ----
let changes = 0;
for (const x of info) {
  if (!x.A) { R.fail(`camera.${x.s.id}`, `shot ${x.s.id} has no cam.look, cam.frame or cam.place`, "give every shot a camera"); continue; }
  changes += 1 + (x.two ? 1 : 0);
  const max = x.two ? 5 : BI ? 3 : 3.2; // brand-integration knowledge/SHOT-NOTES.md: no hold over 3 s with a brand
  if (x.len > max) R.fail(`long.${x.s.id}`, `shot ${x.s.id} holds one framing ${x.len.toFixed(1)} s (${sec(x.s.a)} to ${sec(x.s.b)} s; at most ${max} s${x.two ? " for a move that changes the framing" : ", or 5 s when the move changes distance or angle"})`, "split it at a phrase boundary into a new angle or distance, or push in or orbit through it so the framing changes");
  if (!x.moves) R.fail(`still.${x.s.id}`, `nothing visibly changes in shot ${x.s.id}: the camera travels under 10% and nothing keyed moves`, "add a push or drift (cam.frame or cam.place drift 0.15+, or a second cam.look row), or key the hero (plan.anim)");
}
const every = (plan.frames / fps - (endcard ? (endcard.b - endcard.a) / fps : 0)) / Math.max(1, changes);
if (every > 2.6) R.fail("rate", `the angle or distance changes every ${every.toFixed(1)} s on average (at most 2.6 s)`, "more shots: cut long beats into two framings, wide then close");

// ---- distinct framings, repeats, places ----
const keys = info.filter((x) => x.A).flatMap((x) => [key(x.s, x.A), key(x.s, x.B)]), distinct = new Set(keys).size, need = Math.max(5, Math.ceil(dur / 5));
if (distinct < need) R.fail("framings", `${distinct} distinct framings for ${dur.toFixed(0)} s (at least ${need})`, "vary angle (low, eye, high, top), side (yaw) and distance (wide, medium, close, macro)");
info.forEach((x, i) => { const p = info[i - 1]; if (p?.B && x.A && key(p.s, p.B) === key(x.s, x.A) && T[i - 1]?.kind !== "match") R.fail(`repeat.${x.s.id}`, `shot ${x.s.id} opens on the framing ${p.s.id} ended on (${key(x.s, x.A)})`, "change the angle or the distance across the cut, or make it a deliberate match cut (trans: \"match\")"); });
const places = new Set(S.map((s) => s.place).filter(Boolean));
if (dur >= 30 && places.size < 3) R.fail("places", `${places.size} place${places.size === 1 ? "" : "s"} for ${dur.toFixed(0)} s (at least 3 from 30 s: no single table for the whole video)`, "add settings the story passes through (a street, a second room, a close set on a bench) and name each shot's place");

// ---- where the turn lands (ENGAGEMENT.md q36): 55 to 70% of the length unbranded; with a brand plan in bi/plan.json
// brand-integration's window wins (35 to 55%, gated at 60%: knowledge/PRINCIPLES.md "Turn timing with a render skill")
{ const bi = BI;
  const tf = Number.isFinite(E.turn) ? E.turn : Number.isFinite(bi?.turn?.at_s) ? bi.turn.at_s * fps : null;
  if (tf !== null) {
    const at = tf / plan.frames, [lo, hi, gate] = bi ? [0.35, 0.55, 0.6] : [0.55, 0.7, null], pc = (v) => `${Math.round(v * 100)}%`;
    if (gate && at > gate) R.fail("turn.late", `the turn lands at ${pc(at)} of the length (${sec(tf)} s); a brand video turns by ${pc(gate)}`, `move the turn to ${pc(lo)} to ${pc(hi)} (frames ${Math.round(lo * plan.frames)} to ${Math.round(hi * plan.frames)}): more viewers see the product work`);
    else if (at < lo || at > hi) R.warn("turn.window", `the turn lands at ${pc(at)} of the length; the ${bi ? "brand" : "default"} window is ${pc(lo)} to ${pc(hi)}`);
  } }

// ---- the hero close-up at the turn ----
if (E.hero) {
  if (!Number.isFinite(E.turn)) R.fail("engage.turn", "plan.engage has no turn frame", "set engage.turn to the frame where the hero visibly turns the story");
  else {
    const near = info.filter((x) => x.A && x.s.a <= E.turn + fps && x.s.b >= E.turn - fps);
    if (!near.some((x) => [x.A, x.B].some((y) => y.onHero && y.share >= 0.3))) R.fail("hero.turn", `no close-up on ${E.hero} within 1 s of the turn (${sec(E.turn)} s)`, `put a close or macro shot on ${E.hero} there (cam.place on it with size 0.35 or more, or a cam.look a hand's length away)`);
  }
}

// ---- the hook and the transitions ----
if (words.length && words[0].s > 0.5) R.fail("hook.voice", `the first word starts at ${words[0].s.toFixed(2)} s`, "start the voice by 0.4 s: the hook is the first 1.5 s");
if (S[0] && info[0]?.len > 2.0 && !info[0].two) R.fail("hook.shot", `the first framing holds ${info[0].len.toFixed(1)} s`, "change the framing by 2 s: a fast push, a whip or a cut to the problem");
const firstLine = words.findIndex((w) => /[.!?]$/.test(w.w));
if (firstLine > 11 || (firstLine >= 0 && words[firstLine].e > 5.5)) R.fail("hook.line", `the first sentence is ${firstLine + 1} words and runs to ${words[firstLine].e.toFixed(1)} s`, "a hook line of 12 words or fewer, done by about 5 s");
const kinds = new Set(T.map((t) => t.kind)), runs = T.reduce((a, t, i) => (i && T[i - 1].kind === t.kind ? a.concat(a[a.length - 1] + 1) : a.concat(1)), []);
if (T.length >= 6 && kinds.size < 3) R.fail("trans.kinds", `${T.length} transitions use ${kinds.size} kinds (${[...kinds].join(", ")})`, "choose one per beat: cut, push into a detail, whip on a time jump, match cut on a shape, glide inside a place");
if (Math.max(0, ...runs) > 4) R.fail("trans.run", `${Math.max(...runs)} transitions of one kind in a row`, "break the run with a push, a whip or a match cut");

paceRules({ plan, words, info, endcard, fps, R });

R.end(`${S.length} shots, ${distinct} framings, a change every ${every.toFixed(1)} s, ${places.size} places, transitions ${[...kinds].join("/")}`);
