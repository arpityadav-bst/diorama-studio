// The world's memory, a pure function of the frame: named nodes (vehicles, buildings, models, prop glTF nodes),
// the surfaces things stand on (terrain, canal walls, roofs) and the water bodies with their keyed levels.
// groundAt / waterAt answer "how high is the ground or the water here at frame f"; plan.anim moves any named node
// (keys with easing, a path, follow another node, float on the water, snap to the ground). The camera
// (cam.frame.on), the lens focus and the scene probe (plan.subjects) read nodeBox() for any frame.
import * as THREE from "three";
import { PLAN } from "../core/plan";
import { evalRows, evalKeyed, Ease, Keyed, XZ } from "./keys";

export type AnimSpec = {
  keys?: number[][]; axes?: string; ease?: Ease; path?: XZ[]; face?: boolean; float?: number; snap?: number;
  follow?: string; offset?: [number, number, number]; vis?: [number, number][];
};
type Surface = { c: XZ; h: XZ; yaw: number; top: number };
type Water = { id: string; inside: (x: number, z: number) => boolean; level: Keyed };
/** dyn: the node's world matrix at frame f from somewhere else (a decal on a moving prop, a harness on the animal) */
type WNode = { obj: THREE.Object3D; p0: THREE.Vector3; q0: THREE.Quaternion; s0: THREE.Vector3; box: THREE.Box3; dyn?: (f: number) => THREE.Matrix4 | null;
  /** turns and scales happen about this point (node space; a part standing on its base tips about its base, LESSONS 61) */
  pivot?: THREE.Vector3;
  /** the rest spot the plan's position keys were written against (before world/seat.ts seated the node) */
  a0?: THREE.Vector3 };

export let terrainH: (x: number, z: number) => number = () => 0;
export const setTerrain = (f: (x: number, z: number) => number) => { terrainH = f; };
const SURF: Surface[] = [], WATER: Water[] = [];
export const NODES = new Map<string, WNode>();
/** motion made by helpers (a car's `drive`), used when plan.anim has no entry for the node */
export const AUTO: Record<string, AnimSpec> = {};
/** solid boxes a camera glide must not pass through (building blocks, room walls: DRYRUN-4 row 9) */
export const SOLIDS: THREE.Box3[] = [];
export const addSolid = (b: THREE.Box3) => SOLIDS.push(b);
export const resetWorld = () => { SOLIDS.length = 0; SURF.length = 0; WATER.length = 0; NODES.clear(); terrainH = () => 0; for (const k of Object.keys(AUTO)) delete AUTO[k]; };
const animOf = (id: string) => (PLAN?.anim?.[id] as AnimSpec | undefined) ?? AUTO[id];

export const addSurface = (c: XZ, h: XZ, yaw: number, top: number) => SURF.push({ c, h, yaw, top });
export const addWater = (id: string, inside: Water["inside"], level: Keyed) => WATER.push({ id, inside, level });
/** the highest solid surface under (x, z): terrain, canal walls, registered tops */
export const groundAt = (x: number, z: number) => {
  let y = terrainH(x, z);
  for (const s of SURF) {
    const dx = x - s.c[0], dz = z - s.c[1], c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    const u = dx * c - dz * n, v = dx * n + dz * c;
    if (Math.abs(u) <= s.h[0] && Math.abs(v) <= s.h[1]) y = Math.max(y, s.top);
  }
  return y;
};
/** the water level at (x, z) at frame f, or null where there is no water */
export const waterAt = (x: number, z: number, f: number): number | null => {
  let y: number | null = null;
  for (const w of WATER) if (w.inside(x, z)) { const l = evalKeyed(w.level, f); y = y === null ? l : Math.max(y, l); }
  return y;
};
export const levelOf = (id: string, f: number) => { const w = WATER.find((x) => x.id === id); return w ? evalKeyed(w.level, f) : null; };

/** a node placed at rest (its world matrix now) becomes animatable and frameable by name */
export const register = (id: string, obj: THREE.Object3D) => {
  obj.updateMatrixWorld(true);
  const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
  obj.matrixWorld.decompose(p0, q0, s0);
  const inv = obj.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!, M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(M));
  });
  NODES.set(id, { obj, p0, q0, s0, box });
};
/** a node that rides another: its world matrix is the parent's at frame f times its rest offset from the parent */
export const registerChild = (id: string, obj: THREE.Object3D, parent: string) => {
  register(id, obj);
  const P = NODES.get(parent), n = NODES.get(id)!;
  if (!P) return;
  P.obj.updateMatrixWorld(true);
  const local = P.obj.matrixWorld.clone().invert().multiply(obj.matrixWorld);
  n.dyn = (f) => nodeMatrix(parent, f).multiply(local);
};
export const registerDyn = (id: string, obj: THREE.Object3D, dyn: (f: number) => THREE.Matrix4 | null) => { register(id, obj); NODES.get(id)!.dyn = dyn; };
export const setPivot = (id: string, p: THREE.Vector3) => { const n = NODES.get(id); if (n) n.pivot = p.clone(); };
/** the node was moved at rest (seated): its rest pose follows, its box (node space) and the keys' reference stay */
export const reseat = (id: string) => {
  const n = NODES.get(id); if (!n) return;
  if (!n.a0) n.a0 = n.p0.clone();
  n.obj.updateMatrixWorld(true); n.obj.matrixWorld.decompose(n.p0, n.q0, n.s0);
};
/** the node now rides `parent` (it rests in or on it): its world matrix is the parent's at frame f times its rest offset */
export const adopt = (id: string, parent: string) => {
  const n = NODES.get(id), P = NODES.get(parent);
  if (!n || !P || n.dyn || id === parent) return;
  reseat(id);
  P.obj.updateMatrixWorld(true);
  const local = P.obj.matrixWorld.clone().invert().multiply(n.obj.matrixWorld);
  n.dyn = (f) => nodeMatrix(parent, f).multiply(local);
};
/** a node's own turn, scale and keyed shift (relative to its rest, in its own space), about its pivot */
const own = (n: WNode, s: Pose, shift: THREE.Vector3, yaw: number): THREE.Matrix4 => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch, yaw, s.roll, "YXZ")), k = new THREE.Vector3(s.scale, s.scale, s.scale);
  const pv = n.pivot ?? new THREE.Vector3();
  return new THREE.Matrix4().makeTranslation(shift.x + pv.x, shift.y + pv.y, shift.z + pv.z)
    .multiply(new THREE.Matrix4().compose(new THREE.Vector3(), q, k)).multiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z));
};

const UP = new THREE.Vector3(0, 1, 0);
const along = (path: XZ[], u: number) => {
  const L: number[] = [0];
  for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const d = Math.max(0, Math.min(1, u)) * L[L.length - 1];
  let i = 1; while (i < path.length - 1 && L[i] < d) i++;
  const k = (d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]), A = path[i - 1], B = path[i];
  return { x: A[0] + (B[0] - A[0]) * k, z: A[1] + (B[1] - A[1]) * k, yaw: Math.atan2(-(B[1] - A[1]), B[0] - A[0]) };
};
/** position and yaw of a node at frame f (yaw: model forward is +x) */
type Pose = { p: THREE.Vector3; yaw: number | null; vis: boolean; pitch: number; roll: number; scale: number; glow: number | null };
export const poseAt = (id: string, f: number, depth = 0): Pose => {
  const n = NODES.get(id), a = animOf(id);
  const p = n ? n.p0.clone() : new THREE.Vector3();
  let yaw: number | null = null, vis = true, pitch = 0, roll = 0, scale = 1, glow: number | null = null;
  if (!a) return { p, yaw, vis, pitch, roll, scale, glow };
  if (a.vis) vis = a.vis.some(([s, e]) => f >= s && f < e);
  if (a.follow && depth < 4) {
    const q = poseAt(a.follow, f, depth + 1); p.copy(q.p); yaw = q.yaw;
    const o = a.offset ?? [0, 0, 0], ry = yaw ?? 0;
    p.x += o[0] * Math.cos(ry) + o[2] * Math.sin(ry); p.y += o[1]; p.z += -o[0] * Math.sin(ry) + o[2] * Math.cos(ry);
  }
  if (a.keys?.length) {
    const ax = a.axes ?? (a.path ? "u" : "xyz"), v = evalRows(a.keys, f, a.ease ?? "inout");
    const off = n?.a0 ? n.p0.clone().sub(n.a0) : new THREE.Vector3(); // a seated node keeps its keyed moves, shifted with it
    [...ax].forEach((c, i) => {
      if (c === "x") p.x = v[i] + off.x; else if (c === "y") p.y = v[i] + off.y; else if (c === "z") p.z = v[i] + off.z;
      else if (c === "r") yaw = (v[i] * Math.PI) / 180;
      else if (c === "p") pitch = (v[i] * Math.PI) / 180; else if (c === "k") roll = (v[i] * Math.PI) / 180;
      else if (c === "s") scale = v[i]; else if (c === "g") glow = v[i];
      else if (c === "u" && a.path) { const q = along(a.path, v[i]); p.x = q.x; p.z = q.z; if (a.face !== false) yaw = q.yaw; }
    });
    if (a.face && !a.path && ax.includes("x")) {
      // face along the move; while stopped, keep facing along the last move
      const xi = ax.indexOf("x"), zi = ax.indexOf("z");
      for (let k = Math.min(a.keys.length - 1, Math.max(1, a.keys.findIndex((r) => r[0] > f))); k >= 1; k--) {
        const A = a.keys[k - 1], B = a.keys[k], dx = B[xi + 1] - A[xi + 1], dz = zi >= 0 ? B[zi + 1] - A[zi + 1] : 0;
        if (Math.hypot(dx, dz) > 1e-4) { yaw = Math.atan2(-dz, dx); break; }
      }
    }
  }
  if (a.float !== undefined) { const w = waterAt(p.x, p.z, f); p.y = (w ?? groundAt(p.x, p.z)) + a.float; }
  else if (a.snap !== undefined) p.y = groundAt(p.x, p.z) + a.snap;
  return { p, yaw, vis, pitch, roll, scale, glow };
};
/** world matrix of a node at frame f */
export const nodeMatrix = (id: string, f: number, out = new THREE.Matrix4()): THREE.Matrix4 => {
  const n = NODES.get(id)!, dm = n.dyn?.(f);
  if (dm) {
    // a node riding another (a lid, a screen, a decal, a plant in its pot): its own anim turns, scales and shifts it
    // about its rest spot, in its own space (a keyed world shift at rest becomes a shift along the node's own axes)
    if (!animOf(id)) return out.copy(dm);
    const s = poseAt(id, f), d = s.p.clone().sub(n.p0).applyQuaternion(n.q0.clone().invert()).divide(n.s0);
    return out.copy(dm).multiply(own(n, s, d, s.yaw ?? 0));
  }
  const s = poseAt(id, f);
  let q = s.yaw === null ? n.q0.clone() : new THREE.Quaternion().setFromAxisAngle(UP, s.yaw).multiply(n.q0);
  if (!n.pivot) {
    if (s.pitch || s.roll) q = q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch, 0, s.roll))); // about the node's own axes
    return out.compose(s.p, q, n.s0.clone().multiplyScalar(s.scale));
  }
  // with a pivot: the rest turn, then the keyed pitch and roll and scale about the pivot (a fern tips about its base)
  return out.compose(s.p, q, n.s0).multiply(own(n, { ...s, yaw: 0 }, new THREE.Vector3(), 0));
};
const visibleUp = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
/** world box of a node at frame f (null when unknown or hidden) */
export const nodeBox = (id: string, f: number): THREE.Box3 | null => {
  const n = NODES.get(id);
  if (!n || n.box.isEmpty() || !poseAt(id, f).vis) return null;
  if (n.dyn && !n.obj.visible && !animOf(id) && !visibleUp(n.obj)) return null;
  return n.box.clone().applyMatrix4(nodeMatrix(id, f));
};
/** pose every animated node for frame f */
export const updateNodes = (f: number) => {
  const ids = [...Object.keys(PLAN?.anim ?? {}), ...Object.keys(AUTO)];
  for (const id of [...ids.filter((i) => !NODES.get(i)?.dyn), ...ids.filter((i) => NODES.get(i)?.dyn)]) { // parents first
    const n = NODES.get(id);
    if (!n) continue;
    const o = n.obj;
    o.matrixAutoUpdate = false;
    const M = nodeMatrix(id, f);
    if (o.parent) M.premultiply(o.parent.matrixWorld.clone().invert());
    const ps = poseAt(id, f);
    o.matrix.copy(M); o.visible = ps.vis;
    if (ps.glow !== null) o.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.emissive && /screen|glow|lamp|decal/i.test(x.name)) m.emissiveIntensity = ps.glow!; });
    o.updateMatrixWorld(true);
  }
};
