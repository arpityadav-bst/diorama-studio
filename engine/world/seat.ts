// Seating (LESSONS 60, 61): once every model has landed, each placed part (sculta solids, free and fal models in
// set.models, whatever the subject) is settled on what is under it, the way a person would set it down:
//   1. lift: a part sunk into another solid (soil sunk in its pot, a fern's stems in the soil, a crate in a table) rises
//      until it rests on it; a part floating up to 3 cm above a surface is lowered onto it.
//   2. carry: a part resting in or on another placed part, or on an animated node, rides it, so a pot that is lowered,
//      tipped or moved takes its soil and plant with it (three.js parent, and registry.adopt for a named node).
//   3. drape: a flexible part (fern, frond, leaf, plant, flower, vine, grass, cloth, rope, cable) that still passes
//      through its container (fronds through a pot's rim) is bent up over it: each direction around the part's own axis
//      rises smoothly from its base to the rim crossing, plus the clearance its keyed tilt needs.
// A part with authored position keys keeps them (a water bar sliding in its window, a drawer), and `seat: false` in the
// plan leaves a part exactly where it was put (a hanging lamp). The scene probe then proves no two solids overlap.
import * as THREE from "three";
import { insideMesh, solidMeshes, samplePoints } from "../core/overlap";
import { PLAN } from "../core/plan";
import { NODES, reseat, adopt } from "./registry";

type Placed = { obj: THREE.Object3D; id?: string; name: string; seat: boolean; keyedPos: boolean; tilt: number; rest: number };
const LIST: Placed[] = [];
export const FLEX = /fern|frond|leaf|leaves|plant|flower|vine|grass|cloth|rope|cable|stem|moss/i;
const SKIP = /sky|terrain|ground|lawn|water_body|tuft|grass_|scatter|road|pave|kerb|crossing|river|canal|ridge|cloud|glass|window_sky/i;
let done = false;

/** a part to seat once everything has loaded (solids.ts, build.ts models) */
export const placeable = (obj: THREE.Object3D, name: string, rest: number, id?: string, seat = true) => {
  const a = id ? (PLAN?.anim?.[id] as { axes?: string; keys?: number[][] } | undefined) : undefined, ax = a?.keys?.length ? a.axes ?? "xyz" : "";
  // the most the part tips in its keys (pitch or roll, degrees): the drape keeps that much clearance at the rim
  const tilt = a?.keys ? Math.max(0, ...[...ax].flatMap((c, i) => (c === "p" || c === "k" ? a.keys!.map((r) => Math.abs(r[i + 1])) : []))) : 0;
  LIST.push({ obj, id, name, seat, keyedPos: /[xyzu]/.test(ax), tilt, rest });
};
export const resetSeats = () => { LIST.length = 0; done = false; };
/** every placed part by name (its id, else its part name and spot), and the ids whose keys move them (for the probe) */
export const placedObjects = (): [string, THREE.Object3D][] => LIST.map((P) => {
  const p = P.obj.getWorldPosition(new THREE.Vector3());
  return [P.id ?? `${P.name}@${p.x.toFixed(2)},${p.z.toFixed(2)}`, P.obj];
});
export const slidingIds = () => new Set(LIST.filter((P) => P.keyedPos && P.id).map((P) => P.id!));

const ownerOf = (m: THREE.Object3D, parts: Placed[]) => {
  for (let o: THREE.Object3D | null = m; o; o = o.parent) { const p = parts.find((x) => x.obj === o); if (p) return p; }
  return null;
};
const nodeIdOf = (o: THREE.Object3D | null): string | null => {
  for (; o; o = o.parent) for (const [id, n] of NODES) if (n.obj === o && !id.includes("_wall")) return id;
  return null;
};
class Box3Low { y: number; constructor(o: THREE.Object3D) { o.updateMatrixWorld(true); this.y = new THREE.Box3().setFromObject(o).min.y; } }
/** do two named parts ever show at the same time (vis spans in plan.anim; no spans = always) */
const together = (a?: string | null, b?: string | null) => {
  const va = a ? (PLAN?.anim?.[a] as { vis?: number[][] } | undefined)?.vis : undefined, vb = b ? (PLAN?.anim?.[b] as { vis?: number[][] } | undefined)?.vis : undefined;
  if (!va || !vb) return true;
  return va.some(([s1, e1]) => vb.some(([s2, e2]) => s1 < e2 && s2 < e1));
};
const isUnder = (o: THREE.Object3D, k: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === k) return true; return false; };

/** run once per page, after the last model landed (World.update calls it): deterministic, so every render worker agrees */
export const seatAll = (root: THREE.Object3D) => {
  if (done) return;
  done = true;
  // seat at the build's rest pose in every render tab: a tab whose first frame was posed before loading finished holds
  // that frame's matrices with auto-update off, so a lift would be ignored and the seat would differ per render chunk
  // (render_qa spikes at chunk starts). Position and rotation still hold the rest; the next update poses the frame.
  for (const n of NODES.values()) n.obj.matrixAutoUpdate = true;
  // every state of a part is seated, also one its vis keys hide at frame 0 (the limp fern of day 9): show all, restore after
  const hidden: THREE.Object3D[] = []; root.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  root.updateMatrixWorld(true);
  const all = solidMeshes(root).filter((m) => !SKIP.test(m.name + " " + (m.parent?.name ?? "")));
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  // lowest base first: a pot before its soil, the soil before its plant
  const parts = [...LIST].sort((a, b) => a.rest - b.rest);
  for (const P of parts) {
    const own = solidMeshes(P.obj);
    if (!own.length) continue;
    // obstacles: solids that are there at the same time (not a sibling state swapped in by vis), never leaves or cloth
    const others = all.filter((m) => !isUnder(m, P.obj) && !isUnder(P.obj, m) && !FLEX.test(m.name + " " + (nodeIdOf(m) ?? "")) && together(P.id, nodeIdOf(m)));
    const flex = FLEX.test(P.name + " " + (P.id ?? ""));
    P.obj.updateMatrixWorld(true);
    const base = P.obj.getWorldPosition(new THREE.Vector3()), box = new THREE.Box3().setFromObject(P.obj), size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.x, size.z) / 2;
    const pts = samplePoints(own, 1500);
    // a flexible part is seated by its base (stems), the rest of it drapes
    const seatPts = flex ? pts.filter((p) => Math.hypot(p.x - base.x, p.z - base.z) < 0.25 * reach) : pts;
    if (P.seat && !P.keyedPos) {
      let lift = 0;
      for (const p of seatPts) for (const m of others) { const h = insideMesh(m, p); if (h && h.top > p.y) { lift = Math.max(lift, h.top - p.y); break; } }
      if (lift > 0.0005 && lift <= Math.max(0.12, 0.5 * size.y)) { P.obj.position.y += lift + 0.0005; }
      else if (lift <= 0.0005) {
        // floating a little: lower onto the surface under its lowest points
        // every point at the lowest level, strided to 160: the 16 lowest alone can all lie on an overhang (a pizza wider
        // than its plate) and see the table under it instead of the plate it rests on
        const y0 = Math.min(...seatPts.map((p) => p.y)), bot = seatPts.filter((p) => p.y < y0 + 0.003), lows = bot.filter((_, i) => i % Math.ceil(bot.length / 160) === 0);
        let gap = Infinity; const hit = new Set<THREE.Mesh>();
        for (const p of lows) { ray.set(p.clone().add(new THREE.Vector3(0, 0.001, 0)), down); ray.far = 0.05; const h = ray.intersectObjects(others, false)[0]; if (h) hit.add(h.object as THREE.Mesh); gap = Math.min(gap, h ? p.y - h.point.y : Infinity); }
        // and the highest point of each surface hit that lies under the part's footprint: rays from sampled points can
        // miss a raised rim between them (a plate's rim under a pizza), and the part would sink into it
        const fp = new THREE.Box3().setFromPoints(bot), c = fp.getCenter(new THREE.Vector3()), rx = Math.max(1e-3, (fp.max.x - fp.min.x) / 2), rz = Math.max(1e-3, (fp.max.z - fp.min.z) / 2);
        for (const q of samplePoints([...hit], 3000)) if (((q.x - c.x) / rx) ** 2 + ((q.z - c.z) / rz) ** 2 < 1 && q.y < y0 + 0.001) gap = Math.min(gap, y0 - q.y);
        if (gap > 0.002 && gap < 0.03) P.obj.position.y -= gap;
      }
    }
    // carry: what is straight under the base rides along (a placed part, or an animated named node)
    P.obj.updateMatrixWorld(true);
    const b0 = P.obj.getWorldPosition(new THREE.Vector3()), low = new Box3Low(P.obj).y, foot = new THREE.Vector3(b0.x, low + 0.002, b0.z);
    // the host: the solid the part's foot is inside (a water bar in its pot), else the first surface under the foot
    let hm: THREE.Object3D | null = others.find((m) => insideMesh(m, foot)) ?? null;
    if (!hm) { ray.set(foot.clone().setY(low + 0.004), down); ray.far = 0.3; hm = ray.intersectObjects(others, false)[0]?.object ?? null; }
    const host = hm ? ownerOf(hm, parts)?.obj ?? null : null, hostNode = hm ? nodeIdOf(hm) : null;
    const carrier = host ?? (hostNode && (PLAN?.anim?.[hostNode] || NODES.get(hostNode)?.dyn) ? NODES.get(hostNode)!.obj : null);
    if (carrier && P.obj.parent !== carrier) {
      carrier.attach(P.obj);
      const pid = nodeIdOf(carrier);
      if (P.id && NODES.has(P.id)) { if (pid) adopt(P.id, pid); else reseat(P.id); }
    } else if (P.id && NODES.has(P.id)) reseat(P.id);
    if (flex) drape(P, own, others, b0, reach);
  }
  for (const o of hidden) o.visible = false;
};

/** bend a flexible part up over whatever it still passes through (polar lift field about its own vertical axis) */
const drape = (P: Placed, own: THREE.Mesh[], others: THREE.Mesh[], base: THREE.Vector3, reach: number) => {
  const N = 72, D = new Float32Array(N), RC = new Float32Array(N).fill(Infinity), bin = (x: number, z: number) => ((Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * N) % N) + N) % N;
  const tipClear = (r: number) => 0.003 + r * Math.sin((P.tilt * Math.PI) / 180);
  let any = false;
  for (const p of samplePoints(own, 4000)) {
    const dx = p.x - base.x, dz = p.z - base.z, r = Math.hypot(dx, dz), c = tipClear(r), q = p.clone().add(new THREE.Vector3(0, -c, 0));
    for (const m of others) {
      const h = insideMesh(m, q) ?? insideMesh(m, p);
      if (!h || h.top <= p.y - c) continue;
      const k = bin(dx, dz); D[k] = Math.max(D[k], h.top + c - p.y); RC[k] = Math.min(RC[k], Math.max(r, 0.01 * reach)); any = true; break;
    }
  }
  if (!any) return;
  // spread each direction's lift to its neighbours, so a frond between two bins bends as one
  const Ds = Float32Array.from(D, (_, k) => Math.max(D[k], 0.8 * D[(k + 1) % N], 0.8 * D[(k + N - 1) % N]));
  const Rs = Float32Array.from(RC, (_, k) => Math.min(RC[k], RC[(k + 1) % N], RC[(k + N - 1) % N]));
  const v = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const m of own) {
    m.geometry = m.geometry.clone(); // the source glTF geometry is shared with other placements of the same part
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    inv.copy(m.matrixWorld).invert();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const dx = v.x - base.x, dz = v.z - base.z, r = Math.hypot(dx, dz), k = bin(dx, dz);
      if (!Ds[k]) continue;
      const t = Math.min(1, r / Rs[k]), s = t * t * (3 - 2 * t);
      v.y += Ds[k] * s;
      v.applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
  }
};
