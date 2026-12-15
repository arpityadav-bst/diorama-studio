// ONE continuous camera. Inside a shot it follows the shot's framing: keyed (cam.keys, linear position, slerped
// orientation) or computed on the actors (cam.frame). Every framing is then fitted: dollied back just enough that
// the union of all visible actors sits inside the safe frame (LESSONS 12). Shot boundaries are crossed by the
// timeline's transitions. camAt(f, ref) is smooth in f, so the whip blur can reproject against f - 0.5.
import * as THREE from "three";
import { PLAN, CamSpec, keyIndex, glide, Tweak } from "./plan";
import { shotAt, shotById, transList } from "./timeline";
import { actorsAt } from "./actors";
import { evalRows } from "../world/keys";
import { nodeBox, SOLIDS } from "../world/registry";

export type Cam = { pos: THREE.Vector3; q: THREE.Quaternion; fov: number };
const UP = new THREE.Vector3(0, 1, 0);
const fwdOf = (q: THREE.Quaternion) => new THREE.Vector3(0, 0, -1).applyQuaternion(q);
const aspect = () => (PLAN ? PLAN.width / PLAN.height : 9 / 16);

/** slerp that also turns through tiny angles: keys rounded to 4 decimals can make three's slerp read cos >= 1 and
 *  hold the first key until the next one, then snap (a one-frame jolt render_qa caught at every slow key) */
const turn = (a: THREE.Quaternion, b: THREE.Quaternion, k: number) => {
  const d = a.dot(b), s = d < 0 ? -1 : 1;
  if (Math.abs(d) > 0.9995) return new THREE.Quaternion(a.x + (s * b.x - a.x) * k, a.y + (s * b.y - a.y) * k, a.z + (s * b.z - a.z) * k, a.w + (s * b.w - a.w) * k).normalize();
  return a.clone().slerp(b, k);
};
const keyed = (keys: number[][], f: number): Cam => {
  const i = Math.max(0, keyIndex(keys, f)), A = keys[i], B = keys[i + 1];
  const pa = new THREE.Vector3(A[1], A[2], A[3]), qa = new THREE.Quaternion(A[4], A[5], A[6], A[7]).normalize();
  if (!B || f <= A[0]) return { pos: pa, q: qa, fov: A[8] };
  const k = Math.min(1, (f - A[0]) / Math.max(1e-6, B[0] - A[0])), qb = new THREE.Quaternion(B[4], B[5], B[6], B[7]).normalize();
  return { pos: pa.lerp(new THREE.Vector3(B[1], B[2], B[3]), k), q: turn(qa, qb, k), fov: A[8] + (B[8] - A[8]) * k };
};
/** look-at framing: eye and target eased separately, so a colleague writes positions, never quaternions */
const looked = (rows: number[][], f: number, ease: CamSpec["ease"]): Cam => {
  const v = evalRows(rows, f, ease ?? "inout"), pos = new THREE.Vector3(v[0], v[1], v[2]);
  const m = new THREE.Matrix4().lookAt(pos, new THREE.Vector3(v[3], v[4], v[5]), UP);
  return { pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov: v[6] ?? 40 };
};
const tweak = (c: Cam, t?: Tweak): Cam => {
  if (!t) return c;
  const fw = fwdOf(c.q), right = new THREE.Vector3(1, 0, 0).applyQuaternion(c.q);
  if (t.back) c.pos.addScaledVector(fw, -t.back);
  if (t.up) c.pos.addScaledVector(UP, t.up);
  if (t.side) c.pos.addScaledVector(right, t.side);
  if (t.tilt) c.q.premultiply(new THREE.Quaternion().setFromAxisAngle(right, t.tilt));
  c.fov += t.fov ?? 0;
  return c;
};
/** computed framing: look at the union of the named actors from yaw/pitch, distance so they fill `fill` of the height.
 *  `on` frames the UNION: a fast mover in it (a passing car) drags the shot off the hero; list passers in subjects
 *  instead. drift (default 0.06): a slow push-in over the shot, so a standing subject never reads as a frozen frame
 *  (DRYRUN-2 row 15); 0 turns it off. */
const framed = (spec: NonNullable<CamSpec["frame"]>, f: number, u = 0): Cam => {
  const A = actorsAt(f, spec.on), fov = spec.fov ?? 40;
  const box = new THREE.Box3();
  for (const a of A) { box.expandByPoint(new THREE.Vector3(a.base[0] - a.r, a.base[1], a.base[2] - a.r)); box.expandByPoint(new THREE.Vector3(a.base[0] + a.r, a.top, a.base[2] + a.r)); }
  for (const id of spec.on ?? []) { const b = nodeBox(id, f); if (b) box.union(b); } // world nodes and props frame too
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1, 1, 1));
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  c.y += spec.lift ?? 0;
  const half = Math.max(s.y / 2, Math.max(s.x, s.z) / 2 / aspect()) / (spec.fill ?? 0.55);
  const d = half / Math.tan(THREE.MathUtils.degToRad(fov / 2)) + Math.max(s.x, s.z) / 2;
  const dir = new THREE.Vector3(Math.cos(spec.pitch) * Math.sin(spec.yaw), Math.sin(spec.pitch), Math.cos(spec.pitch) * Math.cos(spec.yaw));
  const pos = c.clone().addScaledVector(dir, d * (1 - (spec.drift ?? 0.06) * u)), m = new THREE.Matrix4().lookAt(pos, c, UP);
  return { pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov };
};
/** placed framing (brand shot notes): node `on` lands at screen spot `at` (0..1, y down) and fills `size` of the frame
 *  height, seen from yaw/pitch; drift pushes in slowly. scene_probe checks the spot and size (subjects at/size). */
const placed = (spec: NonNullable<CamSpec["place"]>, f: number, u = 0): Cam => {
  const b = nodeBox(spec.on, f) ?? new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1, 1, 1));
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), fov = spec.fov ?? 30, t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const dir = new THREE.Vector3(Math.cos(spec.pitch) * Math.sin(spec.yaw), Math.sin(spec.pitch), Math.cos(spec.pitch) * Math.cos(spec.yaw));
  const hgt = Math.max(s.y * Math.cos(spec.pitch) + Math.max(s.x, s.z) * Math.abs(Math.sin(spec.pitch)), 0.6 * Math.max(s.x, s.z));
  const d = (hgt / 2 / ((spec.size ?? 0.3) * t)) * (1 - (spec.drift ?? 0.05) * u);
  const pos = c.clone().addScaledVector(dir, d), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, c, UP));
  const [sx, sy] = spec.at ?? [0.5, 0.5], ax = Math.atan((2 * sx - 1) * t * aspect()), ay = Math.atan((1 - 2 * sy) * t);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ax)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ay));
  return { pos, q, fov };
};

// ---- fit: how far to dolly back so every actor in view is whole (computed once per shot) ----
const fitCache = new Map<string, number[]>();
const tmpCam = new THREE.PerspectiveCamera();
const insideAt = (c: Cam, back: number, f: number, margin: number) => {
  tmpCam.fov = c.fov; tmpCam.aspect = aspect(); tmpCam.near = 0.05; tmpCam.far = 1500;
  tmpCam.position.copy(c.pos).addScaledVector(fwdOf(c.q), -back); tmpCam.quaternion.copy(c.q);
  tmpCam.updateProjectionMatrix(); tmpCam.updateMatrixWorld();
  const R = new THREE.Vector3(1, 0, 0).applyQuaternion(c.q), lim = 1 - 2 * margin;
  // only actors in this beat's view count; a lone actor's close-up is the shot's own choice
  const inView = actorsAt(f).filter((a) => {
    const mid = new THREE.Vector3(a.base[0], (a.base[1] + a.top) / 2, a.base[2]).project(tmpCam);
    return mid.z <= 1 && Math.abs(mid.x) <= 1 && Math.abs(mid.y) <= 1;
  });
  if (inView.length < 2) return true;
  for (const a of inView) {
    for (const sx of [-1, 1]) for (const y of [a.base[1], a.top]) {
      const p = new THREE.Vector3(a.base[0], y, a.base[2]).addScaledVector(R, sx * a.r).project(tmpCam);
      if (p.z > 1 || Math.abs(p.x) > lim || Math.abs(p.y) > lim) return false;
    }
  }
  return true;
};
/** dolly-back curve of one shot: the need sampled every 3 frames, held for 12 frames either side and eased, so the
 *  camera eases out before a second actor arrives and back in after (no pumping, untouched where nobody is cut) */
const fitBack = (id: string, spec: CamSpec | undefined, raw: (f: number) => Cam, f: number) => {
  if (spec?.fit === false) return 0;
  const s = shotById(id);
  let curve = fitCache.get(id);
  if (!curve) {
    const o = typeof spec?.fit === "object" ? spec.fit : {}, margin = o.margin ?? 0.04, max = o.max ?? 1.2, need: number[] = [];
    for (let g = s.a; g < s.b; g += 3) {
      const c = raw(g);
      let b = 0;
      while (b < max && !insideAt(c, b, g, margin)) b += 0.1;
      need.push(Math.min(b, max));
    }
    const held = need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 4), i + 5)));
    curve = held.map((_, i) => { const w = held.slice(Math.max(0, i - 4), i + 5); return w.reduce((a, x) => a + x, 0) / w.length; });
    fitCache.set(id, curve);
  }
  const x = (f - s.a) / 3, i = Math.max(0, Math.min(curve.length - 1, Math.floor(x))), j = Math.min(curve.length - 1, i + 1), k = Math.max(0, Math.min(1, x - i));
  return curve[i] + (curve[j] - curve[i]) * k;
};

/** the framing of shot `id` at (fractional) frame f, clamped to the shot's own frames */
export const inShot = (id: string, f: number): Cam => {
  let s = shotById(id), g = Math.max(s.a, Math.min(s.b - 1, f));
  // match "first": the echo shot reuses the first shot's camera, frame for frame from its start (BRAND-HOOK.md)
  // when the echo runs longer than the first shot, the first shot's move is stretched over it, so the camera never
  // stops early and freezes (DRYRUN-4 row 13)
  if (s.cam?.match === "first") { const F = PLAN!.shots[0], k = Math.max(1, (s.b - s.a) / Math.max(1, F.b - F.a)); g = Math.min(F.b - 1, F.a + (g - s.a) / k); s = F; id = F.id; }
  const spec = s.cam, u = (x: number) => (x - s.a) / Math.max(1, s.b - s.a);
  const raw = (x: number) => tweak(spec?.look ? looked(spec.look, x, spec.ease) : spec?.keys ? keyed(spec.keys, x) : spec?.place ? placed(spec.place, x, u(x)) : framed(spec?.frame ?? { yaw: 0, pitch: 0.25 }, x, u(x)), spec?.tweak);
  const c = raw(g), back = fitBack(id, spec, raw, g);
  if (back > 0) c.pos.addScaledVector(fwdOf(c.q), -back);
  return c;
};
const mix = (A: Cam, B: Cam, k: number): Cam => ({ pos: A.pos.clone().lerp(B.pos, k), q: turn(A.q, B.q, k), fov: A.fov + (B.fov - A.fov) * k });
const yawed = (c: Cam, a: number): Cam => ({ ...c, q: c.q.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(UP, a)) });
const WHIP = 1.25;
/** push (ENGAGEMENT.md): over the last h frames A's lens closes to 0.55 of its fov, accelerating into the cut (a zoom,
 *  so the camera never moves into the set); B opens 8% wide and settles, so the cut lands inside one move */
const pushed = (c: Cam, k: number, settle = false): Cam => ({ ...c, fov: c.fov * (settle ? 1 + 0.08 * k * k : 1 - 0.45 * k * k) });

/** a glide whose straight camera path crosses a wall or a building would fly through it: it becomes a hard cut
 *  (DRYRUN-4 row 9). Computed once per transition; the page logs DS_CUT <frame> so render.mjs and scene_probe can
 *  write work/cuts.json for render_qa. */
const blockedMemo = new Map<number, boolean>();
export const glideBlocked = (t: { at: number; h: number; kind: string }) => {
  if (t.kind !== "glide") return false;
  let b = blockedMemo.get(t.at);
  if (b === undefined) {
    const A = inShot(shotAt(t.at - 1).id, t.at - t.h).pos, B = inShot(shotAt(t.at).id, t.at + t.h).pos, len = A.distanceTo(B);
    const ray = new THREE.Ray(A.clone(), B.clone().sub(A).normalize()), hit = new THREE.Vector3();
    b = len > 1e-3 && SOLIDS.some((box) => !box.containsPoint(A) && !box.containsPoint(B) && !!ray.intersectBox(box, hit) && A.distanceTo(hit) < len);
    blockedMemo.set(t.at, b);
    if (b) console.log(`DS_CUT ${t.at}`);
  }
  return b;
};
export const camAt = (f: number, ref = f): Cam => {
  let c = inShot(shotAt(ref).id, f);
  for (const t of transList()) {
    if (ref < t.at - t.h || ref >= t.at + t.h || t.kind === "cut" || t.kind === "match" || glideBlocked(t)) continue;
    const A = shotAt(t.at - 1).id, B = shotAt(t.at).id;
    if (t.kind === "glide") c = mix(inShot(A, t.at - t.h), inShot(B, t.at + t.h), glide((f - (t.at - t.h)) / (2 * t.h)));
    else if (t.kind === "push") c = ref < t.at ? pushed(inShot(A, f), (f - (t.at - t.h)) / t.h) : pushed(inShot(B, f), 1 - (f - t.at) / t.h, true);
    else if (ref < t.at) c = yawed(inShot(A, f), WHIP * ((f - (t.at - t.h)) / t.h) ** 3);
    else c = yawed(inShot(B, f), -WHIP * (1 - (f - t.at) / t.h) ** 3);
  }
  return c;
};
export const applyCam = (cam: THREE.PerspectiveCamera, c: Cam) => {
  cam.position.copy(c.pos); cam.quaternion.copy(c.q); cam.fov = c.fov; cam.near = 0.05; cam.far = 1500;
  cam.aspect = aspect(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
};
export const viewProj = (c: Cam, out = new THREE.Matrix4()) => {
  const k = new THREE.PerspectiveCamera(c.fov, aspect(), 0.05, 1500);
  applyCam(k, c);
  return out.multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse);
};
