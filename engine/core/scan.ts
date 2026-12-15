// The scene probe's eye inside the page (checks/scene_probe.mjs drives it): for one posed frame it measures what the
// render would show and logs one line, `DSCAN {json}`. Nothing is drawn differently. Measured per frame:
//  cam      position, view direction, fov
//  animal   on-screen box (from the skinned vertices), lowest point vs the support under it, walk rate and trot weight
//  cast     on-screen box and foot height vs the support, per actor
//  near     the closest visible thing to the lens (name, metres), ignoring the ground, the sky and faded effects
//  pops     tracked props whose visibility changes since the previous sampled frame, and whether they are in view
//  text     the screen boxes of every text zone (titles, callouts, chips, captions) from the DOM
//  subj     per plan.subjects hero node: [id, screen box or null, metres from the lens to its box, 1 when the lens
//           sees it, 0 when a solid stands in front of it (DRYRUN-5 row 14)]
// Once per run it logs `DSEGS` (one-shot clip ends, planner notes) and `DMETA` (profile rates).
import * as THREE from "three";
import { PLAN } from "./plan";
import { actorsAt, animalPathAt, castAt } from "./actors";
import { propAt } from "./props";
import type { World } from "./world";
import { gaitAt, segments, NOTES, profile } from "../animal/planner";
import { nodeBox, NODES } from "../world/registry";
import { scanOverlaps } from "./overlap";
import { placedObjects, slidingIds } from "../world/seat";

const SOFT = /straw|hay|grass|tuft|blanket|rug|puddle|blueprint|ground|lawn|leaf|leaves/i, SKIPNEAR = /sky|lawn|ground|dome|ring|tuft|grass|scatter|clutter|puddle/i;
const ray = new THREE.Raycaster(), v = new THREE.Vector3(), box = new THREE.Box3();
let metaDone = false;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** world points to a normalised screen box [x0, y0, x1, y1] (0..1, y down), null when all behind the camera */
const rect = (pts: THREE.Vector3[], cam: THREE.Camera) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, front = 0;
  for (const p of pts) {
    v.copy(p).project(cam);
    if (v.z > 1) continue;
    front++; x0 = Math.min(x0, v.x * 0.5 + 0.5); x1 = Math.max(x1, v.x * 0.5 + 0.5); y0 = Math.min(y0, 0.5 - v.y * 0.5); y1 = Math.max(y1, 0.5 - v.y * 0.5);
  }
  return front ? [r3(x0), r3(y0), r3(x1), r3(y1)] : null;
};
const visibleDeep = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** the support under (x, z): [first surface (soft ones count: resting on straw is fine), first hard surface (sinking
 *  into straw is fine, into planks is not)]; the garden lawn is flat at y = 0 */
const support = (solids: THREE.Object3D[], x: number, y: number, z: number): [number, number, string, string] => {
  ray.set(new THREE.Vector3(x, y + 0.25, z), new THREE.Vector3(0, -1, 0)); ray.far = 5; // a surface over 25 cm above is an overhang, not a support
  const hits = ray.intersectObjects(solids, false), hard = hits.find((h) => !SOFT.test(h.object.name + (h.object.parent?.name ?? "")));
  return [r3(Math.max(hits[0]?.point.y ?? 0, 0)), r3(Math.max(hard?.point.y ?? 0, 0)), hits[0]?.object.name || "lawn", hard?.object.name || "lawn"];
};

export const scanFrame = (f: number, world: World, cam: THREE.PerspectiveCamera) => {
  const P = PLAN!, out: Record<string, unknown> = { f };
  if (!metaDone) {
    metaDone = true;
    if (P.animal) { const pr = profile(); console.log("DSEGS " + JSON.stringify({ segs: segments(), notes: NOTES, walkCap: pr.walkCap })); }
    // real sizes for the scale check (DRYRUN-2 row 12): every vehicle, product and pavement's box at rest, in world units
    const sizes = [...NODES.keys()].filter((id) => !id.includes("_") || /_kerb$/.test(id)).map((id) => { const b = nodeBox(id, 0); if (!b) return null; const z = b.getSize(new THREE.Vector3()); return [id, r3(z.x), r3(z.y), r3(z.z)]; }).filter(Boolean);
    console.log("DSCALE " + JSON.stringify({ unit: (P.set as { unit?: number } | undefined)?.unit ?? 1, sizes }));
  }
  cam.updateMatrixWorld(true);
  const dir = cam.getWorldDirection(new THREE.Vector3());
  out.cam = [r3(cam.position.x), r3(cam.position.y), r3(cam.position.z), r3(dir.x), r3(dir.y), r3(dir.z), r3(cam.fov)];
  world.root.updateMatrixWorld(true);
  const keep = new Set<THREE.Object3D>([world.animal.root, world.sky.group]);
  const solids: THREE.Object3D[] = [];
  let near = { d: Infinity, n: "" };
  world.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !visibleDeep(m) || [...keep].some((k) => k === m || isChild(m, k)) || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material & { opacity?: number };
    if (mat?.transparent && (mat.opacity ?? 1) < 0.05) return;
    // supports: solid lit surfaces only (effects, marks and the cast's cards are basic, shader or see-through materials)
    const fxLike = mat?.transparent || (mat as THREE.MeshBasicMaterial)?.isMeshBasicMaterial || (mat as THREE.ShaderMaterial)?.isShaderMaterial;
    if (!fxLike) solids.push(m);
    if (SKIPNEAR.test(m.name)) return;
    if (!m.geometry?.boundingBox) m.geometry?.computeBoundingBox();
    if (!m.geometry?.boundingBox) return;
    box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
    const s = box.getSize(v), big = Math.max(s.x, s.y, s.z);
    if (big > 20 || big === 0) return;
    const d = box.distanceToPoint(cam.position);
    if (d < near.d) near = { d, n: m.name || m.parent?.name || `${m.type}:${m.geometry.type}:${(mat as THREE.Material).type}` };
  });
  out.near = [r3(near.d), near.n];
  // the animal: skinned vertices, every 6th
  const sk = world.animal.skin;
  if (P.animal && sk && world.animal.root.visible) {
    const pos = sk.geometry.attributes.position, pts: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i += 6) pts.push(sk.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(sk.matrixWorld));
    // contact from the 24 lowest points: float = the smallest gap to the surface under each (all of them in the air),
    // sink = the deepest point under a hard surface
    const lows = [...pts].sort((a, b) => a.y - b.y).slice(0, 24);
    let gap = Infinity, deep = -Infinity, low = lows[0], on = "", into = "";
    for (const p of lows) {
      const [first, hard, n1, n2] = support(solids, p.x, p.y, p.z);
      if (p.y - first < gap) { gap = p.y - first; on = n1; }
      if (hard - p.y > deep) { deep = hard - p.y; into = n2; low = p; }
    }
    const sup: [number, number, string, string] = [r3(low.y - Math.max(gap, -1)), r3(low.y + deep), on || "lawn", into || "lawn"];
    const g = gaitAt(f), ap = animalPathAt(f)!;
    const top = pts.reduce((m, p) => Math.max(m, p.y), -Infinity);
    out.animal = { base: [r3(ap.x), r3(ap.z)], rect: rect(pts, cam), low: r3(low.y), sup, rate: r3(g.rate), trot: r3(g.trot), ah: r3(top - low.y) };
  }
  out.cast = actorsAt(f).filter((a) => a.id !== "animal").map((a) => {
    const [x, y, z] = a.base, R = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(a.r);
    const pts = [new THREE.Vector3(x, y, z).add(R), new THREE.Vector3(x, y, z).sub(R), new THREE.Vector3(x, a.top, z).add(R), new THREE.Vector3(x, a.top, z).sub(R)];
    // the sole, as cast/people.ts stands the card: the foot keys are ankle points, 7 cm above the sole
    const c = castAt(a.id, f)!, sole = Math.max(Math.min(c.lf[1], c.rf[1], c.pos[1] + 0.3) - 0.07, c.pos[1] - 0.02);
    const kneel = c.hips[1] - c.pos[1] < 0.7; // hips this low: kneeling or crouched, knees down and feet lifted by design
    return { id: a.id, rect: rect(pts, cam), foot: r3(sole), sup: support(solids, x, sole, z), base: [r3(x), r3(z)], r: a.r, kneel };
  });
  out.subj = (P.subjects ?? []).map((s) => {
    // a cast member or the animal listed as a subject is judged by its actor box (DRYRUN-4 row 10)
    const act = (out.cast as { id: string; rect: number[] | null; base: number[] }[]).find((c) => c.id === s.id) ?? (s.id === "animal" && out.animal ? { rect: (out.animal as { rect: number[] | null }).rect } : null);
    if (act) return [s.id, act.rect, act.rect ? 1 : 99];
    const b = nodeBox(s.id, f);
    if (!b) return [s.id, null, 99];
    const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => new THREE.Vector3(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z));
    const r = rect(pts, cam), obj = NODES.get(s.id)?.obj, inV = !!r && r[2] > 0 && r[0] < 1 && r[3] > 0 && r[1] < 1;
    const drawn = !!obj && (obj as THREE.Mesh).isMesh || !!obj?.children.length; // a creature node is a box, drawn by instances
    return [s.id, r, r3(b.distanceToPoint(cam.position)), inV && obj && drawn ? (seen(obj, b, cam, solids) ? 1 : 0) : 1];
  });
  // props whose visibility changed since the last sampled frame
  const pops: [string, boolean, boolean][] = [];
  for (const [name, node] of world.props.tracked) {
    const now = propAt(name, f)?.vis, was = propAt(name, Math.max(0, f - 2))?.vis; // a change in (f - 2, f]
    if (now === was) continue;
    box.setFromObject(node);
    const r = box.isEmpty() ? null : rect([0, 1, 2, 3, 4, 5, 6, 7].map((c) => new THREE.Vector3(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z)), cam);
    const inView = !!r && r[2] > 0 && r[0] < 1 && r[3] > 0 && r[1] < 1;
    pops.push([name, !!now, inView && seen(node, box, cam, solids)]);
  }
  out.pops = pops;
  if (typeof document !== "undefined") {
    const W = P.width, H = P.height;
    out.text = Array.from(document.querySelectorAll("[data-zone]")).map((e) => {
      const b = e.getBoundingClientRect(), root = document.querySelector("[data-zone-root]")?.getBoundingClientRect() ?? { left: 0, top: 0, width: W, height: H };
      const k = W / (root.width || W);
      return [e.getAttribute("data-zone"), r3(((b.left - root.left) * k) / W), r3(((b.top - root.top) * k) / H), r3(((b.right - root.left) * k) / W), r3(((b.bottom - root.top) * k) / H)];
    });
  }
  // mesh interpenetration between any two solid objects, every 10th frame (checks/overlap_rules.mjs, LESSONS 60)
  if (f % 10 === 0) { const objs = new Map<THREE.Object3D, string>(); for (const [id, n] of NODES) if (!n.dyn || n.obj.parent) objs.set(n.obj, id); for (const [id, o] of placedObjects()) if (!objs.has(o)) objs.set(o, id); out.olap = scanOverlaps([...objs].map(([o, id]) => [id, o]), slidingIds()); }
  // the focus target's screen box (checks/sharp_rules.mjs: the shot's subject must be sharp in the render)
  const fk = world.focusNow, fb = fk && !fk.startsWith("cast:") ? nodeBox(fk, f) : null;
  out.foc = fk?.startsWith("cast:") ? ((out.cast as { id: string; rect: number[] | null }[]).find((c) => `cast:${c.id}` === fk)?.rect ?? null)
    : fb ? rect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? fb.max.x : fb.min.x, i & 2 ? fb.max.y : fb.min.y, i & 4 ? fb.max.z : fb.min.z)), cam) : null;
  if (world.creatures.herds.length) out.crt = world.creatures.scan(f, cam); // creature legs, feet, spacing (checks/creature_rules.mjs)
  console.log("DSCAN " + JSON.stringify(out));
};
/** is any of 5 points of the box (centre and four inner points) first hit from the lens by the node itself */
const seen = (node: THREE.Object3D, b: THREE.Box3, cam: THREE.Camera, solids: THREE.Object3D[]) => {
  const was = node.visible, own: THREE.Object3D[] = [];
  node.visible = true; node.traverse((o) => { if ((o as THREE.Mesh).isMesh) own.push(o); });
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(0.25), list = [...solids, ...own.filter((o) => !solids.includes(o))];
  let ok = false;
  for (const [dx, dz] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const p = c.clone().add(new THREE.Vector3(dx * s.x, 0, dz * s.z)), d = p.clone().sub(cam.position);
    ray.set(cam.position, d.normalize()); ray.far = p.distanceTo(cam.position) + 0.05;
    const h = ray.intersectObjects(list, false)[0];
    if (h && own.includes(h.object)) { ok = true; break; }
  }
  node.visible = was;
  return ok;
};
const isChild = (o: THREE.Object3D, k: THREE.Object3D) => { for (let p = o.parent; p; p = p.parent) if (p === k) return true; return false; };
