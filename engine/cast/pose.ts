// Free-pose front body for the Ghost Army cast, built from the template toon kit (same head, face, hat, torso and
// thick-thin plum ink as bodyFront in ../ghost/toon.ts) but with caller-driven arms and legs: squat, one raised foot,
// shrug, hand to the mouth, brush to a canvas. Design space 600 x 1000 (soles at y = 975).
import { Pen, Outfit, Expr, INK, SKIN, blobPts, headBlob, thickAngle, faceFront, hatOn, mul, mix, shade, Blob } from "./toon";

type P2 = [number, number];
export type Arm = { pts: [P2, P2, P2]; front?: boolean };
/** body landmarks handed to the arm builder and the overlay callback */
export type Body = {
  sh: (side: number) => P2; tcx: number; chin: number; crown: number; hc: number; torsoBot: number; hipY: number;
  W: number; HH: number; u: number; light: number;
};
export type PoseOpts = {
  expr?: Expr; blink?: number; light?: number; facing?: -1 | 0 | 1; seed?: number; look?: number; tilt?: number; headTilt?: number;
  /** 0 = standing .. 1 = deep knees-bent squat (hips drop ~0.5 head-heights) */
  squat?: number;
  /** lift of the left / right foot in design units (a step, a pump stroke) */
  lift?: [number, number];
  /** both legs as a seated pose (on a crate; the caller draws the seat) */
  sit?: boolean;
  arms: (b: Body) => Arm[];
  /** extra drawing on top (headphones, brush, microphone, stars), in the body's frame */
  over?: (p: Pen, b: Body) => void;
};
const SH_SKIN: [number, number, number] = [0.96, 0.86, 0.84];
const SH_CLOTH: [number, number, number] = [0.64, 0.66, 0.74];
const curve = (a: P2, k: P2, b: P2, n = 10): P2[] => {
  const c: P2 = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2], out: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]); }
  return out;
};
const foot = (p: Pen, a: P2, b: P2, w: number, col: string) => { if (col !== INK) p.stroke([a, b], w + 3, INK); p.stroke([a, b], w, col); };

export const posed = (p: Pen, o: Outfit, opts: PoseOpts) => {
  const { expr = "neutral", blink = 0, light = -2.1, facing = 0, seed = 1, look = 0, tilt = 0, headTilt = 0, squat = 0, lift = [0, 0], sit = false } = opts;
  const skin = o.skin ?? SKIN, H = headBlob(seed, 118, facing), W = 2 * H.a, HH = 2 * H.b, u = W / 100, sole = 975;
  const legs = 1.4 * HH, drop = sit ? 0.62 * legs : squat * 0.5 * HH;
  const torsoBot = sole - legs + drop, chin = torsoBot - 1.1 * HH, hc = chin - H.b, crown = hc - H.b, hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light), ow = 5 * u;
  const legCol = mix(o.pants, INK, 0.55), armCol = mix(o.jacket, INK, 0.5), legW = 5.8 * u, footW = 7.5 * u;
  p.rot = null;
  // ---- legs: knees bow outward with the squat; a lifted foot rises with its knee pulled up ----
  for (const [side, up] of [[-1, lift[0]], [1, lift[1]]] as const) {
    const hx = 300 + side * 15 * u;
    if (sit) {
      const k: P2 = [300 + side * 30 * u, hipY + 0.02 * HH], f: P2 = [300 + side * 40 * u, sole - 6 * u];
      p.stroke([[hx, hipY], k, f], legW, legCol);
      foot(p, [f[0] - side * 2 * u, f[1]], [f[0] + side * 12 * u, f[1] - 3 * u], footW, o.boots);
      continue;
    }
    const fx = 300 + side * (22 + 14 * squat) * u, fy = sole - 4 * u - up;
    const k: P2 = [(hx + fx) / 2 + side * (1.5 * u + 34 * u * squat + up * 0.25), (hipY + fy) / 2 - up * 0.2 - 10 * u * squat];
    p.stroke(curve([hx, hipY], k, [fx, fy]), legW, legCol);
    foot(p, [fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u], footW, o.boots);
  }
  // ---- upper body ----
  p.rot = tilt ? [(tilt * Math.PI) / 180, 300, hipY] : null;
  const T: Blob = { a: (0.4 * W) / 1.06, b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.6, egg: 0.12, asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 3 * u * facing, tp = blobPts(tcx, torsoBot - T.b, T);
  const B: Body = { sh: (s) => [tcx + s * 0.85 * T.a, chin + 0.12 * HH], tcx, chin, crown, hc, torsoBot, hipY, W, HH, u, light };
  const arms = opts.arms(B);
  const drawArm = (a: Arm) => { p.stroke(curve(a.pts[0], a.pts[1], a.pts[2]), 5.2 * u, armCol); p.dot(a.pts[2][0], a.pts[2][1], 5.5 * u); };
  for (const a of arms) if (!a.front) drawArm(a);
  p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
  p.clip(tp, () => {
    if (o.belt) p.band([[tcx - 1.3 * T.a, torsoBot - 0.18 * HH], [tcx + 1.3 * T.a, torsoBot - 0.18 * HH]], o.belt, 0.07 * HH, 1.4 * u);
    for (let i = 0; i < 3; i++) { const y = chin + 0.14 * HH + i * 0.22 * HH; p.dot(tcx + 2 * u * facing, y, 3 * u, INK); p.dot(tcx + 2 * u * facing, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7)); }
  });
  p.inkRing(tp, ow, thick);
  for (const a of arms) if (a.front) drawArm(a);
  // ---- head ----
  p.rot = tilt || headTilt ? [((tilt + headTilt) * Math.PI) / 180, 300, chin] : null;
  const hp = blobPts(300, hc, H);
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  hatOn(p, o, hp, H, 300, hc, light, seed, facing, false);
  const brim = !!o.hat && o.hat !== "hair" && o.hat !== "cap";
  faceFront(p, 300, hc, W, expr, facing, look, blink, brim, skin, o.moustache);
  p.rot = null;
  opts.over?.(p, B);
};

// ---------------- arm presets ----------------
/** both hands overhead `raise` units above the crown (lifting) */
export const armsUp = (raise: number, spread = 0.6) => (b: Body): Arm[] =>
  [-1, 1].map((s) => ({ pts: [b.sh(s), [b.tcx + s * 0.74 * b.W, b.chin - 0.12 * b.HH], [b.tcx + s * spread * b.W, b.crown - raise]] as [P2, P2, P2] }));
/** shrug 0..1: elbows out and down, forearms up, open hands at shoulder height */
export const armsShrug = (k: number) => (b: Body): Arm[] => [-1, 1].map((s) => {
  const S = b.sh(s), down: P2 = [b.tcx + s * 0.62 * b.W, b.chin + 0.95 * b.HH], E: P2 = [b.tcx + s * 0.62 * b.W, S[1] + 0.42 * b.HH];
  const Hd: P2 = [b.tcx + s * (0.62 + 0.38 * k) * b.W, S[1] + (0.9 - 0.95 * k) * b.HH];
  return { pts: [S, E, k > 0 ? Hd : down] as [P2, P2, P2] };
});
/** arms hanging at the sides (a little swing) */
export const armsDown = (sw = 0) => (b: Body): Arm[] => [-1, 1].map((s) => {
  const S = b.sh(s);
  return { pts: [S, [b.tcx + s * 0.5 * b.W, S[1] + 0.48 * b.HH], [b.tcx + s * (0.52 * b.W) + s * sw * s * 6 * b.u, b.chin + 1.04 * b.HH]] as [P2, P2, P2] };
});
/** hands on the hips */
export const armsHips = () => (b: Body): Arm[] => [-1, 1].map((s) => {
  const S = b.sh(s);
  return { pts: [S, [b.tcx + s * 0.78 * b.W, S[1] + 0.32 * b.HH], [b.tcx + s * 0.4 * b.W, b.torsoBot - 0.2 * b.HH]] as [P2, P2, P2] };
});
/** one hand to a point (x, y design units), the other hanging */
export const armTo = (side: number, H: P2, front = true) => (b: Body): Arm[] => {
  const o = -side, S = b.sh(side), So = b.sh(o);
  const E: P2 = [(S[0] + H[0]) / 2 + side * 0.25 * b.W, (S[1] + H[1]) / 2 + 0.25 * b.HH];
  return [{ pts: [So, [b.tcx + o * 0.5 * b.W, So[1] + 0.48 * b.HH], [b.tcx + o * 0.52 * b.W, b.chin + 1.04 * b.HH]] }, { pts: [S, E, H], front }];
};

/** a talking open mouth painted over the face (mouth centre from faceFront: cx + 8u facing, cy + 20u) */
export const mouthOpen = (p: Pen, b: Body, skin: string, facing: number, k = 1) => {
  const u = b.u, mx = 300 + 8 * u * facing, my = b.hc + 20 * u;
  p.ell(mx, my - 2 * u, 13 * u, 7 * u, skin, 0);
  p.ell(mx, my, 9 * u * k, 8 * u * k, "#5a1e28", 3 * u);
  p.ell(mx + 1.5 * u, my + 4 * u * k, 4.5 * u * k, 2.5 * u * k, "#e86e78", 0);
};
