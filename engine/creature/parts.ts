// The rest of a creature's parts (metres): eyes, feet of every kind, wings (inner and outer halves), fins, hands and
// claws, an insect's abdomen, and the static tail kinds (a bird's fan, a rabbit's puff, a pig's curl). Origins are where
// the rig attaches each part: a foot at its ankle (the sole is footH below), a wing at its shoulder (x out along the
// span, z back along the chord), a fin at its root.
import * as THREE from "three";
import type { LegSpec, Spec } from "./spec";
import { blob, col, coatColor, merge, paint, vnoise } from "./coat";

type G = THREE.BufferGeometry;
const ell = (L: number, H: number, W: number) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(L / 2, H / 2, W / 2); return g; };
const at = (g: G, x: number, y: number, z: number) => { g.translate(x, y, z); return g; };

/** eyeball, radius 1 (scaled per frame), front = +x: sclera, iris ring, pupil, catch light */
export const eyeGeo = (iris: string) => {
  const g = paint(new THREE.SphereGeometry(1, 20, 14), (v) => {
    const a = Math.acos(Math.max(-1, Math.min(1, v.x)));
    return a < 0.34 ? col("#0d0a08") : a < 0.78 ? col(iris).lerp(col(iris).multiplyScalar(0.5), (a - 0.34) / 0.44) : a < 0.84 ? col("#2a1a10") : col("#e9e0cc");
  });
  const glint = new THREE.SphereGeometry(0.16, 8, 6); glint.translate(0.93, 0.3, 0.2);
  return merge([g, paint(glint, col("#ffffff"))]);
};

/** how far the ankle sits above the sole */
export const footH = (L: LegSpec) => (L.foot === "tip" ? L.w * 0.6 : L.foot === "toes" || L.foot === "web" || L.foot === "claw" ? L.w * 2 : L.foot === "shoe" ? L.w * 2.2 : L.foot === "long" ? L.w * 1.3 : L.w * 1.4);

export const footGeo = (S: Spec, L: LegSpec): G => {
  const w = L.w, h = footH(L), dark = col("#2a2420"), skin = col(S.arch === "bird" ? S.skin : S.coat.tip);
  const tone = (c: THREE.Color) => (p: THREE.Vector3) => c.clone().multiplyScalar(0.88 + 0.16 * vnoise(p.x / w * 3, p.y / w * 3, p.z / w * 3));
  switch (L.foot) {
    case "hoof": { const g = new THREE.CylinderGeometry(w * 1.05, w * 1.3, h, 12); return paint(at(g, w * 0.15, -h / 2, 0), tone(col("#2e2620"))); }
    case "pad": { const g = new THREE.CylinderGeometry(w * 1.1, w * 1.2, h, 16); return paint(at(g, 0, -h / 2, 0), tone(col(S.coat.base).multiplyScalar(0.85))); }
    case "paw": case "long": {
      const len = L.foot === "long" ? w * 5 : w * 2.4, out = [paint(at(ell(len, h * 1.6, w * 2), len * 0.3, -h * 0.55, 0), tone(skin))];
      for (const z of [-0.6, -0.2, 0.2, 0.6]) out.push(paint(at(ell(w * 0.8, h * 0.9, w * 0.6), len * 0.3 + len * 0.42, -h * 0.75, z * w * 1.3), tone(skin.clone().multiplyScalar(0.9))));
      return merge(out);
    }
    case "shoe": { const len = S.size * 0.15, g = blob(len, h * 1.4, w * 2.6, 1, { segs: [16, 10] }); return paint(at(g, len * 0.3, -h * 0.55, 0), tone(col(S.coat.shoes ?? "#2e241c"))); }
    case "web": {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(w * 4, -w * 2.2); sh.quadraticCurveTo(w * 4.6, 0, w * 4, w * 2.2); sh.lineTo(0, 0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: w * 0.35, bevelEnabled: false }); g.rotateX(Math.PI / 2); return paint(at(g, 0, -h + w * 0.35, 0), tone(skin));
    }
    case "tip": return paint(new THREE.SphereGeometry(w * 0.9, 8, 6), tone(dark));
    default: { // toes (birds) and claw (big three-toed feet with claws)
      const k = L.foot === "claw" ? 1.6 : 1, parts: G[] = [];
      for (const [ang, len] of [[-0.48, 3.4], [0, 4.4], [0.48, 3.4], [Math.PI, 1.6]] as const) {
        const tl = len * w * k, t = new THREE.CapsuleGeometry(w * 0.48 * k, tl, 4, 8); t.rotateZ(-Math.PI / 2); t.translate(tl / 2, -h * 0.82, 0); t.rotateY(-ang);
        parts.push(paint(t, (v) => skin.clone().multiplyScalar(Math.sin(Math.hypot(v.x, v.z) / w * 4.5) > 0.6 ? 0.78 : 1)));
        const c = new THREE.ConeGeometry(w * 0.32 * k, w * 1.1 * k, 6); c.rotateZ(-Math.PI / 2 - 0.25); c.translate(tl + w * k, -h * 0.9, 0); c.rotateY(-ang);
        parts.push(paint(c, dark));
      }
      parts.push(paint(at(new THREE.SphereGeometry(w * 0.9, 10, 8), 0, -h * 0.75, 0), skin.clone().multiplyScalar(0.9)));
      return merge(parts);
    }
  }
};

/** one wing half: inner (the arm) or outer (the hand, with the primaries); x out along the span, z back */
export const wingGeo = (S: Spec, outer: boolean): G => {
  const W = S.wings!, half = W.span / 2, len = half * (outer ? 0.56 : 0.44), ch = W.chord, base = col(S.coat.base), tip = col(S.coat.tip);
  if (W.kind === "flipper") { const g = ell(len * 2, ch * 0.12, ch); return paint(at(g, len, 0, ch * 0.3), (p, n) => coatColor(S, p, n)); }
  const parts: G[] = [], n = outer ? 7 : 6;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), x0 = len * t * (outer ? 0.85 : 1), fl = ch * (outer ? 1.05 - 0.35 * t : 0.95) * (outer && i === n - 1 ? 0.8 : 1);
    const ang = outer ? -0.15 - 0.55 * t : -0.1 * t, fw = Math.max(len / n, ch * 0.18) * 0.95;
    const g = new THREE.PlaneGeometry(fw, fl, 1, 3); g.rotateX(-Math.PI / 2); g.translate(0, 0, fl / 2); g.rotateY(ang);
    const p = g.attributes.position; for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) - 0.08 * (p.getZ(j) / fl) ** 2 * fl + i * 0.0008 * S.size);
    parts.push(paint(at(g, x0, 0, 0), (q) => base.clone().lerp(tip, Math.min(1, (q.z / fl) * 1.2)).multiplyScalar(0.9 + 0.12 * vnoise(q.x * 60 / S.size, 0, q.z * 60 / S.size))));
  }
  const cov = ell(len * 2.05, ch * 0.1, ch * 0.75); parts.push(paint(at(cov, len, ch * 0.03, ch * 0.32), (q, nn) => coatColor(S, q, nn)));
  return merge(parts);
};

/** fins: tail (vertical, forked) or flukes (horizontal), dorsal and pectoral; x forward from the root */
export const finGeo = (S: Spec, kind: "tail" | "dorsal" | "pectoral"): G => {
  const F = S.fins!, L = S.size, sh = new THREE.Shape(), c = col(S.coat.tip);
  if (kind === "tail") { const h = F.tail; sh.moveTo(0, 0); sh.lineTo(-h * 0.9, h * 0.75); sh.quadraticCurveTo(-h * 0.55, 0, -h * 0.9, -h * 0.75); sh.lineTo(0, 0); }
  else if (kind === "dorsal") { const h = F.dorsal; sh.moveTo(h * 0.5, 0); sh.quadraticCurveTo(h * 0.1, h * 0.6, -h * 0.35, h * 0.85); sh.lineTo(-h * 0.5, 0); sh.lineTo(h * 0.5, 0); }
  else { const h = F.pectoral; sh.moveTo(0, 0); sh.quadraticCurveTo(-h * 0.3, h * 0.35, -h, h * 0.2); sh.quadraticCurveTo(-h * 0.5, -h * 0.05, 0, 0); }
  const g = new THREE.ShapeGeometry(sh, 10);
  if (kind === "tail" && F.flukes) g.rotateX(-Math.PI / 2);
  if (kind === "pectoral") g.rotateX(-Math.PI / 2 + 0.4);
  return paint(g, (p) => c.clone().multiplyScalar(0.85 + 0.2 * vnoise(p.x * 40 / L, p.y * 40 / L, p.z * 40 / L)));
};

/** a hand (people), a small paw (arms of others) or a crab's claw, at the wrist */
export const handGeo = (S: Spec): G => {
  const A = S.arms!, w = A.w;
  if (A.claw) {
    const c = col(S.coat.base), body = paint(at(ell(w * 5, w * 2.6, w * 2.2), w * 2.2, 0, 0), (p, n) => coatColor(S, p, n));
    const jaw = (y: number) => { const g = new THREE.ConeGeometry(w * 0.7, w * 3.4, 8); g.rotateZ(-Math.PI / 2); return paint(at(g, w * 5.8, y, 0), c.clone().multiplyScalar(0.85)); };
    return merge([body, jaw(w * 0.7), jaw(-w * 0.7)]);
  }
  return paint(at(ell(w * 2.6, w * 2.2, w * 1.4), w * 0.9, 0, 0), col(S.upright ? S.coat.skin ?? "#d9a98a" : S.coat.tip));
};

/** an insect's or spider's abdomen, hanging back from its joint (origin) along -x */
export const abdomenGeo = (S: Spec): G => {
  const A = S.abdomen!, g = blob(A.len, A.h, A.w, 4, { segs: [24, 16] }); g.translate(-A.len / 2, A.h * 0.1, 0);
  const lady = S.coat.mark === "spots";
  return paint(g, (p, n) => (lady ? coatColor(S, p.clone().multiplyScalar(0.4), n) : coatColor(S, p, n)).multiplyScalar(0.8 + 0.3 * Math.max(0, n.y)));
};

/** static tail kinds (no chain): a bird's fan, a rabbit's puff, a pig's curl; origin at the rump, pointing -x */
export const tailBitGeo = (S: Spec): G => {
  const T = S.tail!, c = col(S.coat.tip), base = col(S.coat.base);
  if (T.kind === "puff") return paint(new THREE.SphereGeometry(T.w, 12, 8), col(S.coat.belly));
  if (T.kind === "curl") { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 20; i++) { const a = i * 0.6; pts.push(new THREE.Vector3(-T.len * (i / 20) * 0.6, Math.sin(a) * T.len * 0.15, Math.cos(a) * T.len * 0.15)); }
    return paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, T.w, 6), base); }
  const parts: G[] = [], n = 7;
  for (let i = 0; i < n; i++) {
    const a = ((i - (n - 1) / 2) / n) * 1.3, g = new THREE.PlaneGeometry(T.w * 0.45, T.len, 1, 2); g.translate(0, T.len / 2, 0); g.rotateZ(Math.PI / 2); g.rotateY(a); g.rotateZ(-T.lift * 0.3);
    parts.push(paint(g, (p) => base.clone().lerp(c, Math.min(1, -p.x / T.len))));
  }
  return merge(parts);
};
