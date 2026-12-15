// The creature rig: one member's pose at frame f (track.ts channels, feet.ts planted feet) to one matrix per part, so
// a whole flock is drawn with instancing (herd.ts). Body: position, heading, gait bob and pitch, crouch (sit, lie),
// roll (play dead). Legs: two-bone IK from the hip (after a fixed first bone, the bird's thigh) or to the joint above a
// sloped last bone (a mammal's pastern), the middle joint bending the archetype's way (knees forward, elbows, hocks
// and a bird's ankle back, an insect's up and out). Neck, head, tail, wings, arms, spines and fins are in rig2.ts.
import * as THREE from "three";
import type { Spec } from "./spec";
import { GAITS, legCount, offsets } from "./gait";
import { CH, GAIT_IDS, Track, chan } from "./track";
import { Feet, footAt } from "./feet";
import { footH } from "./parts";
import { neckHead, tailChain, wingsArms, spine, Ctx } from "./rig2";

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = v3(0, 1, 0);
/** a bone from a to b, widths wx (along the hint, the belly side) and wz, as a matrix on a unit +y shape */
export const boneMat = (out: THREE.Matrix4, a: THREE.Vector3, b: THREE.Vector3, wx: number, wz: number, hint: THREE.Vector3) => {
  const yv = v3().subVectors(b, a), L = Math.max(1e-6, yv.length()); yv.divideScalar(L);
  const xv = hint.clone().addScaledVector(yv, -hint.dot(yv)); if (xv.lengthSq() < 1e-8) xv.set(1, 0, 0).addScaledVector(yv, -yv.x);
  xv.normalize(); const zv = v3().crossVectors(xv, yv);
  return out.makeBasis(xv.multiplyScalar(wx), yv.multiplyScalar(L), zv.multiplyScalar(wz)).setPosition(a);
};
export const knot = (out: THREE.Matrix4, p: THREE.Vector3, r: number) => out.makeScale(r, r, r).setPosition(p);

/** two-bone IK: root, target, lengths, pole direction; returns the middle joint, the end and how far it fell short */
export const ik2 = (R: THREE.Vector3, T: THREE.Vector3, a: number, b: number, pole: THREE.Vector3) => {
  const d0 = R.distanceTo(T), dir = v3().subVectors(T, R).normalize(), d = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-4, d0));
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (perp.lengthSq() < 1e-8) perp.set(0, 1, 0); perp.normalize();
  const mid = R.clone().addScaledVector(dir, along).addScaledVector(perp, h), end = R.clone().addScaledVector(dir, d);
  return { mid, end, short: Math.max(0, d0 - (a + b)), angle: Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b)))) /* the joint's inside angle: 180 straight */ };
};

export type Out = Record<string, THREE.Matrix4[]>;
/** per-member measures for the probe: worst leg stretch (m), the smallest middle-joint angle (deg) */
export type Meas = { stretch: number; minAngle: number; head: THREE.Vector3; body: THREE.Vector3 };

export const solve = (S: Spec, T: Track, F: Feet, m: number, f: number, out: Out, lookP?: THREE.Vector3): Meas => {
  const c = (k: number) => chan(T, m, k, f), x = c(CH.x), z = c(CH.z), yaw = c(CH.yaw), ph = c(CH.ph), air = c(CH.air);
  const g = GAIT_IDS[Math.round(c(CH.gait))], G = GAITS[g], crouch = c(CH.crouch), roll = c(CH.roll), lvl = c(CH.lvl), spd = c(CH.spd);
  const groundY = c(CH.vy), moving = Math.min(1, spd / (0.15 * Math.max(0.3, S.size)));
  const root = new THREE.Matrix4().compose(v3(x, groundY, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), v3(1, 1, 1));
  const Rq = new THREE.Quaternion().setFromAxisAngle(Y, yaw), W = (p: THREE.Vector3) => p.clone().applyMatrix4(root);
  // ---- body: bob twice a stride (once for a gallop or hop), pitch with the gait, crouch and roll ----
  const two = g === "gallop" || g === "hop" ? 1 : 2, wave = Math.cos(2 * Math.PI * two * ph);
  let bob = G ? -G.bob * S.hipY * wave * moving : 0;
  if (g === "hop") bob = G.hop * S.hipY * Math.max(0, Math.sin(2 * Math.PI * ph - 0.4)) * moving;
  const lie = S.arch === "crawler" ? 0.25 : S.legs.length ? 0.62 : 0, bodyY = S.body.y * (1 - lie * crouch) + bob + air;
  const pitch = S.pitch + (G ? G.pitch * lvl + G.pitch * 0.4 * Math.sin(2 * Math.PI * ph) * (g === "gallop" ? 1 : 0.3) : 0);
  const bodyQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(roll * Math.PI * 0.5, 0, -pitch, "XYZ"));
  const bodyC = v3(0, roll ? bodyY * (1 - roll) + (S.body.w * 0.5) * roll : bodyY, 0);
  const bodyM = new THREE.Matrix4().compose(bodyC, bodyQ, v3(1, 1, 1)), BW = (p: THREE.Vector3) => p.clone().applyMatrix4(bodyM).applyMatrix4(root);
  const down = v3(0, -1, 0).applyQuaternion(bodyQ).applyQuaternion(Rq), fwd = v3(1, 0, 0).applyQuaternion(bodyQ).applyQuaternion(Rq);
  if (out.body) out.body[0].multiplyMatrices(root, bodyM);
  if (out.abdomen && S.abdomen) out.abdomen[0].multiplyMatrices(root, bodyM).multiply(new THREE.Matrix4().compose(v3(-S.body.len * 0.45, 0, 0), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), 0.08 + 0.03 * Math.sin(2 * Math.PI * ph)), v3(1, 1, 1)));
  const meas: Meas = { stretch: 0, minAngle: 180, head: v3(), body: W(bodyC) };
  // ---- legs ----
  const nl = legCount(S), offs = offsets(S, g in GAITS ? g : "walk");
  for (let i = 0; i < nl; i++) {
    const L = S.legs[i >> 1], side = i % 2 ? -1 : 1, hip = BW(v3(L.at[0], L.at[1], side * L.at[2]));
    const [fx, fy, fz, state, u] = footAt(F, m, i, f), fh = footH(L);
    let ankle = v3(fx, fy + fh, fz);
    if (roll > 0.01) { const stiff = BW(v3(L.at[0] * 1.3, L.at[1] - L.bones[1] - L.bones[2], side * (L.at[2] + 0.3 * L.bones[2]))); ankle = ankle.lerp(stiff, roll); }
    if (crouch > 0.01 && S.arch !== "crawler") ankle.lerp(BW(v3(L.at[0] + 0.25 * L.bones[1], L.at[1] - L.bones[0] * 0.3, side * L.at[2])).setY(Math.max(fy + fh, ankle.y)), crouch * 0.7);
    const pole = (L.bend === "fwd" ? fwd.clone() : L.bend === "back" ? fwd.clone().negate() : v3(0, 1, 0).add(v3(0, 0, side * 0.6).applyQuaternion(Rq))).normalize();
    let top = hip.clone(), a = L.bones[1], b = L.bones[2], k0 = -1, last: THREE.Vector3 | null = null;
    if (L.fix === "first" && L.bones[0] > 0) { // a bird's thigh, hidden in the plumage, then shank and tarsus
      top = BW(v3(L.at[0] + 0.3 * L.bones[0], L.at[1] - 0.95 * L.bones[0], side * (L.at[2] + 0.1 * L.bones[0])));
      boneMat(out.legU[i], hip, top, L.w * 1.6, L.w * 1.6, fwd); k0 = 0;
    } else if (L.fix === "last") { // a mammal's pastern keeps its slope (folds back in the swing); IK reaches its top
      const hind = L.bend === "fwd", slope = (hind ? -0.35 : -0.18) - (state === 0 ? 0.9 * Math.sin(Math.PI * u) : 0);
      const dirL = v3(Math.sin(slope), Math.cos(slope), 0).applyQuaternion(Rq);
      last = ankle.clone(); ankle = last.clone().addScaledVector(dirL, L.bones[2]); a = L.bones[0]; b = L.bones[1];
    } else if (out.legU) out.legU[i].makeScale(0, 0, 0);
    const r = ik2(top, ankle, a, b, pole);
    meas.stretch = Math.max(meas.stretch, state === 1 ? r.short : 0); // a swinging foot out of reach lifts early (drawn at the leg's end)
    if (last && r.short > 0) last.add(v3().subVectors(r.end, ankle)); meas.minAngle = Math.min(meas.minAngle, (r.angle * 180) / Math.PI);
    const B1 = L.fix === "last" ? out.legU : out.legM, B2 = L.fix === "last" ? out.legM : out.legL;
    const w1 = L.fix === "last" ? L.w * 2.7 : L.w * 1.25; // the mammal thigh cone (taper 0.45, herd.ts) meets the knee at 1.2 w
    boneMat(B1[i], top, r.mid, w1, L.fix === "last" ? L.w * 1.9 : w1, fwd); boneMat(B2[i], r.mid, r.end, L.w, L.w, fwd);
    if (L.fix === "last") boneMat(out.legL[i], r.end, last!, L.w * 0.8, L.w * 0.8, fwd);
    else if (k0 < 0 && out.legU) out.legU[i].makeScale(0, 0, 0);
    knot(out.knot[i * 2], r.mid, L.w * (L.fix === "last" ? 1.1 : 1.2)); knot(out.knot[i * 2 + 1], r.end, L.w * (L.fix === "last" ? 0.98 : 1.1));
    const foot = L.fix === "last" ? last! : r.end, curl = state === 0 ? Math.sin(Math.PI * u) : 0;
    const fq = Rq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), (L.foot === "toes" ? -0.9 : -0.4) * curl));
    out.foot[i].compose(foot, fq, v3(1, 1, 1));
  }
  const ctx: Ctx = { S, f, ph, g, lvl, moving, crouch, roll, yaw, root, bodyM, BW, W, Rq, bodyQ, down, fwd, T, m, offs };
  ctx.lookP = lookP;
  spine(ctx, out); // swimmers and serpents place their head on the spine
  meas.head = neckHead(ctx, out, c(CH.head), c(CH.look));
  tailChain(ctx, out); wingsArms(ctx, out, c(CH.wing));
  return meas;
};
