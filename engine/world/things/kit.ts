// Shared parts kit for the procedural thing families (world/things/*): every part is baked into the thing's own
// space (y = 0 is the ground the thing stands on, +x is forward), so the weathering shader (looks/sculpted/wear.ts)
// puts dust and mud low down and chips on the narrow faces, the same in the diorama and the sculpted look.
import * as THREE from "three";
import { W, addEdge } from "../../looks/sculpted/wear";
import { surface } from "../mats";
import { roundedBox } from "../mats";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type V3 = [number, number, number];
export type ThingSpec = {
  id: string; kind: string; at: V3; yaw?: number; scale?: number; colors?: Record<string, string>; ground?: boolean; seat?: boolean;
  /** a line thing (fence, hedge, wall): its points [x, z] in world metres, at replaced by the first point */
  path?: [number, number][];
  /** extras some kinds read: mount ("gun"), size, n (count), text, open, lit, bounce (a rough ride, 0..1), spin (rpm) */
  [k: string]: unknown;
};
/** what a family builder returns: the group, and optionally a per-frame update (a windmill wheel, a propeller) */
export type Built = { obj: THREE.Group; update?: (f: number, fps: number) => void; parts?: THREE.Object3D[] };
export type Builder = (S: ThingSpec) => Built;

const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler();
/** bake a transform into a geometry: centre p, Euler r (radians, XYZ) */
export const place = (g: THREE.BufferGeometry, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]) =>
  g.applyMatrix4(tm.compose(new THREE.Vector3(...p), tq.setFromEuler(te.set(r[0], r[1], r[2])), new THREE.Vector3(...s)));

/** a mesh from a baked geometry, shadowed, with the narrow-face `edge` attribute the weathering shader reads */
export const mesh = (parent: THREE.Object3D, name: string, g: THREE.BufferGeometry, mat: THREE.Material) => {
  const m = new THREE.Mesh(addEdge(g), mat);
  m.name = name; m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};
/** a bevelled box centred at p */
export const box = (parent: THREE.Object3D, name: string, size: V3, p: V3, mat: THREE.Material, bevel = 0.01, r: V3 = [0, 0, 0]) => {
  const b = Math.min(bevel, size[0] / 2 - 1e-3, size[1] / 2 - 1e-3, size[2] / 2 - 1e-3);
  const g = b > 0.001 ? roundedBox(size[0], size[1], size[2], b) : new THREE.BoxGeometry(...size);
  return mesh(parent, name, place(g, p, r), mat);
};
/** a cylinder between two points a and b (radius r0 at a, r1 at b) */
export const rod = (parent: THREE.Object3D, name: string, a: V3, b: V3, r0: number, mat: THREE.Material, r1 = r0, seg = 10) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg);
  g.applyMatrix4(tm.compose(A.clone().add(B).multiplyScalar(0.5), tq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  return mesh(parent, name, g, mat);
};
/** a sphere (or ellipsoid with s) at p */
export const ball = (parent: THREE.Object3D, name: string, r: number, p: V3, mat: THREE.Material, s: V3 = [1, 1, 1], seg = 16) =>
  mesh(parent, name, place(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7)), p, [0, 0, 0], s), mat);
/** a lathe (profile [radius, y] from the bottom up) at p */
// the base is always closed (a profile starting off the axis gets a floor at its first height): an open-bottomed plate
// or cup is no solid, so rays and the overlap test pass through it and what stands on it sinks to the table
export const lathe = (parent: THREE.Object3D, name: string, prof: [number, number][], p: V3, mat: THREE.Material, seg = 24) =>
  mesh(parent, name, place(new THREE.LatheGeometry((prof[0][0] > 2e-3 ? [[0, prof[0][1]] as [number, number], ...prof] : prof).map(([r, y]) => new THREE.Vector2(Math.max(1e-3, r), y)), seg), p), mat);

/** a spoked wheel in its own group (axle along z, centre at the group origin): tyre, rim, hub and spokes */
export const wheel = (name: string, r: number, w: number, spokes: number, tyre: THREE.Material, hub: THREE.Material) => {
  const g = new THREE.Group(); g.name = name;
  mesh(g, `${name}_tyre`, new THREE.TorusGeometry(r - w * 0.35, w * 0.42, 10, 28), tyre);
  mesh(g, `${name}_rim`, new THREE.TorusGeometry(r - w * 0.8, w * 0.12, 6, 28), hub);
  mesh(g, `${name}_hub`, place(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w * 1.1, 12), [0, 0, 0], [Math.PI / 2, 0, 0]), hub);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, R0 = r * 0.14, R1 = r - w * 0.8;
    rod(g, `${name}_spoke`, [Math.cos(a) * R0, Math.sin(a) * R0, 0], [Math.cos(a) * R1, Math.sin(a) * R1, 0], Math.max(0.006, r * 0.035), hub, undefined, 6);
  }
  return g;
};

/** the material table every family shares (worn where it is made, scanned where it is built) */
export const MAT = {
  paint: (c: string) => W.paint(c), army: () => W.armyPaint(), armyDark: () => W.armyPaintDark(), steel: () => W.steel(), blued: () => W.blued(),
  rubber: () => W.rubber(), wood: (c = "#8a6c4c") => W.wood(c), corr: () => W.corr(), galv: () => W.galv(), stone: () => W.stone(), leather: () => W.leather(),
  roof: (c?: string) => surface("roof", c), plaster: (c?: string) => surface("plaster", c), fabric: (c?: string) => surface("fabric", c),
  brick: (c = "#9c5a44") => surface("stone", c), concrete: (c?: string) => surface("concrete", c),
  glass: () => new THREE.MeshStandardMaterial({ color: "#26303a", roughness: 0.08, metalness: 0.35 }),
  plain: (c: string, rough = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: rough }),
  glow: (c: string, k = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: new THREE.Color(c), emissiveIntensity: k, roughness: 0.5 }),
  leaf: (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, vertexColors: true }),
};
/** a colour from the spec's colors, else the default */
export const col = (S: ThingSpec, k: string, d: string) => S.colors?.[k] ?? d;
/** a deterministic 0..1 stream from a thing's id */
export const seeded = (id: string) => {
  let s = 0; for (const c of id) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  s = s || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
};
/** a lumpy blob (leaf clumps, bushes, bread, rocks): an icosphere pushed by smooth noise, vertex-coloured light to dark */
export const blob = (r: number, rough: number, seed: number, light: string, dark: string, detail = 2) => {
  const ico = new THREE.IcosahedronGeometry(r, detail); ico.deleteAttribute("uv"); ico.deleteAttribute("normal");
  const g = mergeVertices(ico), p = g.attributes.position, c = new Float32Array(p.count * 3), v = new THREE.Vector3();
  const L = new THREE.Color(light), D = new THREE.Color(dark), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 7.1 / r + seed) * Math.cos(v.y * 6.3 / r + seed * 1.7) * Math.sin(v.z * 5.7 / r + seed * 0.3);
    v.multiplyScalar(1 + rough * n); p.setXYZ(i, v.x, v.y, v.z);
    k.copy(D).lerp(L, Math.min(1, Math.max(0, 0.5 + 0.5 * v.y / r + 0.25 * n)));
    c.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
  return g;
};
