// Point-in-mesh queries for any solid object (LESSONS 60): three axis-aligned ray grids per geometry, built once in
// the mesh's own space, so a moving object is tested by moving the point into that space, never by rebuilding. A point
// is inside when at least two of the three axis rays cross the mesh an odd number of times (robust to a seam), and its
// depth is the distance to the nearest crossing along those axes. Used by world/seat.ts (seat a part on what is under
// it, drape a plant over its pot's rim) and by the scene probe (mesh interpenetration between any two objects).
import * as THREE from "three";

type Grid = { cell: number; u0: number; v0: number; nu: number; nv: number; bins: Map<number, number[]> };
type Q = { tri: Float32Array; grids: Grid[] };
const CACHE = new WeakMap<THREE.BufferGeometry, Q>();
const UV = [[1, 2], [0, 2], [0, 1]] as const; // ray along axis a, grid over the other two
const ci = (x: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(x)));

const build = (g: THREE.BufferGeometry): Q => {
  const p = g.attributes.position, idx = g.index, n = Math.floor((idx ? idx.count : p.count) / 3), tri = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const i = idx ? idx.getX(t * 3 + k) : t * 3 + k;
    tri[t * 9 + k * 3] = p.getX(i); tri[t * 9 + k * 3 + 1] = p.getY(i); tri[t * 9 + k * 3 + 2] = p.getZ(i);
  }
  g.computeBoundingBox();
  const lo = g.boundingBox!.min.toArray(), hi = g.boundingBox!.max.toArray();
  const grids = UV.map(([u, v]) => {
    const cell = Math.max(hi[u] - lo[u], hi[v] - lo[v], 1e-6) / 32, nu = Math.max(1, Math.ceil((hi[u] - lo[u]) / cell)), nv = Math.max(1, Math.ceil((hi[v] - lo[v]) / cell));
    const bins = new Map<number, number[]>();
    for (let t = 0; t < n; t++) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let k = 0; k < 3; k++) { const a = tri[t * 9 + k * 3 + u], b = tri[t * 9 + k * 3 + v]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
      for (let i = ci((a0 - lo[u]) / cell, nu); i <= ci((a1 - lo[u]) / cell, nu); i++)
        for (let j = ci((b0 - lo[v]) / cell, nv); j <= ci((b1 - lo[v]) / cell, nv); j++) { const key = i * nv + j; let l = bins.get(key); if (!l) bins.set(key, (l = [])); l.push(t); }
    }
    return { cell, u0: lo[u], v0: lo[v], nu, nv, bins };
  });
  return { tri, grids };
};
const query = (g: THREE.BufferGeometry) => { let q = CACHE.get(g); if (!q) CACHE.set(g, (q = build(g))); return q; };

/** sorted crossings of the line through p along axis a (in the geometry's own space) */
const along = (q: Q, a: number, p: number[]): number[] => {
  const [u, v] = UV[a], G = q.grids[a], pu = p[u], pv = p[v];
  const i = Math.floor((pu - G.u0) / G.cell), j = Math.floor((pv - G.v0) / G.cell);
  if (i < 0 || j < 0 || i >= G.nu || j >= G.nv) return [];
  const out: number[] = [], T = q.tri;
  for (const t of G.bins.get(i * G.nv + j) ?? []) {
    const o = t * 9, x0 = T[o + u], y0 = T[o + v], x1 = T[o + 3 + u], y1 = T[o + 3 + v], x2 = T[o + 6 + u], y2 = T[o + 6 + v];
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(d) < 1e-14) continue;
    const w0 = ((y1 - y2) * (pu - x2) + (x2 - x1) * (pv - y2)) / d, w1 = ((y2 - y0) * (pu - x2) + (x0 - x2) * (pv - y2)) / d, w2 = 1 - w0 - w1;
    if (w0 < 0 || w1 < 0 || w2 <= 0) continue; // half-open: a ray through a shared edge counts once
    out.push(w0 * T[o + a] + w1 * T[o + 3 + a] + w2 * T[o + 6 + a]);
  }
  return out.sort((x, y) => x - y);
};

const inv = new THREE.Matrix4(), lp = new THREE.Vector3();
/** is the world point inside this mesh: depth (m, along the axes) and the world height where the solid above it ends */
export const insideMesh = (m: THREE.Mesh, p: THREE.Vector3): { depth: number; top: number; thick: number } | null => {
  if (!m.geometry?.attributes?.position) return null;
  const q = query(m.geometry);
  inv.copy(m.matrixWorld).invert(); lp.copy(p).applyMatrix4(inv);
  const P = lp.toArray(), sc = m.matrixWorld.getMaxScaleOnAxis();
  let votes = 0, depth = Infinity, top = p.y, thick = Infinity;
  for (let a = 0; a < 3; a++) {
    const c = along(q, a, P), above = c.filter((x) => x > P[a]), below = c.filter((x) => x <= P[a]);
    if (above.length % 2 !== 1) continue;
    votes++;
    const lo = below.length ? (P[a] - below[below.length - 1]) * sc : Infinity, hi = (above[0] - P[a]) * sc;
    depth = Math.min(depth, hi, lo); thick = Math.min(thick, hi + lo); // thick: the solid's thickness through the point
    if (a === 1) top = p.y + (above[0] - P[a]) * sc; // the exit straight up (a part seated at rest only turns about y)
  }
  return votes >= 2 ? { depth, top, thick } : null;
};

/** solid meshes of an object: lit, opaque, not skinned or instanced */
export const solidMeshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  o.traverse((x) => {
    const m = x as THREE.Mesh, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !mat) return;
    if (mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial || (mat as THREE.ShaderMaterial).isShaderMaterial) return;
    out.push(m);
  });
  return out;
};
/** up to `max` world sample points of an object: vertices and triangle centres, evenly strided */
export const samplePoints = (meshes: THREE.Mesh[], max = 1200): THREE.Vector3[] => {
  const total = meshes.reduce((s, m) => s + (m.geometry.attributes.position?.count ?? 0), 0), step = Math.max(1, Math.ceil((2 * total) / max)), out: THREE.Vector3[] = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position, idx = m.geometry.index;
    for (let i = 0; i < p.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
    const n = Math.floor((idx ? idx.count : p.count) / 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < n; t += step) {
      const g = (k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
      a.fromBufferAttribute(p, g(0)); b.fromBufferAttribute(p, g(1)); c.fromBufferAttribute(p, g(2));
      out.push(a.add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(m.matrixWorld).clone());
    }
  }
  return out;
};
/** how far A's surface is inside B: [deepest point (m), points inside, deepest point of a pierce]. A pierce is a point
 *  in the middle of a thin part of B (a frond through a pot's wall: its depth is at most half the wall, so depth
 *  alone misses it). `rooted` points (a plant's stems in its soil, a part's foot on what carries it) do not count. */
export const overlapDepth = (A: THREE.Vector3[], B: THREE.Mesh[], bBox: THREE.Box3, rooted?: (p: THREE.Vector3) => boolean): [number, number, number] => {
  let d = 0, n = 0, pierce = 0;
  for (const p of A) {
    if (!bBox.containsPoint(p) || rooted?.(p)) continue;
    for (const m of B) {
      const h = insideMesh(m, p);
      if (!h) continue;
      n++; d = Math.max(d, h.depth);
      if (h.depth > 0.4 * (h.thick / 2)) pierce = Math.max(pierce, h.depth);
      break;
    }
  }
  return [d, n, pierce];
};

/** A's foot rests in B (A rides B, or B is straight under A's own origin): points within a quarter of A's reach of its
 *  vertical axis and below its middle are its roots (stems in soil, legs on a floor), not an overlap */
const rootedIn = (A: { o: THREE.Object3D; box: THREE.Box3 }, B: { o: THREE.Object3D; box: THREE.Box3 }) => {
  const o = A.o.getWorldPosition(new THREE.Vector3()), s = A.box.getSize(new THREE.Vector3()), reach = Math.max(s.x, s.z) / 2, mid = (A.box.min.y + A.box.max.y) / 2;
  const carried = under(A.o, B.o) || (B.box.max.y <= o.y + 0.02 && B.box.min.x <= o.x && B.box.max.x >= o.x && B.box.min.z <= o.z && B.box.max.z >= o.z);
  return carried ? (p: THREE.Vector3) => Math.hypot(p.x - o.x, p.z - o.z) < 0.25 * reach && p.y < Math.max(mid, o.y + 0.02) : undefined;
};
// ---- the scene probe's interpenetration measure (checks/overlap_rules.mjs judges it) ----
const last = new Map<string, { key: string; res: [number, number, number] }>();
type Obj = { id: string; o: THREE.Object3D; own: THREE.Mesh[] };
let OBJS: Obj[] | null = null, OBJN = -1;
const SKIPOBJ = /sky|terrain|ground|lawn|water|tuft|grass|scatter|road|pave|kerb|crossing|river|canal|ridge|forest/i;
const visibleUp = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
const under = (o: THREE.Object3D, k: THREE.Object3D) => { for (let p: THREE.Object3D | null = o.parent; p; p = p.parent) if (p === k) return true; return false; };
/** every pair of visible solid objects whose boxes touch: [a, b, deepest point of either inside the other (m), points
 *  inside]. `objs` = named objects (registry nodes and seated parts); `slides` = ids whose keys move them (a water bar
 *  sliding in its pot's window is not an overlap with the pot that carries it) */
export const scanOverlaps = (objs: [string, THREE.Object3D][], slides: Set<string>): [string, string, number, number, number][] => {
  const out: [string, string, number, number, number][] = [];
  if (!OBJS || OBJN !== objs.length) {
    // each mesh belongs to the nearest named object above it (a plant carried in its pot is its own object)
    const named = new Map(objs.map(([id, o]) => [o, id] as [THREE.Object3D, string]));
    const ownerOf = (m: THREE.Object3D) => { for (let p: THREE.Object3D | null = m; p; p = p.parent) { const id = named.get(p); if (id) return id; } return null; };
    OBJS = objs.filter(([id]) => !SKIPOBJ.test(id)).map(([id, o]) => ({ id, o, own: solidMeshes(o).filter((m) => !SKIPOBJ.test(m.name) && ownerOf(m) === id) }));
    OBJN = objs.length;
  }
  const list = OBJS.filter((x) => visibleUp(x.o)).map((x) => {
    const own = x.own.filter(visibleUp), box = new THREE.Box3();
    for (const m of own) box.expandByObject(m);
    return { ...x, own, box };
  }).filter((x) => x.own.length && !x.box.isEmpty());
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = list[i], B = list[j];
    if (!A.box.intersectsBox(B.box)) continue;
    if ((slides.has(A.id) && under(A.o, B.o)) || (slides.has(B.id) && under(B.o, A.o))) continue;
    const key = [...A.own, ...B.own].map((m) => m.matrixWorld.elements.map((e) => e.toFixed(5)).join(",")).join("|"), pk = `${A.id}~${B.id}`;
    const hit = last.get(pk);
    let res: [number, number, number];
    if (hit && hit.key === key) res = hit.res;
    else {
      const ab = overlapDepth(samplePoints(A.own, 1500), B.own, B.box, rootedIn(A, B)), ba = overlapDepth(samplePoints(B.own, 1500), A.own, A.box, rootedIn(B, A));
      res = [Math.max(ab[0], ba[0]), ab[1] + ba[1], Math.max(ab[2], ba[2])];
      last.set(pk, { key, res });
    }
    if (res[0] > 0.002) out.push([A.id, B.id, Math.round(res[0] * 1000) / 1000, res[1], Math.round(res[2] * 1000) / 1000]);
  }
  return out;
};
