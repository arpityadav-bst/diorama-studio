// Roads, paths and rivers along a polyline (set.roads, set.rivers).
//   road:  { path, width, kind: "dirt" | "road" | "stone" } a ribbon draped on the ground (terrain and walls), with
//          worn verges; "road" gets a dashed centre line.
//   river: { path, width, level, depth } carves its bed into the terrain (banks slope over about one width) and
//          lays a water body over it (id "river<i>", stylised like every water).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PathSpec, XZ } from "./keys";
import { Carve } from "./height";
import { groundAt } from "./registry";
import { waterBody } from "./water";
import { surface } from "./mats";

const resample = (P: XZ[], step: number) => {
  const out: { p: XZ; n: XZ }[] = [];
  for (let i = 1; i < P.length; i++) {
    const A = P[i - 1], B = P[i], L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.ceil(L / step));
    const n: XZ = [-(B[1] - A[1]) / (L || 1), (B[0] - A[0]) / (L || 1)];
    for (let j = i === 1 ? 0 : 1; j <= k; j++) out.push({ p: [A[0] + ((B[0] - A[0]) * j) / k, A[1] + ((B[1] - A[1]) * j) / k], n });
  }
  // smooth the normals at the corners
  return out.map((o, i) => { const a = out[Math.max(0, i - 1)].n, b = out[Math.min(out.length - 1, i + 1)].n, x = a[0] + b[0] + o.n[0], z = a[1] + b[1] + o.n[1], l = Math.hypot(x, z) || 1; return { p: o.p, n: [x / l, z / l] as XZ }; });
};
const ribbon = (S: { p: XZ; n: XZ }[], half: number, y: (x: number, z: number) => number) => {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let d = 0;
  S.forEach((s, i) => {
    if (i) d += Math.hypot(s.p[0] - S[i - 1].p[0], s.p[1] - S[i - 1].p[1]);
    for (const side of [-1, 1]) { const x = s.p[0] + s.n[0] * half * side, z = s.p[1] + s.n[1] * half * side; pos.push(x, y(x, z), z); uv.push((side + 1) / 2, d); }
    if (i) { const a = 2 * (i - 1); idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};

export const riverCarves = (rivers: PathSpec[]): Carve[] => rivers.map((r) => ({ path: r.path, half: r.width / 2, y: (r.level ?? 0) - (r.depth ?? 0.3), edge: r.width }));

export const buildPaths = (root: THREE.Object3D, roads: PathSpec[], rivers: PathSpec[], terrain: (x: number, z: number) => number) => {
  const ups: ((f: number, fps: number) => void)[] = [];
  roads.forEach((r, i) => {
    const S = resample(r.path, 0.25), kind = r.kind ?? "dirt";
    const mat = surface(kind === "road" ? "asphalt" : kind === "stone" ? "cobble" : "dirt", undefined, { side: THREE.DoubleSide });
    const lift = (x: number, z: number) => groundAt(x, z) + 0.012;
    const m = new THREE.Mesh(ribbon(S, r.width / 2, lift), mat);
    m.name = `ground_road${i}`; m.receiveShadow = true; m.renderOrder = 1; root.add(m);
    const verge = new THREE.Mesh(ribbon(S, r.width / 2 + 0.08, (x, z) => groundAt(x, z) + 0.006), surface("dirt", "#a08c6a", { side: THREE.DoubleSide }));
    verge.name = `ground_verge${i}`; verge.receiveShadow = true; root.add(verge);
    if (kind === "road") {
      const parts: THREE.BufferGeometry[] = [];
      for (let k = 0; k + 1 < S.length; k += 4) parts.push(ribbon([S[k], S[k + 1]], 0.012, (x, z) => groundAt(x, z) + 0.016));
      const lm = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: "#e8e2cf", roughness: 0.8 }));
      lm.name = `ground_line${i}`; root.add(lm);
    }
  });
  rivers.forEach((r, i) => {
    const S = resample(r.path, 0.4), half = r.width / 2 + 0.25;
    const poly: XZ[] = [...S.map((s) => [s.p[0] + s.n[0] * half, s.p[1] + s.n[1] * half] as XZ), ...S.slice().reverse().map((s) => [s.p[0] - s.n[0] * half, s.p[1] - s.n[1] * half] as XZ)];
    const w = waterBody(`river${i}`, { poly, level: r.level ?? 0 }, terrain);
    root.add(w.mesh); ups.push(w.update);
  });
  return (f: number, fps: number) => ups.forEach((u) => u(f, fps));
};
