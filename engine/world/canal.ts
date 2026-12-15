// Canals, locks and channels from plan data (set.canals): a centre path, and per segment its wall top and its bed.
// Each segment gets concrete walls with a pale coping, a bed slab, a step sill where the bed changes height, its
// own water body (keyed level: locks fill and drain from plan.json), terraced banks flattened into the terrain at
// the wall top, and wall tops as surfaces (locomotives and people snap onto them). Gates are mitre pairs at any
// path point: closed they make a V pointing at the higher water, open they fold flat against the walls.
//   { id, path: [[x, z]...], width, wall, tops: [per segment], floors: [per segment], levels: {"k": level or keys},
//     gates: [{ at: point index, open: 0..1 or keys }], bank }
// Water body ids are "<id>.<k>" (k = segment), so anim "float" boats rise with whichever chamber they are in.
import * as THREE from "three";
import { CanalSpec, XZ, evalKeyed } from "./keys";
import { Flat } from "./height";
import { addSurface } from "./registry";
import { waterBody } from "./water";
import { surface, boxAt } from "./mats";

type Seg = { A: XZ; B: XZ; c: XZ; len: number; a: number; top: number; floor: number };
export const canalSegs = (C: CanalSpec): Seg[] => C.path.slice(1).map((B, k) => {
  const A = C.path[k], dx = B[0] - A[0], dz = B[1] - A[1];
  return { A, B, c: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] as XZ, len: Math.hypot(dx, dz), a: Math.atan2(dz, dx), top: C.tops[k] ?? C.tops[0], floor: C.floors[k] ?? C.floors[0] };
});
/** the terrain flats a canal needs: banks at the wall top, the channel below its bed */
export const canalFlats = (C: CanalSpec): Flat[] => {
  const t = C.wall ?? 0.16, bank = C.bank ?? 2.5, out: Flat[] = [], inner: Flat[] = [];
  for (const s of canalSegs(C)) {
    const [cx, cz] = s.c, hw = C.width / 2 + t;
    out.push({ box: [cx - s.len / 2 - 0.05, cx + s.len / 2 + 0.05, cz - hw - bank, cz + hw + bank], y: s.top - 0.03, edge: bank, yaw: -s.a, c: s.c });
    inner.push({ box: [cx - s.len / 2, cx + s.len / 2, cz - hw + 0.02, cz + hw - 0.02], y: s.floor - 0.12, edge: 0.02, yaw: -s.a, c: s.c });
  }
  return [...out, ...inner];
};

export const buildCanal = (root: THREE.Object3D, C: CanalSpec) => {
  const t = C.wall ?? 0.16, W = C.width, S = canalSegs(C), g = new THREE.Group();
  g.name = "canal_" + C.id; root.add(g);
  const conc = surface("concrete", C.color), cap = surface("concrete", "#ddd7ca", { scale: 2 }), bed = surface("concrete", "#8f8a7e");
  const updates: ((f: number, fps: number) => void)[] = [];
  S.forEach((s, k) => {
    const yaw = -s.a, dir = [Math.cos(s.a), Math.sin(s.a)], nrm = [-Math.sin(s.a), Math.cos(s.a)], base = s.floor - 0.12;
    for (const side of [1, -1]) {
      const off = side * (W / 2 + t / 2), p: [number, number, number] = [s.c[0] + nrm[0] * off, base, s.c[1] + nrm[1] * off];
      g.add(boxAt(`canal_wall_${C.id}_${k}_${side}`, [s.len + 0.001, s.top - base, t], p, yaw, conc));
      g.add(boxAt(`canal_cap_${C.id}_${k}_${side}`, [s.len, 0.025, t * 1.25], [p[0], s.top, p[2]], yaw, cap));
      addSurface([p[0], p[2]], [s.len / 2, (t * 1.25) / 2], yaw, s.top + 0.025);
    }
    g.add(boxAt(`canal_bed_${C.id}_${k}`, [s.len, s.floor - base, W], [s.c[0], base, s.c[1]], yaw, bed));
    const nx = S[k + 1];
    if (nx && nx.floor !== s.floor) {
      const hi = nx.floor > s.floor ? nx : s, lo = hi === nx ? s : nx, at = s.B, sgn = hi === nx ? 1 : -1;
      g.add(boxAt(`canal_sill_${C.id}_${k}`, [0.14, hi.floor - lo.floor + 0.02, W], [at[0] + dir[0] * sgn * 0.07, lo.floor - 0.01, at[1] + dir[1] * sgn * 0.07], yaw, bed));
    }
    const lv = C.levels?.[String(k)] ?? s.floor + 0.6 * (s.top - s.floor), [cx, cz] = s.c;
    const w = waterBody(`${C.id}.${k}`, { box: [cx - s.len / 2, cx + s.len / 2, cz - W / 2, cz + W / 2], yaw, c: s.c, level: lv, foam: 0.07 }, () => s.floor);
    g.add(w.mesh); updates.push(w.update);
  });
  // mitre gates
  const steel = surface("metal", "#5d6862"), beam = surface("paint", "#c8b25a");
  for (const G of C.gates ?? []) {
    const j = G.at, before = S[j - 1], after = S[j], seg = after ?? before;
    if (!seg) continue;
    const up = before && after ? (after.floor >= before.floor ? 1 : -1) : after ? 1 : -1;
    const lo = Math.min(before?.floor ?? Infinity, after?.floor ?? Infinity), hi = Math.max(before?.top ?? -Infinity, after?.top ?? -Infinity);
    const P = C.path[j], nrm = [-Math.sin(seg.a), Math.cos(seg.a)], len = (W / 2) / Math.cos(0.32) + 0.01;
    const leaves: [THREE.Group, number][] = [];
    for (const side of [1, -1]) {
      const leaf = new THREE.Group(), h = hi - lo - 0.02;
      leaf.add(boxAt(`gate_${C.id}_${j}_${side}`, [len, h, 0.05], [len / 2, 0, 0], 0, steel, 0.008));
      for (let r = 1; r <= 3; r++) leaf.add(boxAt(`gate_rib_${C.id}_${j}_${side}_${r}`, [len, 0.025, 0.07], [len / 2, (h * r) / 4, 0], 0, steel));
      leaf.add(boxAt(`gate_walk_${C.id}_${j}_${side}`, [len, 0.02, 0.1], [len / 2, h, 0], 0, beam));
      leaf.position.set(P[0] + nrm[0] * side * (W / 2 - 0.01), lo + 0.01, P[1] + nrm[1] * side * (W / 2 - 0.01));
      g.add(leaf); leaves.push([leaf, side]);
    }
    updates.push((f) => {
      const o = Math.max(0, Math.min(1, evalKeyed(G.open, f)));
      for (const [leaf, side] of leaves) {
        // in the segment frame: closed points across and a little upstream, open lies along the wall upstream
        const ang = (1 - o) * (Math.PI / 2 - 0.32), du = up * Math.sin(Math.PI / 2 - ang) , dv = -side * Math.sin(ang);
        const wx = du * Math.cos(seg.a) - dv * Math.sin(seg.a), wz = du * Math.sin(seg.a) + dv * Math.cos(seg.a);
        leaf.rotation.set(0, Math.atan2(-wz, wx), 0);
      }
    });
  }
  return (f: number, fps: number) => updates.forEach((u) => u(f, fps));
};
