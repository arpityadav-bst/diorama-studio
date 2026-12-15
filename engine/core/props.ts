// Props from the plan: one glTF (props.file) whose meshes are re-surfaced by material name (props.mats: a CC0 scan
// box-projected and tinted, or a plain colour; anything unlisted keeps its glTF material, muted). Animated pieces
// follow their keyed world matrix + visibility (props.tracks rows: [f, 12 matrix floats (3 rows), visible], step).
// Also: oriented boxes over named part groups (props.boxes, for effects), "lift" effects (a lid raised and tipped),
// and reach(): the nearest point on something holdable (props.hold) for the cast's hands.
import * as THREE from "three";
import { glb } from "./load";
import { PLAN, stepKey, ramp, vfile, FxSpec } from "./plan";
import { triMat, plain, muted } from "../looks/diorama/pmats";
import { register } from "../world/registry";

const rowMatrix = (r: number[], out: THREE.Matrix4) => out.set(r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], 0, 0, 0, 1);
/** world matrix + visibility of a tracked prop at frame f (null when it has no track) */
export const propAt = (name: string, f: number, out = new THREE.Matrix4()) => {
  const r = stepKey(PLAN?.props?.tracks?.[name], Math.round(f));
  return r ? { m: rowMatrix(r, out), vis: r[13] > 0.5 } : null;
};
const matFor = (name: string): THREE.Material | null => {
  const s = PLAN?.props?.mats?.[name.replace(/\.\d+$/, "")];
  if (!s) return null;
  const [kind, a, b, c] = s;
  if (kind === "plain") return plain(a, (b as Record<string, unknown>) ?? {});
  return triMat(a, (b as string) ?? "#ffffff", (c as Record<string, unknown>) ?? {});
};
type Lift = { nodes: string[]; box: string; a: number; b: number; ramp: [number, number]; up?: number; tilt?: number };

export class Props {
  nodes = new Map<string, THREE.Object3D>();
  tracked: [string, THREE.Object3D][] = [];
  private bbox = new Map<string, THREE.Box3>();
  private lifts: Lift[];
  constructor(root: THREE.Object3D) {
    const P = PLAN!.props;
    this.lifts = (PLAN!.fx ?? []).filter((x: FxSpec) => x.kind === "lift") as unknown as Lift[];
    if (!P) return;
    const hide = P.hide ? new RegExp(P.hide) : null, noShadow = new RegExp(P.noShadow ?? "Glass|Puddle|Tuft|Window");
    glb(vfile(P.file), (g) => {
      const scene = g.scene;
      scene.traverse((o) => {
        if (o.name) this.nodes.set(o.name, o);
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = !noShadow.test(m.name + (m.parent?.name ?? ""));
        m.receiveShadow = true;
        const src = m.material as THREE.MeshStandardMaterial;
        m.material = matFor(src.name) ?? muted(src);
        if (/Glass|Puddle/.test(src.name)) m.renderOrder = 3;
      });
      root.add(scene);
      scene.updateMatrixWorld(true);
      for (const [n, o] of this.nodes) if (hide?.test(n)) o.visible = false;
      for (const n of Object.keys(PLAN!.anim ?? {})) { const o = this.nodes.get(n); if (o) register(n, o); } // plan.anim moves glTF nodes too
      for (const n of Object.keys(P.tracks ?? {})) {
        const o = this.nodes.get(n);
        if (!o) continue;
        root.attach(o); o.matrixAutoUpdate = false; this.tracked.push([n, o]);
      }
      const parts = new Set([...Object.values(P.boxes ?? {}).flat(), ...(P.hold ?? [])]);
      for (const n of parts) {
        const o = this.nodes.get(n);
        if (!o) continue;
        const b = new THREE.Box3();
        o.traverse((x) => { const mm = x as THREE.Mesh; if (mm.isMesh) { mm.geometry.computeBoundingBox(); b.union(mm.geometry.boundingBox!); } });
        this.bbox.set(n, b);
      }
    });
  }
  update(f: number) {
    const live = this.lifts.filter((l) => f >= l.a && f < l.b);
    for (const [n, o] of this.tracked) {
      const t = propAt(n, f, o.matrix);
      if (!t) continue;
      o.visible = t.vis;
      for (const l of live) {
        if (!l.nodes.includes(n)) continue;
        const k = ramp(f, l.ramp[0], l.ramp[1]), box = this.box(l.box, f);
        if (!box || k <= 0) continue;
        // raise the lid and tip it back a little about its own centre
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        box.decompose(p, q, s);
        const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), c = new THREE.Vector3().setFromMatrixPosition(o.matrix);
        const R = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, (l.tilt ?? -0.12) * k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
        o.matrix.premultiply(R).premultiply(new THREE.Matrix4().makeTranslation(0, (l.up ?? 0.17) * k, 0));
      }
      o.matrixWorld.copy(o.matrix);
      o.children.forEach((ch) => ch.updateMatrixWorld(true));
    }
  }
  /** oriented box of a named part group at frame f: world matrix of a unit cube around the parts (null when hidden) */
  box(name: string, f: number): THREE.Matrix4 | null {
    const parts = PLAN?.props?.boxes?.[name];
    const ref = parts && propAt(parts[0], f);
    if (!parts || !ref || !this.bbox.size) return null;
    const base = ref.m.clone(), inv = base.clone().invert(), out = new THREE.Box3(), v = new THREE.Vector3(), M = new THREE.Matrix4();
    for (const n of parts) {
      const b = this.bbox.get(n), t = b && propAt(n, f, M);
      if (!b || !t) continue;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(t.m).applyMatrix4(inv);
        out.expandByPoint(v);
      }
    }
    const c = new THREE.Vector3(), s = new THREE.Vector3();
    out.getCenter(c); out.getSize(s);
    return base.multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeScale(s.x * 1.04, s.y * 1.03, s.z * 1.04));
  }
  /** nearest point (within reach) on something holdable, to a chest point; else null */
  reach(chest: THREE.Vector3, f: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, bd = 0.95;
    const M = new THREE.Matrix4(), inv = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const n of PLAN?.props?.hold ?? []) {
      const b = this.bbox.get(n), t = b && propAt(n, f, M);
      if (!b || !t || !t.vis) continue;
      v.copy(chest).applyMatrix4(inv.copy(t.m).invert()); b.clampPoint(v, v); v.applyMatrix4(t.m);
      const d = v.distanceTo(chest);
      if (d < bd) { bd = d; best = v.clone(); }
    }
    return best;
  }
  lampAt() { const l = PLAN?.props?.lamp; return l ? new THREE.Vector3(...l) : new THREE.Vector3(0, -100, 0); }
}
