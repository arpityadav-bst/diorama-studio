// The animal plan: where the rigged animal is (plan.animal.path keys [f, x, y, z, yaw]) and which clips play (beats).
// Walking is distance-driven: the gait phase comes from the real ground speed, so the feet do not slide; the walk clip
// never plays faster than the profile's cap (1.25x), above that it blends into the trot (LESSONS 10). A one-shot clip
// (a shake) always finishes before the next transition: it starts earlier, or speeds up a little (LESSONS 9).
// Everything is a pure function of the frame (tables built once per plan).
import * as THREE from "three";
import { PLAN, Plan, BeatSpec, lerpKey, smooth } from "../core/plan";
import { nextTransStart, prevTransEnd, shotAt } from "../core/timeline";
import { PROFILES, Profile } from "./profiles";
import { RIGS, ClipRig, getupMix } from "./clips";

type Seg = { a: number; fade: number; clip: string; c0?: number; c1?: number; rate?: number; loop?: boolean };
export type Layer = { clip: string; t: number; w: number; mode: "norm" | "loop" | "frame" };
export type AnimalPose = { pos: THREE.Vector3; yaw: number; base: Layer[]; turn: number; curl: number; chin: number; calm: number; lead: number; layer?: { clip: string; t: number; w: number } };
export type PlanNote = { at: number; note: string };

const TURN_R = 0.3; // in-place turns step as if walking this radius
let built: Plan | null = null, N = 0, PR: Profile, CR: ClipRig;
const COLD = new Set(["night", "frost", "snow", "rain"]);
let CURLS: [number, number, number, number][] = [], CALM: Float32Array;
let PX: Float32Array, PY: Float32Array, PZ: Float32Array, YAW: Float32Array, SPD: Float32Array, PH: Float32Array, TRN: Float32Array, TROT: Float32Array;
let SEGS: Seg[] = [];
let LAYERS: { a: number; b: number; clip: string; c0: number; c1?: number; rate: number }[] = [], SETTLE: number[] = [];
/** planner notes; a note starting "FAIL " is a plan error scene_probe reports (unknown clip, a turn too fast to walk) */
export const NOTES: PlanNote[] = [];
const poseEnd = (s: Seg): string => (s.clip === "loco" || s.clip === "@getup" ? "stand" : s.clip === "@curl" ? "lie" : PR.poses[s.clip]?.[1] ?? "stand");

const segsFrom = (beats: BeatSpec[]) => {
  const S: Seg[] = [{ a: 0, fade: 0, clip: "loco" }], B = [...beats].sort((x, y) => x.at - y.at);
  CURLS = [];
  const lying = () => [PR.lieIdle, "@curl"].includes(S[S.length - 1].clip);
  B.forEach((b0, bi) => {
    let b = b0;
    const r = b.rate ?? 1, next = B[bi + 1]?.at ?? N, now = poseEnd(S[S.length - 1]);
    const known = b.act !== "clip" && b.act !== "look" || !!PR.poses[b.clip ?? "Look"];
    if (!known) { NOTES.push({ at: b.at, note: `FAIL unknown clip ${b.clip}: a clip beat names one of ${Object.keys(PR.poses).join(", ")} (config/animals.json)` }); return; }
    // standing after a sit or a lie: a lie gets the authored get-up first, a sit a slow stand-up blend (DRYRUN-2 row 16)
    const standing = b.act === "loco" || b.act === "stop" || (b.act === "clip" && PR.poses[b.clip!]?.[0] === "stand" && !(PR.layers ?? []).includes(b.clip!));
    if (standing && now === "lie" && b.act !== "getUp") { NOTES.push({ at: b.at, note: `get-up added before ${b.clip ?? b.act} (the animal was lying)` }); S.push({ a: b.at, fade: 4, clip: "@getup", rate: 1 }); b = { ...b, at: b.at + CR.getup.frames }; }
    const bridge = standing && now === "sit" ? 14 : 0;
    if (bridge) NOTES.push({ at: b.at, note: `stand-up blend of ${bridge} frames into ${b.clip ?? b.act} (the animal was sitting)` });
    if ((b.act === "look" || (b.act === "clip" && (PR.layers ?? []).includes(b.clip!) && now !== "stand"))) {
      LAYERS.push({ a: b.at, b: next, clip: b.clip ?? "Look", c0: b.c0 ?? 1, c1: b.c1, rate: r }); return; // over the held pose
    }
    if (b.act === "stop") { S.push({ a: b.at, fade: Math.max(bridge, 6), clip: PR.idle, c0: 1, rate: 1, loop: true }); for (let f = b.at; f < Math.min(N, b.at + 22); f++) SETTLE[f] = Math.sin((Math.PI * (f - b.at)) / 22); return; }
    if (b.act === "loco") S.push({ a: b.at, fade: Math.max(b.fade ?? 0, bridge), clip: "loco" });
    else if (b.act === "lie") S.push({ a: b.at, fade: b.fade ?? 0, clip: PR.lieIdle, c0: 1, rate: 1, loop: true });
    else if (b.act === "lieDown" || (b.act === "curl" && !lying())) {
      // the lie-down is one-shot too: it finishes before the next transition (LESSONS 9), like a clip beat
      const fit: Seg = { a: b.at, fade: 8, clip: "lieDown", c0: 0, c1: PR.lieDown.reduce((t, [, c0, c1]) => t + Math.abs(c1 - c0), 0), rate: r };
      fitOneShot(fit, S[S.length - 1]);
      let a = fit.a; const fades = [8, 6], rr = fit.rate!;
      PR.lieDown.forEach(([clip, c0, c1], i) => { S.push({ a, fade: fades[i] ?? 6, clip, c0, c1, rate: rr }); a += Math.abs(c1 - c0) / rr; });
      S.push({ a, fade: 10, clip: PR.lieIdle, c0: 1, rate: 1, loop: true });
      if (b.act === "curl") CURLS.push([a, next, 12, b.side ?? 1]);
    } else if (b.act === "curl") CURLS.push([b.at, next, 12, b.side ?? 1]);
    else if (b.act === "getUp") {
      // the authored rise (clips.ts): front first into a sit, then the rump up; never clips played backwards
      S.push({ a: b.at, fade: 4, clip: "@getup", rate: r });
      S.push({ a: b.at + CR.getup.frames / r, fade: 8, clip: "loco" });
    } else {
      const s: Seg = { a: b.at, fade: Math.max(b.fade ?? 8, bridge), clip: b.clip!, c0: b.c0 ?? 1, c1: b.c1, rate: r, loop: b.loop };
      if (!s.loop && s.c1 !== undefined) fitOneShot(s, S[S.length - 1]);
      S.push(s);
    }
    // calm (closed mouth): asked for, or a lying beat in a cold mood
    const lie = ["lie", "lieDown", "curl"].includes(b.act), cold = COLD.has(PLAN!.moods[shotAt(b.at).mood]?.preset ?? "");
    if (b.calm || (b.calm === undefined && lie && cold)) for (let f = b.at; f < Math.min(next, N); f++) CALM[f] = 1;
  });
  return S.sort((x, y) => x.a - y.a);
};
/** LESSONS 9: a one-shot clip must end before the next transition starts */
const fitOneShot = (s: Seg, prev: Seg) => {
  const len = Math.abs(s.c1! - s.c0!), lim = nextTransStart(s.a);
  if (s.a + len / s.rate! <= lim) return;
  const earliest = Math.max(prevTransEnd(s.a), prev.a + prev.fade + 1), want = lim - len / s.rate!;
  if (want >= earliest) { NOTES.push({ at: s.a, note: `${s.clip} moved to ${Math.round(want)} to finish before the transition at ${lim}` }); s.a = want; return; }
  const rate = Math.min(1.6, len / Math.max(1, lim - earliest));
  NOTES.push({ at: s.a, note: `${s.clip} moved to ${earliest} at rate ${rate.toFixed(2)} to finish before ${lim}` });
  s.a = earliest; s.rate = rate;
};

/** walked turns and readable stops (DRYRUN-2 rows 20 and the stop beat): a yaw change of 90 degrees or more between
 *  two path keys walks an arc (radius 0.35 x scale) instead of spinning on the spot; a stop beat eases the last 14
 *  frames of travel into the halt. A turn faster than 180 degrees a second is a plan error. */
const shapePath = (keys: number[][], scale: number, beats: BeatSpec[]) => {
  for (let i = 0; i + 1 < keys.length; i++) {
    const [f0, ax, , az, y0] = keys[i], [f1, bx, , bz, y1] = keys[i + 1], dy = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)), span = f1 - f0;
    if (Math.abs(dy) < Math.PI / 2 - 1e-3 || span <= 2) continue;
    if (Math.abs(dy) / (span / 30) > Math.PI + 1e-3) NOTES.push({ at: f0, note: `FAIL a ${Math.round((Math.abs(dy) * 180) / Math.PI)} degree turn in ${span} frames (frames ${f0} to ${f1}): give it at least ${Math.ceil((Math.abs(dy) / Math.PI) * 30)} frames so it is walked` });
    const R = 0.35 * scale * Math.sign(dy), left = (y: number) => [Math.cos(y), -Math.sin(y)], L0 = left(y0), cx = ax + R * L0[0], cz = az + R * L0[1];
    const L1 = left(y0 + dy), ex = cx - R * L1[0], ez = cz - R * L1[1];
    for (let f = Math.max(0, f0); f <= Math.min(N - 1, f1); f++) {
      const u = (f - f0) / span, y = y0 + dy * u, L = left(y);
      PX[f] = cx - R * L[0] + (bx - ex) * u; PZ[f] = cz - R * L[1] + (bz - ez) * u; YAW[f] = y;
    }
  }
  for (const b of beats.filter((x) => x.act === "stop")) {
    const a = Math.max(0, b.at - 14), s = Math.min(N - 1, b.at), x0 = PX[a], z0 = PZ[a], x1 = PX[s], z1 = PZ[s];
    for (let f = a; f <= s; f++) { const u = (f - a) / Math.max(1, s - a), e = u + u * u - u * u * u; /* full speed in, zero at the halt */ PX[f] = x0 + (x1 - x0) * e; PZ[f] = z0 + (z1 - z0) * e; }
  }
};

const build = () => {
  const A = PLAN!.animal!;
  PR = PROFILES[A.kind] ?? PROFILES.labrador; CR = RIGS[A.kind] ?? RIGS.labrador; NOTES.length = 0;
  N = PLAN!.frames; CALM = new Float32Array(N);
  for (const [a, b] of A.calm ?? []) for (let f = a; f < Math.min(b, N); f++) CALM[f] = 1;
  [PX, PY, PZ, YAW, SPD, PH, TRN, TROT] = [0, 0, 0, 0, 0, 0, 0, 0].map(() => new Float32Array(N));
  const r: number[] = [];
  for (let f = 0; f < N; f++) { lerpKey(A.path, f, r); PX[f] = r[0]; PY[f] = r[1]; PZ[f] = r[2]; YAW[f] = r[3]; }
  shapePath(A.path, A.scale, A.beats);
  // raw speed and yaw rate; staging swaps (teleports) count as standing still
  const v = new Float32Array(N), w = new Float32Array(N);
  for (let f = 0; f < N - 1; f++) {
    const d = Math.hypot(PX[f + 1] - PX[f], PZ[f + 1] - PZ[f]) * 30, a = YAW[f + 1] - YAW[f], dy = Math.atan2(Math.sin(a), Math.cos(a)) * 30;
    const jump = d > 4 || Math.abs(dy) > 8;
    v[f] = jump ? 0 : d; w[f] = jump ? 0 : dy;
  }
  const avg = (a: Float32Array, f: number, k: number) => { let s = 0, n = 0; for (let g = f - k; g <= f + k; g++) if (g >= 0 && g < N) { s += a[g]; n++; } return s / n; };
  const walkM = PR.walkM * A.scale, trotM = PR.trotM * A.scale, walkV = walkM / (PR.walkFrames / 30); // native walk speed
  let ph = 0;
  for (let f = 0; f < N; f++) {
    const sp = avg(v, f, 3), yr = avg(w, f, 3), eff = sp + Math.abs(yr) * TURN_R;
    SPD[f] = eff; TRN[f] = Math.max(-1, Math.min(1, yr / 1.6));
    const rate = eff / walkV, tr = smooth((rate - (PR.walkCap - 0.15)) / 0.15);
    TROT[f] = tr;
    const stride = walkM * (1 - tr) + trotM * tr;
    PH[f] = ph; ph += eff / 30 / stride;
  }
  LAYERS = []; SETTLE = new Array(N).fill(0);
  SEGS = segsFrom(A.beats);
  built = PLAN;
};

const segLayers = (s: Seg, f: number, w: number, out: Layer[]) => {
  if (s.clip === "@getup") {
    const m = getupMix(((f - s.a) * (s.rate ?? 1)) / CR.getup.frames), G = CR.getup;
    out.push({ clip: G.lie, t: 1, w: w * m.lie, mode: "frame" }, { clip: G.sit, t: 1, w: w * m.sit, mode: "frame" }, { clip: G.stand, t: f, w: w * m.stand, mode: "loop" });
    return;
  }
  if (s.clip === "loco") {
    const m = smooth((SPD[f] - 0.06) / 0.22), tr = TROT[f], p = PH[f] - Math.floor(PH[f]);
    out.push({ clip: PR.idle, t: f, w: w * (1 - m), mode: "loop" }, { clip: PR.walk, t: p, w: w * m * (1 - tr), mode: "norm" },
      { clip: PR.trot, t: p, w: w * m * tr, mode: "norm" });
    return;
  }
  const r = s.rate ?? 1, dt = (f - s.a) * r;
  if (s.loop) { out.push({ clip: s.clip, t: s.c0! + dt, w, mode: "loop" }); return; }
  const c1 = s.c1!, c0 = s.c0!, k = c1 >= c0 ? Math.min(c1, c0 + dt) : Math.max(c1, c0 - dt);
  out.push({ clip: s.clip, t: k, w, mode: "frame" });
};

export const animalPose = (f: number): AnimalPose | null => {
  if (!PLAN?.animal) return null;
  if (built !== PLAN) build();
  const A = PLAN.animal, g = Math.max(0, Math.min(N - 1, Math.round(f)));
  let i = 0;
  while (i + 1 < SEGS.length && SEGS[i + 1].a <= g) i++;
  const s = SEGS[i], k = s.fade > 0 ? smooth((g - s.a) / s.fade) : 1, base: Layer[] = [];
  segLayers(s, g, k, base);
  if (k < 1 && i > 0) segLayers(SEGS[i - 1], g, 1 - k, base);
  const locoW = base.filter((l) => l.clip === PR.walk || l.clip === PR.trot).reduce((a, l) => a + l.w, 0);
  let curl = 0;
  for (const [a, b, o, side] of [...(A.curls ?? []), ...CURLS]) if (g >= a && g < b) curl = side * smooth((g - a) / 30) * (o ? smooth((b - g) / o) : 1);
  const chin = (A.chin ?? []).some(([a, b]) => g >= a && g < b) ? 1 : 0;
  let calm = 0;
  for (let d = -6; d <= 6; d++) calm += CALM[Math.max(0, Math.min(N - 1, g + d))] / 13;
  const ly = LAYERS.find((l) => g >= l.a && g < l.b);
  const layer = ly ? { clip: ly.clip, t: ly.c1 !== undefined ? Math.min(ly.c1, ly.c0 + (g - ly.a) * ly.rate) : ly.c0 + (g - ly.a) * ly.rate, w: smooth((g - ly.a) / 8) * smooth((ly.b - g) / 8) } : undefined;
  const lead = s.clip === "@getup" ? getupMix(((g - s.a) * (s.rate ?? 1)) / CR.getup.frames).lead * k : 0;
  return { pos: new THREE.Vector3(PX[g], PY[g], PZ[g]), yaw: YAW[g], base: base.filter((l) => l.w > 1e-3), turn: TRN[g] * locoW, curl, chin: Math.max(chin, 0.6 * (SETTLE[g] ?? 0)), calm, lead, layer };
};
export const profile = () => { if (PLAN?.animal && built !== PLAN) build(); return PR; };
export const clipRig = () => { if (PLAN?.animal && built !== PLAN) build(); return CR; };
/** gait at frame f for the checks: walk clip rate (1 = native) and trot weight */
export const gaitAt = (f: number) => { if (PLAN?.animal && built !== PLAN) build(); const g = Math.max(0, Math.min(N - 1, Math.round(f))), w = PR.walkM * PLAN!.animal!.scale / (PR.walkFrames / 30); return { rate: SPD[g] / w, trot: TROT[g] }; };
/** the beat segments (start, clip, one-shot end) for the checks */
export const segments = () => { if (PLAN?.animal && built !== PLAN) build(); return SEGS.map((s) => ({ a: s.a, clip: s.clip, end: s.loop || s.c1 === undefined ? null : s.a + Math.abs(s.c1 - s.c0!) / (s.rate ?? 1) })); };
