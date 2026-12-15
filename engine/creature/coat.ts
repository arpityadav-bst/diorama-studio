// Creature surfaces, built in code (metres, +x forward, y up, +z left) and vertex-coloured, so one material per part
// serves a whole flock (instanced, with a per-member tint): the coat's base on top and belly below, markings (spots,
// stripes, patches, bands), a little sculpted wear (value noise, darker in the creases and underneath), and coats of
// ribbons (feathers, shaggy plumage, fur) ported from the Emu War emu as general code. Bones and chains are unit
// shapes scaled per frame by the rig.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Spec } from "./spec";

export type C = THREE.Color;
export const col = (h: string) => new THREE.Color(h);
export const rng = (seed: number) => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
const hash3 = (x: number, y: number, z: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
/** 3D value noise 0..1 */
export const vnoise = (x: number, y: number, z: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t, h = (a: number, b: number, c: number) => hash3(ix + a, iy + b, iz + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
};
/** non-indexed copy with a flat vertex colour (or a per-vertex function of position and normal) */
export const paint = (g: THREE.BufferGeometry, c: C | ((p: THREE.Vector3, n: THREE.Vector3) => C)) => {
  const s = g.index ? g.toNonIndexed() : g; if (s.attributes.uv) s.deleteAttribute("uv");
  if (!s.attributes.normal) s.computeVertexNormals();
  const p = s.attributes.position, n = s.attributes.normal, a = new Float32Array(p.count * 3), v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const k = typeof c === "function" ? c(v.fromBufferAttribute(p, i), nn.fromBufferAttribute(n, i)) : c; a.set([k.r, k.g, k.b], i * 3); }
  s.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return s;
};
export const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;

/** the coat colour at a body point (p in metres, n its normal, k the body size for the pattern scale) */
export const coatColor = (S: Spec, p: THREE.Vector3, n: THREE.Vector3, k = S.size) => {
  const C = S.coat, base = col(C.base), belly = col(C.belly), q = p.clone().divideScalar(Math.max(k, 1e-4));
  const under = THREE.MathUtils.smoothstep(-n.y, -0.15, 0.6);
  const c = base.clone().lerp(belly, under);
  const nz = vnoise(q.x * 9, q.y * 9, q.z * 9);
  let m = 0;
  if (C.mark === "spots") m = vnoise(q.x * 22 + 3, q.y * 22, q.z * 22) > 0.72 && under < 0.5 ? 1 : 0;
  else if (C.mark === "stripes") m = Math.sin(q.x * 38 + nz * 5) > 0.55 && under < 0.6 ? 1 : 0;
  else if (C.mark === "patch") m = vnoise(q.x * 5 + 7, q.y * 5, q.z * 5) * 0.8 + nz * 0.2 > 0.55 ? 1 : 0;
  else if (C.mark === "bands") m = Math.sin(q.x * 60) > 0.4 ? 1 : 0;
  if (m) c.lerp(col(C.markColor), 0.92);
  return c.multiplyScalar(0.9 + 0.16 * nz - 0.12 * under);
};

/** feather / hair ribbons: roots on a surface, each a 3-segment drooping tapered strip shaded by its root normal */
export type Strand = { root: THREE.Vector3; n: THREE.Vector3; dir: THREE.Vector3; len: number; w: number; base: C; tip: C; droop: number };
export const ribbons = (list: Strand[]) => {
  const pos: number[] = [], nor: number[] = [], cc: number[] = [], down = new THREE.Vector3(0, -1, 0);
  for (const s of list) {
    const side = new THREE.Vector3().crossVectors(s.dir, s.n).normalize(), pts: THREE.Vector3[] = [], ws: number[] = [];
    for (let k = 0; k <= 3; k++) { const t = k / 3; pts.push(s.root.clone().addScaledVector(s.n, 0.004 * s.len / 0.15).addScaledVector(s.dir, s.len * t).addScaledVector(down, s.droop * s.len * t * t)); ws.push(s.w * (1 - t) ** 0.7 + s.w * 0.1); }
    for (let k = 0; k < 3; k++) {
      const a = pts[k], b = pts[k + 1], wa = ws[k], wb = ws[k + 1];
      const q = [a.clone().addScaledVector(side, -wa), a.clone().addScaledVector(side, wa), b.clone().addScaledVector(side, -wb), b.clone().addScaledVector(side, wb)];
      const ca = s.base.clone().lerp(s.tip, k / 3), cb = s.base.clone().lerp(s.tip, (k + 1) / 3);
      for (const [v, c] of [[q[0], ca], [q[2], cb], [q[1], ca], [q[1], ca], [q[2], cb], [q[3], cb]] as [THREE.Vector3, C][]) { pos.push(v.x, v.y, v.z); nor.push(s.n.x, s.n.y, s.n.z); cc.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(cc, 3));
  return g;
};

/** a lumpy ellipsoid (full sizes L, H, W), rear lowered for birds, wool bumps for a woolly coat */
export const blob = (L: number, H: number, W: number, seed: number, opts: { droop?: number; wool?: number; taper?: number; segs?: [number, number] } = {}) => {
  const [a, b] = opts.segs ?? [36, 24], g = new THREE.SphereGeometry(1, a, b), p = g.attributes.position, E = new THREE.Vector3(L / 2, H / 2, W / 2), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let k = 1 + 0.04 * Math.sin(v.x * 9 + v.y * 5 + seed) * Math.cos(v.z * 7 + v.y * 3);
    if (opts.wool) k += opts.wool * (vnoise(v.x * 7 + seed, v.y * 7, v.z * 7) - 0.5);
    const t = opts.taper ?? 0; v.y *= 1 - t * Math.max(0, -v.x); v.z *= 1 - t * Math.max(0, -v.x) * 0.6;
    v.multiplyScalar(k).multiply(E);
    if (opts.droop && v.x < 0) v.y -= opts.droop * H * (v.x / E.x) ** 2;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

/** the body (thorax) of a legged creature, painted, with its coat of ribbons */
export const bodyGeo = (S: Spec) => {
  const B = S.body, kind = S.coat.kind, bird = S.arch === "bird", R = rng(S.name.length * 37 + 11);
  const upright = S.upright;
  const g = upright ? blob(B.w, B.h, B.len, 3, { taper: 0 }) : blob(B.len, B.h, B.w, 3, { droop: bird ? 0.22 : 0.05, wool: kind === "wool" ? 0.35 : 0, taper: B.taper });
  if (upright) g.rotateY(Math.PI / 2);
  const parts: THREE.BufferGeometry[] = [paint(g, (p, n) => upright ? clothColor(S, p) : coatColor(S, p, n))];
  if (kind === "shaggy" || kind === "fur" || (kind === "feather" && S.size > 0.6)) {
    const E = new THREE.Vector3(B.len / 2, B.h / 2, B.w / 2), n0 = kind === "shaggy" ? 1300 : kind === "fur" ? 500 : 700;
    const strands: Strand[] = [], tip = col(S.coat.tip);
    for (let i = 0; i < n0; i++) {
      const u = R() * Math.PI * 2, w = Math.acos(1 - 2 * R()), d = new THREE.Vector3(Math.sin(w) * Math.cos(u), Math.cos(w), Math.sin(w) * Math.sin(u));
      if (d.y < (kind === "fur" ? -0.2 : -0.55)) continue;
      const root = d.clone().multiply(E); if (bird && root.x < 0) root.y -= 0.22 * B.h * (root.x / E.x) ** 2;
      const n = new THREE.Vector3(d.x / E.x, d.y / E.y, d.z / E.z).normalize(), rear = Math.max(0, -root.x / E.x);
      const dir = new THREE.Vector3(-0.85 - 0.3 * rear, -0.45, 0).addScaledVector(n, 0.5).add(new THREE.Vector3((R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3)).normalize();
      const L0 = Math.max(S.coat.len, 0.012 * S.size), len = (kind === "fur" ? L0 * (0.6 + 0.5 * R()) : L0 * (1.1 + 1.6 * R() ** 2)) * (1 + 0.5 * rear);
      const base = coatColor(S, root, n);
      strands.push({ root, n, dir, len, w: (kind === "fur" ? 0.35 : 0.3) * len * (0.8 + 0.4 * R()), base: base.clone().multiplyScalar(0.85), tip: base.clone().lerp(tip, 0.55).multiplyScalar(0.85 + 0.3 * R()), droop: kind === "fur" ? 0.15 : 0.25 + 0.35 * R() });
    }
    parts.push(ribbons(strands));
  }
  return merge(parts);
};
/** a person's clothes: shirt above the belt, trousers below */
export const clothColor = (S: Spec, p: THREE.Vector3) => {
  const H = S.body.h, top = p.y > -H * 0.28, belt = Math.abs(p.y + H * 0.28) < H * 0.035;
  const c = belt ? col("#3a2c20") : col(top ? S.coat.base : S.coat.belly);
  return c.multiplyScalar(0.9 + 0.15 * vnoise(p.x * 40, p.y * 40, p.z * 40));
};

/** a unit bone along +y (0..1), radius 1 (scaled per frame to its width and length); darker toward the far end */
export const boneGeo = (c0: string, c1: string, taper = 0.8) => {
  const g = new THREE.CylinderGeometry(taper, 1, 1, 12, 6, false); g.translate(0, 0.5, 0);
  return paint(g, (p) => col(c0).lerp(col(c1), p.y).multiplyScalar(0.92 + 0.12 * vnoise(p.x * 3, p.y * 9, p.z * 3)));
};
/** a joint knot: a sphere of radius 1 (scaled uniformly) */
export const knotGeo = (c: string) => paint(new THREE.SphereGeometry(1, 12, 8), (p) => col(c).multiplyScalar(0.94 + 0.1 * vnoise(p.x * 4, p.y * 4, p.z * 4)));
/** a chain segment (neck, tail, spine): an open cylinder of radius 1 along +y, scaled per frame */
export const segGeo = (S: Spec, belly = true, taper = 1) => {
  const g = new THREE.CylinderGeometry(taper, 1, 1, 16, 2, false); g.translate(0, 0.5, 0);
  return paint(g, (p, n) => { const c = col(S.coat.base).lerp(col(S.coat.belly), belly ? THREE.MathUtils.smoothstep(n.x, 0.2, 0.9) : 0); return c.multiplyScalar(0.92 + 0.12 * vnoise(p.x * 3, p.y * 6, p.z * 3)); });
};
