// A creature's head from its spec (metres, origin = skull centre, +x forward): skull, snout (beak, bill, muzzle,
// long, short, pig, trunk, jaw, fish, shark, snake, mandible), ears, horns (short, curved, antlers, tusks), crest,
// mane, beard, hood, antennae, and for people hair and a hat. Eyes are their own part (parts.ts eyeGeo) so the rig can
// place them; here only their sockets' positions are defined (eyeSpots).
import * as THREE from "three";
import type { Spec } from "./spec";
import { blob, col, coatColor, merge, paint, ribbons, rng, Strand, vnoise } from "./coat";

type G = THREE.BufferGeometry;
const ell = (L: number, H: number, W: number, seg: [number, number] = [16, 10]) => { const g = new THREE.SphereGeometry(1, seg[0], seg[1]); g.scale(L / 2, H / 2, W / 2); return g; };
const cone = (r: number, h: number, seg = 10) => new THREE.ConeGeometry(r, h, seg);
const tube = (pts: number[][], r: number, seg = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), seg, r, 6, false);
const at = (g: G, x: number, y: number, z: number) => { g.translate(x, y, z); return g; };
const both = (mk: (s: number) => G) => [mk(1), mk(-1)];

/** where the two eyes sit on the skull (x forward, y up, z left), in metres */
export const eyeSpots = (S: Spec): [number, number, number][] => {
  const s = S.head.size, front = /^(short|jaw)$/.test(S.head.snout) || S.upright ? 0.55 : 0.32;
  const side = S.arch === "swimmer" ? 0.36 : S.upright ? 0.2 : 0.3;
  return [1, -1].map((k) => [s * (0.18 + (S.arch === "swimmer" ? 0.1 : 0)), s * (S.upright ? 0.04 : 0.12), k * s * side * (1 - 0.3 * front)] as [number, number, number]);
};

export const headGeo = (S: Spec): G => {
  const H = S.head, s = H.size, R = rng(17 + S.name.length);
  const skinC = col(S.skin), hornC = col("#d8ccb4"), dark = col("#1e1a16");
  const coat = (g: G) => paint(g, (p, n) => coatColor(S, p.clone().multiplyScalar(4), n));
  const out: G[] = [];
  // skull
  if (S.upright) out.push(paint(ell(s * 0.92, s * 1.05, s * 0.88), col(S.coat.skin ?? "#d9a98a").multiplyScalar(1)));
  else if (S.arch !== "swimmer") out.push(coat(blob(s, s * 0.8, s * 0.76, 5, { segs: [20, 14] })));
  const sl = s * H.snoutLen;
  switch (H.snout) {
    case "beak": { const g = cone(s * 0.2, sl, 12); g.rotateZ(-Math.PI / 2); g.scale(1, 0.55, 1); out.push(paint(at(g, s * 0.42 + sl / 2, -s * 0.06, 0), skinC.clone().lerp(dark, 0.45))); break; }
    case "bill": { const g = ell(sl, s * 0.12, s * 0.34); out.push(paint(at(g, s * 0.4 + sl * 0.42, -s * 0.1, 0), skinC)); break; }
    case "muzzle": case "long": case "short": {
      const w = H.snout === "long" ? 0.5 : 0.56, g = blob(sl * 1.4, s * (H.snout === "long" ? 0.42 : 0.5), s * w, 9, { taper: H.snout === "long" ? -0.25 : 0, segs: [18, 12] });
      out.push(coat(at(g, s * 0.32 + sl * 0.45, -s * 0.12, 0)));
      out.push(paint(at(ell(s * 0.14, s * 0.12, s * 0.22), s * 0.32 + sl * 1.12, -s * 0.06, 0), dark)); // nose
      break;
    }
    case "pig": { const g = new THREE.CylinderGeometry(s * 0.22, s * 0.26, sl, 14); g.rotateZ(-Math.PI / 2); out.push(paint(at(g, s * 0.4 + sl / 2, -s * 0.08, 0), col(S.coat.base).multiplyScalar(0.95)));
      for (const z of [-1, 1]) out.push(paint(at(ell(s * 0.03, s * 0.08, s * 0.06), s * 0.4 + sl, -s * 0.08, z * s * 0.08), col("#6a3a34"))); break; }
    case "trunk": { const L = sl; out.push(paint(tube([[s * 0.35, -s * 0.1, 0], [s * 0.6, -s * 0.4, 0], [s * 0.66, -L * 0.6, 0], [s * 0.6, -L * 0.95, 0], [s * 0.72, -L * 1.05, 0]], s * 0.14, 24), (p) => col(S.coat.base).multiplyScalar(0.9 + 0.15 * Math.sin(p.y * 90 / s))));
      break; }
    case "jaw": { const g = blob(sl * 1.6, s * 0.55, s * 0.6, 2, { segs: [18, 12] }); out.push(coat(at(g, s * 0.3 + sl * 0.5, -s * 0.12, 0)));
      for (let i = 0; i < 8; i++) for (const z of [-1, 1]) { const t = cone(s * 0.025, s * 0.07, 5); t.rotateX(Math.PI); out.push(paint(at(t, s * 0.4 + (i / 8) * sl * 1.1, -s * 0.36, z * s * 0.24), hornC)); }
      break; }
    case "fish": case "shark": case "blunt": {
      const n = H.snout === "shark" ? 1.5 : H.snout === "blunt" ? 0.8 : 1.1, g = blob(s * n, S.body.h * 0.92, S.body.w * 0.92, 4, { taper: -0.5, segs: [22, 14] });
      out.push(paint(at(g, s * 0.1, 0, 0), (p, nn) => coatColor(S, p, nn)));
      for (const z of [-1, 1]) out.push(paint(at(ell(s * 0.03, S.body.h * 0.5, s * 0.02), -s * 0.18, 0, z * S.body.w * 0.4), col(S.coat.base).multiplyScalar(0.6))); // gill
      break;
    }
    case "snake": out.push(coat(at(blob(s * 1.5, s * 0.55, s * 0.9, 3, { taper: -0.3, segs: [18, 12] }), s * 0.3, 0, 0))); break;
    case "mandible": for (const z of [-1, 1]) { const g = tube([[s * 0.4, -s * 0.1, z * s * 0.15], [s * 0.6, -s * 0.12, z * s * 0.18], [s * 0.72, -s * 0.12, z * s * 0.05]], s * 0.04, 8); out.push(paint(g, dark)); } break;
    case "beak2": break;
  }
  if (S.arch === "swimmer" && H.snout === "beak") { const g = cone(s * 0.12, sl, 10); g.rotateZ(-Math.PI / 2); out.push(paint(at(g, s * 0.6 + sl / 2, -s * 0.05, 0), col(S.coat.base))); out.push(paint(at(ell(s * 1.2, S.body.h * 0.9, S.body.w * 0.9), 0, 0, 0), (p, nn) => coatColor(S, p, nn))); }
  // ears
  const eL = s * H.earLen, eC = col(S.coat.tip).lerp(col(S.coat.base), 0.5);
  switch (H.ears) {
    case "pointy": out.push(...both((k) => { const g = cone(s * 0.12, eL, 8); g.rotateX(k * -0.35); return paint(at(g, -s * 0.12, s * 0.32 + eL * 0.4, k * s * 0.2), eC); })); break;
    case "tall": out.push(...both((k) => { const g = ell(s * 0.2, eL, s * 0.07); g.rotateX(k * -0.2); g.rotateZ(0.2); return paint(at(g, -s * 0.1, s * 0.3 + eL * 0.45, k * s * 0.14), eC); })); break;
    case "floppy": out.push(...both((k) => { const g = ell(s * 0.26, eL * 1.3, s * 0.06); g.rotateX(k * 0.25); return paint(at(g, -s * 0.12, s * 0.05, k * s * 0.38), col(S.coat.tip)); })); break;
    case "round": out.push(...both((k) => paint(at(ell(s * 0.08, eL, eL), -s * 0.15, s * 0.32, k * s * 0.3), eC))); break;
    case "side": out.push(...both((k) => { const g = ell(s * 0.14, s * 0.07, eL); return paint(at(g, -s * 0.18, s * 0.18, k * (s * 0.36 + eL * 0.4)), eC); })); break;
    case "fan": out.push(...both((k) => { const g = ell(eL * 0.9, eL, s * 0.05, [18, 12]); return paint(at(g, -s * 0.25, s * 0.0, k * s * 0.42), col(S.coat.base).multiplyScalar(0.92)); })); break;
  }
  // horns
  switch (H.horns) {
    case "short": out.push(...both((k) => { const g = cone(s * 0.06, s * 0.3, 8); g.rotateX(k * -0.9); return paint(at(g, -s * 0.12, s * 0.38, k * s * 0.3), hornC); })); break;
    case "curved": out.push(...both((k) => paint(tube([[-s * 0.05, s * 0.3, k * s * 0.12], [-s * 0.35, s * 0.7, k * s * 0.22], [-s * 0.75, s * 0.55, k * s * 0.3], [-s * 0.8, s * 0.25, k * s * 0.34]], s * 0.06, 14), hornC.clone().multiplyScalar(0.8)))); break;
    case "antlers": for (const k of [-1, 1]) {
      const b = [[-s * 0.1, s * 0.3, k * s * 0.15], [-s * 0.25, s * 1.0, k * s * 0.5], [-s * 0.4, s * 1.8, k * s * 0.8], [-s * 0.6, s * 2.4, k * s * 0.9]];
      out.push(paint(tube(b, s * 0.035, 12), hornC.clone().multiplyScalar(0.75)));
      for (let i = 1; i < 4; i++) out.push(paint(tube([b[i], [b[i][0] + s * 0.35, b[i][1] + s * 0.5, b[i][2] * 0.9]], s * 0.025, 4), hornC.clone().multiplyScalar(0.75)));
    } break;
    case "tusks": out.push(...both((k) => paint(tube([[s * 0.4, -s * 0.3, k * s * 0.2], [s * 0.75, -s * 0.55, k * s * 0.24], [s * 1.0, -s * 0.45, k * s * 0.2]], s * 0.05, 10), hornC))); break;
  }
  if (H.crest === "comb") { for (let i = 0; i < 4; i++) out.push(paint(at(ell(s * 0.14, s * 0.26, s * 0.06), s * (0.2 - i * 0.12), s * 0.48, 0), col("#c8281e"))); out.push(paint(at(ell(s * 0.1, s * 0.25, s * 0.06), s * 0.45, -s * 0.38, 0), col("#c8281e"))); }
  if (H.beard) out.push(paint(at(cone(s * 0.1, s * 0.35, 8).rotateX(Math.PI), s * 0.55, -s * 0.5, 0), col(S.coat.tip)));
  if (H.hood) { const g = ell(s * 0.3, s * 2.4, s * 3.0); out.push(coat(at(g, -s * 0.6, -s * 0.2, 0))); }
  if ((H.antennae ?? 0) > 0) for (const k of [-1, 1]) out.push(paint(tube([[s * 0.3, s * 0.2, k * s * 0.12], [s * 0.6, s * 0.9, k * s * 0.4], [s * 1.1, s * 1.2, k * s * 0.6]].map((p) => p.map((v) => v * Math.max(0.5, (H.antennae ?? 0.45) / 0.45))), s * 0.025, 10), dark));
  if (H.mane) {
    const st: Strand[] = [], lion = S.name === "lion";
    for (let i = 0; i < (lion ? 380 : 90); i++) {
      const u = R() * Math.PI * 2, y = R(), root = lion ? new THREE.Vector3(-s * 0.2, Math.sin(u) * s * 0.42, Math.cos(u) * s * 0.42) : new THREE.Vector3(-s * 0.35 - y * s * 0.2, s * 0.35, (R() - 0.5) * s * 0.08);
      const n = lion ? new THREE.Vector3(-0.3, Math.sin(u), Math.cos(u)).normalize() : new THREE.Vector3(-0.3, 1, 0).normalize();
      st.push({ root, n, dir: lion ? n.clone().add(new THREE.Vector3(-0.8, -0.3, 0)).normalize() : new THREE.Vector3(-1, 0.2, (R() - 0.5) * 0.6).normalize(), len: s * (lion ? 0.45 : 0.3) * (0.7 + 0.6 * R()), w: s * 0.06, base: col(S.coat.tip), tip: col(S.coat.tip).lerp(col(S.coat.base), 0.3), droop: 0.5 });
    }
    out.push(ribbons(st));
  }
  if (S.upright) { // people: hair cap, a nose bump, and the hat
    const hairC = col(S.coat.hair ?? "#4a3426");
    out.push(paint(at(ell(s * 0.98, s * 0.7, s * 0.92), -s * 0.06, s * 0.2, 0), (p) => hairC.clone().multiplyScalar(0.85 + 0.25 * vnoise(p.x * 200, p.y * 200, p.z * 200))));
    out.push(paint(at(ell(s * 0.16, s * 0.18, s * 0.14), s * 0.45, -s * 0.04, 0), col(S.coat.skin ?? "#d9a98a").multiplyScalar(0.94)));
    const hc = col(S.coat.hat ?? "#5e5838");
    if (H.hat === "wide" || H.hat === "slouch") {
      const brim = new THREE.CylinderGeometry(s * 0.95, s * 0.95, s * 0.04, 24); const p = brim.attributes.position;
      if (H.hat === "slouch") for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z < -s * 0.3) p.setY(i, p.getY(i) + (-z - s * 0.3) * 0.9); }
      out.push(paint(at(brim, 0, s * 0.42, 0), hc), paint(at(new THREE.CylinderGeometry(s * 0.46, s * 0.52, s * 0.4, 18), 0, s * 0.6, 0), hc.clone().multiplyScalar(0.9)));
      out.push(paint(at(new THREE.CylinderGeometry(s * 0.53, s * 0.53, s * 0.08, 18, 1, true), 0, s * 0.47, 0), col("#2a241c")));
    } else if (H.hat === "cap") out.push(paint(at(ell(s * 1.0, s * 0.5, s * 0.95), 0, s * 0.42, 0), hc), paint(at(ell(s * 0.6, s * 0.05, s * 0.7), s * 0.45, s * 0.36, 0), hc));
  }
  return merge(out);
};
