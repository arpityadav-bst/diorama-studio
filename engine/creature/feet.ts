// Planted feet (no foot slide, by construction): a stepping controller run once over the precomputed track. A foot
// stays locked where it landed; it lifts when its gait phase says so (gait.ts offsets and duty), swings in an arc and
// lands ahead of its hip by half a stance (retargeted every frame of the swing, so it lands where the body will be).
// When the creature stops, any foot left out of place takes one settling step (never two of a pair at once); a foot
// about to over-reach steps at once. Flyers in the air tuck their feet. Per foot per frame: x, y, z, state (1 planted,
// 0 swinging, 2 tucked) and the swing progress.
import type { Spec } from "./spec";
import { GAITS, offsets, legCount, strideOf } from "./gait";
import { CH, NCH, GAIT_IDS, Track } from "./track";
import { groundAt } from "../world/registry";

export const FK = 5;
export type Feet = Float32Array[][]; // [member][leg] -> N * FK

/** a point in the creature's own frame (x forward, z left) to world x, z */
export const toWorld = (x: number, z: number, yaw: number, lx: number, lz: number): [number, number] =>
  [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
export const restOf = (S: Spec, leg: number) => { const L = S.legs[leg >> 1], s = leg % 2 ? -1 : 1; return [L.at[0] + (L.fwd ?? 0), s * (L.at[2] + (L.spread ?? 0))]; };

export const plantFeet = (S: Spec, T: Track, fps: number): Feet => {
  const nl = legCount(S), dt = 1 / fps, out: Feet = [];
  if (!nl) return out;
  for (let m = 0; m < T.n; m++) {
    const D = T.data[m], legs = Array.from({ length: nl }, () => new Float32Array(T.N * FK));
    const st = Array.from({ length: nl }, (_, i) => {
      const r = restOf(S, i), [x, z] = toWorld(D[CH.x], D[CH.z], D[CH.yaw], r[0], r[1]);
      return { P: [x, z], A: [x, z], B: [x, z], t0: 0, Ts: 0, swing: false, cyc: -1, lift: 0 };
    });
    // how far a planted foot may trail or lead the hip before the leg straightens: the IK's own reach from its top
    // joint (a bird's knee under the fixed thigh, a mammal's hip) at standing height, with 5% to spare
    const lim = S.legs.map((L) => { const first = L.fix === "first", topH = S.body.y + L.at[1] - (first ? 0.95 * L.bones[0] : 0), use = 0.95 * (first ? L.bones[1] + L.bones[2] : L.bones[0] + L.bones[1] + 0.9 * L.bones[2]);
      return Math.sqrt(Math.max(use * use - topH * topH, 0.0625 * use * use)); });
    for (let f = 0; f < T.N; f++) {
      const o = f * NCH, x = D[o + CH.x], z = D[o + CH.z], yaw = D[o + CH.yaw], s = D[o + CH.spd], g = GAIT_IDS[D[o + CH.gait]];
      const G = GAITS[g] ?? GAITS.walk, offs = offsets(S, g in GAITS ? g : "walk"), stride = strideOf(S, g in GAITS ? g : "walk", Math.max(s, 0.05));
      const cyc = stride / Math.max(s, 0.05), fp = f > 0 ? (f - 1) * NCH : o;
      const vx = (x - D[fp + CH.x]) * fps, vz = (z - D[fp + CH.z]) * fps;
      const tucked = !!S.wings?.fly && D[o + CH.air] > 0.15 * S.hipY;
      for (let i = 0; i < nl; i++) {
        const F = st[i], L = S.legs[i >> 1], r = restOf(S, i), [rx, rz] = toWorld(x, z, yaw, r[0], r[1]), [hx, hz] = toWorld(x, z, yaw, L.at[0], (i % 2 ? -1 : 1) * L.at[2]);
        const out4 = legs[i], k = f * FK;
        if (tucked) { out4[k] = hx; out4[k + 2] = hz; out4[k + 1] = D[o + CH.y] + S.body.y * 0.6; out4[k + 3] = 2; F.P = [rx, rz]; F.swing = false; continue; }
        const lead = (L2: number) => [rx + vx * L2, rz + vz * L2];
        if (!F.swing) {
          const q = D[o + CH.ph] + offs[i], c = Math.floor(q), frac = q - c, far = Math.hypot(F.P[0] - hx, F.P[1] - hz) > lim[i >> 1];
          const off = Math.hypot(F.P[0] - rx, F.P[1] - rz), moving = s > 0.04 * Math.max(0.3, S.size);
          const pair = i ^ 1, pairDown = !st[pair]?.swing;
          let Ts = 0;
          if (moving && frac >= G.duty && F.cyc !== c) { Ts = Math.max(0.09, Math.min(0.6, (1 - G.duty) * cyc)); F.cyc = c; }
          else if (!moving && off > 0.1 * S.hipY + 0.01 * S.size && pairDown && !st.some((q2) => q2.swing)) Ts = 0.24;
          else if (far) Ts = 0.12;
          if (Ts) { F.swing = true; F.t0 = f; F.Ts = Ts * fps; F.A = F.P.slice(); F.lift = (moving ? G.lift : 0.06) * S.hipY; }
        }
        if (F.swing) {
          const left = Math.max(0, F.t0 + F.Ts - f) / fps, tgt = s > 0.02 ? lead(left + G.duty * cyc * 0.5 * (S.arch === "crawler" ? 0.6 : 1)) : [rx, rz];
          F.B = tgt;
          const u = Math.min(1, (f - F.t0) / F.Ts), e = u * u * (3 - 2 * u);
          const px = F.A[0] + (F.B[0] - F.A[0]) * e, pz = F.A[1] + (F.B[1] - F.A[1]) * e;
          out4[k] = px; out4[k + 2] = pz; out4[k + 1] = groundAt(px, pz) + F.lift * Math.sin(Math.PI * u) ** 0.8; out4[k + 3] = 0; out4[k + 4] = u;
          if (u >= 1) { F.swing = false; F.P = [px, pz]; }
          continue;
        }
        out4[k] = F.P[0]; out4[k + 2] = F.P[1]; out4[k + 1] = groundAt(F.P[0], F.P[1]); out4[k + 3] = 1; out4[k + 4] = 0;
      }
    }
    out.push(legs);
  }
  return out;
};
/** a foot's world point at frame f (interpolated) and its state */
export const footAt = (F: Feet, m: number, leg: number, f: number): [number, number, number, number, number] => {
  const A = F[m][leg], N = A.length / FK, f0 = Math.max(0, Math.min(N - 1, Math.floor(f))), f1 = Math.min(N - 1, f0 + 1), u = Math.max(0, Math.min(1, f - f0));
  const g = (c: number) => A[f0 * FK + c] + (A[f1 * FK + c] - A[f0 * FK + c]) * u;
  return [g(0), g(1), g(2), A[f0 * FK + 3], g(4)];
};
