// The rest of the rig (rig.ts calls it): neck and head (an S-curved Bezier chain from the chest to the head target,
// pecking and grazing to the ground, running low, looking round), eyes, the tail (a swaying chain, or a fan, puff or
// curl), wings (folded on the flank, flapping, gliding), arms (a person's swing, a theropod's, a crab's claws) and the
// spine of swimmers (a travelling wave, side to side or up and down) and serpents (each segment on the head's own trail).
import * as THREE from "three";
import type { Spec } from "./spec";
import { CH, NCH, Track } from "./track";
import { eyeSpots } from "./head";
import { boneMat, knot, v3, Out } from "./rig";

export type Ctx = {
  S: Spec; f: number; ph: number; g: string; lvl: number; moving: number; crouch: number; roll: number; yaw: number;
  root: THREE.Matrix4; bodyM: THREE.Matrix4; BW: (p: THREE.Vector3) => THREE.Vector3; W: (p: THREE.Vector3) => THREE.Vector3;
  Rq: THREE.Quaternion; bodyQ: THREE.Quaternion; down: THREE.Vector3; fwd: THREE.Vector3; T: Track; m: number; offs: number[];
  lookP?: THREE.Vector3; headAt?: { p: THREE.Vector3; q: THREE.Quaternion };
};
const bez = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number) => { const s = 1 - t;
  return v3().addScaledVector(p0, s * s * s).addScaledVector(p1, 3 * s * s * t).addScaledVector(p2, 3 * s * t * t).addScaledVector(p3, t * t * t); };
const hh = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
/** a smooth chain: segment i is a frustum from w0 t^i to w0 t^(i+1) (segGeo built with the same taper t, chainW), and
 *  each joint is an ellipsoid of exactly the end width, so bends never show a ledge or a gap; `flat` squeezes it sideways */
const chainOut = (pts: THREE.Vector3[], w0: number, t: number, seg: THREE.Matrix4[], kn: THREE.Matrix4[], hint: THREE.Vector3, flat = 1, last = 1) => {
  const xv = v3(), yv = v3(), zv = v3();
  for (let i = 0; i < seg.length; i++) {
    const w = w0 * t ** i, we = w * t * (i === seg.length - 1 ? last : 1);
    boneMat(seg[i], pts[i], pts[i + 1], w, w * flat, hint); seg[i].extractBasis(xv, yv, zv);
    kn[i].makeBasis(xv.normalize().multiplyScalar(we), yv.normalize().multiplyScalar(we), zv.normalize().multiplyScalar(we * flat)).setPosition(pts[i + 1]);
  }
};
/** a chain's start width and per-segment taper (herd.ts builds the segment geometry with the same t) */
export const chainW = (S: Spec, which: "neck" | "tail") => {
  if (which === "neck") { const n = S.neck?.segs ?? 1; return { w0: (S.neck?.w ?? 0) * 1.25, t: (0.8 / 1.25) ** (1 / n), flat: S.arch === "quadruped" ? 0.62 : 1 }; }
  const T = S.tail!, n = T.segs, at = (u: number) => T.w * (T.kind === "bushy" ? 1.3 - 0.5 * u : T.kind === "hair" ? 0.8 + 0.6 * u : T.kind === "thick" ? 1.6 - 1.3 * u : 1 - 0.55 * u);
  return { w0: at(0), t: (at(1) / at(0)) ** (1 / n), flat: 1 };
};
const eyes = (c: Ctx, out: Out, H: THREE.Vector3, q: THREE.Quaternion) => {
  const S = c.S, e = S.eye.size, front = S.upright ? 0.15 : 0.6;
  eyeSpots(S).forEach((p, k) => { const side = k ? -1 : 1, ep = v3(...p).applyQuaternion(q).add(H), eq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), side * front));
    out.eye[k].compose(ep, eq, v3(e, e, e)); });
};

export const neckHead = (c: Ctx, out: Out, head: number, look: number): THREE.Vector3 => {
  const S = c.S;
  if (c.headAt) { out.head[0].compose(c.headAt.p, c.headAt.q, v3(1, 1, 1)); eyes(c, out, c.headAt.p, c.headAt.q); return c.headAt.p; }
  const N = S.neck, hs = S.head.size;
  let base: THREE.Vector3, H: THREE.Vector3, pitch = 0, nyaw = 0;
  const peckT = (c.f / 30 + hh(c.m, 3) * 4) % (0.9 + 0.5 * hh(c.m, 5)), peck = S.arch === "bird" ? Math.sin(Math.PI * Math.min(1, peckT / 0.45)) ** 2 : 0.85 + 0.15 * Math.sin(c.f * 0.2 + c.m);
  if (N) {
    base = c.BW(v3(N.base[0], N.base[1], 0));
    let rx = N.rest[0] + 0.25 * N.len * c.lvl * c.moving, ry = (N.rest[1] - 0.14 * N.len * c.lvl * c.moving) * (1 - 0.3 * c.crouch);
    const d = head * peck, gx = N.rest[0] + 0.45 * N.len, gy = hs * 0.4;
    rx += (gx - rx) * d; ry += (gy - ry) * d; pitch = -1.15 * d + 0.08 * c.lvl * c.moving;
    if (c.roll > 0.01) { ry = ry * (1 - c.roll) + hs * 0.5 * c.roll; rx += N.len * 0.3 * c.roll; }
    H = c.W(v3(rx, ry + (c.BW(v3()).y - c.W(v3(0, S.body.y, 0)).y) * 0.6, 0));
    if (look > 0.01 && c.lookP) { const to = c.lookP.clone().sub(base), want = Math.atan2(-to.z, to.x) - c.yaw; nyaw = Math.atan2(Math.sin(want), Math.cos(want)) * look * 0.8; }
    if (nyaw) { const rel = H.clone().sub(base).applyAxisAngle(v3(0, 1, 0), nyaw); H = base.clone().add(rel); }
    // reach: the head never stretches the neck past 1.3 times its length
    const rel = H.clone().sub(base), maxL = N.len * 1.3 + hs * 0.3; if (rel.length() > maxL) H = base.clone().add(rel.setLength(maxL));
    const L = H.distanceTo(base), up = v3(0, 1, 0), dir = v3(1, 0, 0).applyQuaternion(c.Rq).applyAxisAngle(up, nyaw);
    const bird = S.arch === "bird" && N.len > 2 * hs;
    const p1 = base.clone().addScaledVector(dir, (bird ? 0.12 : 0.3) * L).addScaledVector(up, (bird ? 0.32 : 0.12) * L);
    const p2 = H.clone().addScaledVector(dir, (bird ? -0.16 : -0.25) * L).addScaledVector(up, (bird ? -0.22 : -0.05) * L);
    const n = out.neckSeg.length, pts: THREE.Vector3[] = [];
    const tab: THREE.Vector3[] = []; for (let i = 0; i <= 40; i++) tab.push(bez(base, p1, p2, H, i / 40));
    const acc = [0]; for (let i = 1; i <= 40; i++) acc.push(acc[i - 1] + tab[i].distanceTo(tab[i - 1]));
    const atD = (dd: number) => { let i = 1; while (i < 40 && acc[i] < dd) i++; const t = (dd - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]); return v3().lerpVectors(tab[i - 1], tab[i], t); };
    for (let i = 0; i <= n; i++) pts.push(atD((acc[40] * i) / n));
    const cw = chainW(S, "neck"); chainOut(pts, cw.w0, cw.t, out.neckSeg, out.neckKnot, c.down, cw.flat);
  } else { H = c.BW(v3(S.body.len * 0.5 + hs * 0.35, S.body.h * 0.05, 0)); pitch = -0.6 * head * peck; base = H; }
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, c.yaw + nyaw, pitch, "YZX"));
  if (S.upright) q.multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), 0.04 * Math.sin(2 * Math.PI * c.ph * 2) * c.moving));
  out.head[0].compose(H, q, v3(1, 1, 1)); eyes(c, out, H, q);
  return H;
};

export const tailChain = (c: Ctx, out: Out) => {
  const S = c.S, T = S.tail; if (!T) return;
  const rear = c.BW(v3(-S.body.len * 0.46, S.arch === "bird" ? -S.body.h * 0.05 : S.body.h * 0.18, 0)), wag = Math.sin(c.f * 0.11 + c.m) * 0.12 + 0.25 * Math.sin(2 * Math.PI * c.ph * 2) * c.moving;
  if (out.tailBit) { out.tailBit[0].multiplyMatrices(c.root, c.bodyM).multiply(new THREE.Matrix4().compose(v3(-S.body.len * 0.44, S.body.h * 0.1, 0), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), wag * 0.3), v3(1, 1, 1))); return; }
  const n = out.tailSeg.length, segL = T.len / n, pts = [rear];
  let ang = T.lift, dir: THREE.Vector3;
  for (let i = 0; i < n; i++) {
    const t = i / n, droop = T.kind === "thin" || T.kind === "tuft" ? 0.12 : T.kind === "hair" ? 0.25 : 0.03;
    ang -= droop * (1 + c.lvl * c.moving * -0.6); const side = wag * (0.4 + t) * (T.kind === "thick" ? 0.4 : 1);
    dir = v3(-Math.cos(ang) * Math.cos(side), Math.sin(ang), Math.sin(side)).applyQuaternion(c.bodyQ).applyQuaternion(c.Rq);
    pts.push(pts[i].clone().addScaledVector(dir, segL));
  }
  const cw = chainW(S, "tail"); chainOut(pts, cw.w0, cw.t, out.tailSeg, out.tailKnot, c.down, 1, T.kind === "tuft" ? 2.2 / 0.45 : 1);
};

export const wingsArms = (c: Ctx, out: Out, wing: number) => {
  const S = c.S, B = S.body, q = c.Rq.clone().multiply(c.bodyQ);
  if (S.wings && out.wingIn) {
    const open = Math.min(1, wing * 2), flap = Math.max(0, wing - 0.5) * 2, a = flap ? 0.95 * Math.sin(2 * Math.PI * c.ph) : 0.12, half = S.wings.span / 2;
    for (const [k, s] of [[0, 1], [1, -1]] as const) {
      const sh = c.BW(v3(B.len * 0.16, B.h * 0.24, s * B.w * 0.4));
      const basis = (span: THREE.Vector3, chord: THREE.Vector3) => { const x = span.normalize(), y = v3().crossVectors(chord, x).normalize(), z = v3().crossVectors(x, y); return new THREE.Matrix4().makeBasis(x, y, z); };
      const fold = (t: THREE.Vector3, o: THREE.Vector3) => t.lerp(o, open);
      const spanI = fold(v3(-1, 0.18, s * 0.22), v3(0.05, Math.sin(a), s * Math.cos(a))).applyQuaternion(q), chordI = fold(v3(-0.3, -0.95, 0), v3(-1, 0, 0)).applyQuaternion(q);
      out.wingIn[k].copy(basis(spanI.clone(), chordI)).setPosition(sh);
      const tip = sh.clone().addScaledVector(spanI.clone().normalize(), half * 0.44), a2 = a * 1.3;
      const spanO = fold(v3(-1, 0.06, s * 0.05), v3(0, Math.sin(a2), s * Math.cos(a2))).applyQuaternion(q);
      if (S.wings.kind === "flipper") out.wingOut[k].makeScale(0, 0, 0); else out.wingOut[k].copy(basis(spanO, chordI.clone())).setPosition(tip);
    }
  }
  const A = S.arms; if (!A || !out.armU) return;
  for (const [k, s] of [[0, 1], [1, -1]] as const) {
    const sh = c.BW(v3(A.at[0], A.at[1], s * A.at[2])), sw = A.swing * Math.sin(2 * Math.PI * (c.ph + (c.offs[k ^ 1] ?? 0.5))) * c.moving;
    const d1 = (A.claw ? v3(0.6, 0.15, s * 0.75) : S.upright ? v3(Math.sin(sw), -Math.cos(sw), s * 0.12) : v3(0.45, -0.8, s * 0.2)).normalize().applyQuaternion(q);
    const d2 = (A.claw ? v3(1, 0.1, -s * 0.35) : S.upright ? v3(Math.sin(sw + 0.35 + 0.35 * c.moving), -Math.cos(sw + 0.35 + 0.35 * c.moving), s * 0.04) : v3(0.9, -0.3, 0)).normalize().applyQuaternion(q);
    const el = sh.clone().addScaledVector(d1, A.bones[0]), wr = el.clone().addScaledVector(d2, A.bones[1]);
    boneMat(out.armU[k], sh, el, A.w * 1.15, A.w * 1.15, c.fwd); boneMat(out.armL[k], el, wr, A.w, A.w, c.fwd); knot(out.armKnot[k], el, A.w * 1.05);
    out.hand[k].compose(wr, new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), d2), v3(1, 1, 1));
  }
};

/** cumulative distance travelled per frame (cached on the track), for serpents riding their own trail */
const cumOf = (T: Track, m: number) => {
  const tt = T as Track & { cum?: Float32Array[] }; tt.cum ??= [];
  if (!tt.cum[m]) { const D = T.data[m], a = new Float32Array(T.N); for (let f = 1; f < T.N; f++) a[f] = a[f - 1] + Math.hypot(D[f * NCH] - D[(f - 1) * NCH], D[f * NCH + 2] - D[(f - 1) * NCH + 2]); tt.cum[m] = a; }
  return tt.cum[m];
};
export const spine = (c: Ctx, out: Out) => {
  const S = c.S; if (!out.spineSeg) return;
  const n = out.spineSeg.length, L = S.size, pts: THREE.Vector3[] = [], wh: number[] = [], ww: number[] = [], wv = S.wave;
  if (S.arch === "serpent") {
    const cum = cumOf(c.T, c.m), D = c.T.data[c.m], fi = Math.min(c.T.N - 1, Math.max(0, Math.round(c.f))), seg = L / n, y0 = D[fi * NCH + CH.y];
    const at = (d: number) => { let lo = 0, hi = fi; if (d <= 0) { const yw = D[CH.yaw]; return v3(D[0] + d * Math.cos(yw), 0, D[2] - d * Math.sin(yw)); }
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid - 1; }
      const u = Math.min(1, (d - cum[lo]) / Math.max(1e-6, cum[Math.min(fi, lo + 1)] - cum[lo])), j = Math.min(fi, lo + 1);
      return v3(D[lo * NCH] + (D[j * NCH] - D[lo * NCH]) * u, 0, D[lo * NCH + 2] + (D[j * NCH + 2] - D[lo * NCH + 2]) * u); };
    for (let i = 0; i <= n; i++) {
      const d = cum[fi] - i * seg, p = at(d), q2 = at(d - seg * 0.5), tan = p.clone().sub(q2).normalize(), side = v3(-tan.z, 0, tan.x);
      const r = (S.body.w / 2) * (i < 2 ? 0.75 + 0.12 * i : 1) * (1 - 0.85 * (i / n) ** 3);
      p.addScaledVector(side, wv.amp * L * Math.sin(2 * Math.PI * (c.ph - (i * seg) / (wv.len * L))) * Math.min(1, i / 3)); p.y = y0 + (S.swim ? 0 : r * 0.9);
      pts.push(p); wh.push(r * (S.body.h / S.body.w)); ww.push(r);
    }
    for (let i = 0; i < n; i++) boneMat(out.spineSeg[i], pts[i + 1], pts[i], wh[i], ww[i], v3(0, -1, 0));
    for (let i = 0; i < n; i++) knot(out.spineKnot[i], pts[i + 1], Math.min(wh[i], ww[i]));
    const hd = pts[0].clone().sub(pts[1]).normalize(); c.headAt = { p: pts[0].clone().addScaledVector(hd, S.head.size * 0.3), q: new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), hd) };
    return;
  }
  const side = S.undulate === "up" ? v3(0, 1, 0) : v3(0, 0, 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = L * (0.28 - 0.88 * t), prof = Math.max(0.12, Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.95)) ** 0.7);
    const off = wv.amp * L * (0.25 + t * t) * Math.sin(2 * Math.PI * (c.ph - (t * 0.9) / wv.len)) * (0.6 + 0.4 * c.moving);
    pts.push(c.BW(v3(x, 0, 0).addScaledVector(side, off))); wh.push((S.body.h / 2) * prof); ww.push((S.body.w / 2) * prof);
  }
  for (let i = 0; i < n; i++) boneMat(out.spineSeg[i], pts[i + 1], pts[i], wh[i], ww[i], c.down);
  for (let i = 0; i < n; i++) knot(out.spineKnot[i], pts[i + 1], Math.min(wh[i], ww[i]));
  const hd = pts[0].clone().sub(pts[1]).normalize(), hq = new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), hd);
  c.headAt = { p: pts[0].clone().addScaledVector(hd, S.head.size * 0.05), q: hq };
  const tl = pts[n].clone().sub(pts[n - 1]).normalize();
  if (!out.finTail) return;
  out.finTail[0].compose(pts[n], new THREE.Quaternion().setFromUnitVectors(v3(-1, 0, 0), tl), v3(1, 1, 1));
  const di = Math.round(n * 0.35); if (out.finDorsal) out.finDorsal[0].compose(pts[di].clone().addScaledVector(c.down, -wh[di] * 0.9), c.Rq.clone().multiply(c.bodyQ), v3(1, 1, 1));
  if (out.finPec) for (const [k, s] of [[0, 1], [1, -1]] as const) out.finPec[k].compose(pts[1].clone().addScaledVector(c.down, wh[1] * 0.5), c.Rq.clone().multiply(c.bodyQ).multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), s * 0.9)), v3(1, 1, s));
};
