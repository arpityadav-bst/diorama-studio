// Props attached to something that moves (DRYRUN-2 row 18): plan.attach [{ id, to, bone, kind, file, at, yaw, scale,
// color }]. `to` is "animal" (riding one of its bones, default the chest), or any registered node id (a prop, a car).
//   kind "harness": a guide-dog harness sized from the animal's own chest (a band behind the front legs, a strap over
//                   the back and a rigid U handle rising up and back); its handle grip is the node <id>_handle, which a
//                   cast member holds with `hold: "<id>_handle"`.
//   file "<glb>":   any model, at / yaw / scale in the host's own units.
// Each attachment is a registered node (frameable, a subject, holdable). Everything is in animal space at rest
// (up +y, forward +z), so it does not depend on the rig's bone axes.
import * as THREE from "three";
import { glb } from "../core/load";
import { PLAN, vfile, AttachSpec } from "../core/plan";
import { animalPathAt } from "../core/actors";
import { registerChild, registerDyn, NODES } from "../world/registry";
import { surface } from "../world/mats";

const harness = (A: AttachSpec, w: number, h: number) => {
  const g = new THREE.Group(), band = surface("plain:" + (A.color ?? "#2f2a26"), undefined, { rough: 0.6 }), bar = surface("plain:" + "#ece6d6", undefined, { rough: 0.35, metal: 0.1 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 10, 40), band);
  ring.scale.set(w * 0.56, h * 0.56, 1); ring.name = `${A.id}_band`; g.add(ring);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 0.025, 0.26), band);
  strap.position.set(0, h * 0.55, -0.1); strap.name = `${A.id}_strap`; g.add(strap);
  // the U handle: two posts from the band top, leaning back, joined by the grip
  const top = new THREE.Vector3(0, h * 0.56 + 0.38, -0.2), pts = (s: number) => new THREE.CatmullRomCurve3([new THREE.Vector3(s * w * 0.18, h * 0.52, 0.02), new THREE.Vector3(s * w * 0.17, h * 0.56 + 0.2, -0.08), new THREE.Vector3(s * w * 0.16, top.y, top.z)]);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.TubeGeometry(pts(s), 12, 0.018, 8), bar); m.name = `${A.id}_post`; g.add(m); }
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, w * 0.36, 12).rotateZ(Math.PI / 2), band);
  grip.position.copy(top); grip.name = `${A.id}_grip`; g.add(grip);
  const handle = new THREE.Object3D(); handle.position.copy(top); handle.name = `${A.id}_handle`; g.add(handle);
  g.traverse((o) => { o.castShadow = true; });
  return { g, handle };
};

/** the animal's chest girth at rest, in animal units: skinned vertices within 8 cm of the chest bone along +z */
const girth = (skin: THREE.SkinnedMesh, root: THREE.Object3D, c: THREE.Vector3) => {
  const pos = skin.geometry.attributes.position, inv = root.matrixWorld.clone().invert(), v = new THREE.Vector3();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.count; i += 3) {
    skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld).applyMatrix4(inv);
    if (Math.abs(v.z - c.z) > 0.08) continue;
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  return x1 > x0 ? { w: x1 - x0, h: y1 - y0, cy: (y0 + y1) / 2 } : { w: 0.3, h: 0.35, cy: c.y };
};

/** called by the animal once its model has loaded: bones by name, the body mesh and the root (scaled) */
export const attachToAnimal = (bones: Map<string, THREE.Object3D>, skin: THREE.SkinnedMesh | null, root: THREE.Object3D) => {
  const A = PLAN?.animal;
  for (const S of (PLAN?.attach ?? []).filter((x) => x.to === "animal")) {
    const bone = bones.get(S.bone ?? "spine03");
    if (!bone || !A) { console.error("attach: no bone", S.bone); continue; }
    root.updateMatrixWorld(true);
    const c = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert()); // animal units
    const G = skin ? girth(skin, root, c) : { w: 0.3, h: 0.35, cy: c.y };
    const holder = new THREE.Group(); holder.name = S.id;
    if (S.kind === "harness") { const { g, handle } = harness(S, G.w, G.h); holder.add(g); handle.name = `${S.id}_handle`; }
    else if (S.file) glb(vfile(S.file), (m) => holder.add(m.scene.clone(true)));
    // holder in animal space at the chest centre, then re-parented to the bone keeping that rest placement
    holder.position.set(S.at?.[0] ?? 0, (S.at?.[1] ?? 0) + G.cy, (S.at?.[2] ?? 0) + c.z);
    holder.rotation.y = ((S.yaw ?? 0) * Math.PI) / 180; holder.scale.setScalar(S.scale ?? 1);
    root.add(holder); holder.updateMatrixWorld(true); bone.attach(holder);
    const local = root.matrixWorld.clone().invert().multiply(holder.matrixWorld);
    const dyn = (off: THREE.Matrix4) => (f: number) => {
      const p = animalPathAt(f);
      if (!p) return null;
      return new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(A.scale, A.scale, A.scale)).multiply(off);
    };
    registerDyn(S.id, holder, dyn(local));
    const h = holder.getObjectByName(`${S.id}_handle`);
    if (h) registerDyn(`${S.id}_handle`, h, dyn(local.clone().multiply(new THREE.Matrix4().makeTranslation(h.position.x, h.position.y, h.position.z))));
  }
};
/** attachments to registered nodes (props, cars): ride the node */
export const attachToNodes = (root: THREE.Object3D) => {
  for (const S of (PLAN?.attach ?? []).filter((x) => x.to !== "animal")) {
    const place = (tries: number) => {
      const host = NODES.get(S.to);
      if (!host) { if (tries < 200) setTimeout(() => place(tries + 1), 50); return; }
      const holder = new THREE.Group(); holder.name = S.id;
      if (S.file) glb(vfile(S.file), (m) => holder.add(m.scene.clone(true)));
      holder.position.set(...(S.at ?? [0, 0, 0])); holder.rotation.y = ((S.yaw ?? 0) * Math.PI) / 180; holder.scale.setScalar(S.scale ?? 1);
      host.obj.add(holder); registerChild(S.id, holder, S.to);
    };
    place(0); void root;
  }
};
