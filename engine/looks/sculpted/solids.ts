// Code-built solid props for the sculpted look (plan.solids). Each entry places one GLB built by build.mjs from a
// sculta source: the video's own (glb "props/sculpted/<name>.glb", from <video>/sculta/<name>.sculta) or a shared one
// (glb "<name>", from looks/sculpted/sculta/), the whole assembly or one named part, at a spot, a turn and a scale.
// With an `id` a solid is a node like any other (DRYRUN-3 rows 7, 8): plan.anim turns it (axes r, p, k), cam.frame and
// cam.place frame it, scene_probe holds it as a subject. sculta bakes each part's vertices with its node at the origin,
// so a part is re-centred on its axle (`pivot` in source coordinates, else its own origin when it is modelled around
// it, else its box centre): it spins about its own axle and keeps the weathered wear shader while it moves.
// Surfaces get the weathering shader (wear.ts) by part-name prefix, keeping the colour written in the sculta source:
//   wood_ = weathered wood, st_ = galvanised steel, body_ = worn paint, stone_ = stone, glass_ = glass, lamp_ = lit lens,
//   anything else = a plain rough surface in its own colour.
import * as THREE from "three";
import { glb } from "../../core/load";
import { PLAN, vfile } from "../../core/plan";
import { W, addEdge, worn } from "./wear";
import { register } from "../../world/registry";

const wearFor = (name: string, col: string): THREE.Material => {
  if (name.startsWith("wood_")) return W.wood(col, 0.2);
  if (name.startsWith("st_")) return W.galv(0.2);
  if (name.startsWith("body_")) return W.paint(col, 0.2);
  if (name.startsWith("stone_")) return W.stone();
  if (name.startsWith("glass_")) return new THREE.MeshPhysicalMaterial({ color: "#c8d4d8", roughness: 0.08, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.5 });
  if (name.startsWith("lamp_")) return new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6 });
  return worn({ color: col, rough: 0.9, wear: 0, rust: 0, scratch: 0, dust: 0.4, mud: 0.2 });
};

export const buildSolids = (root: THREE.Object3D) => {
  for (const s of PLAN?.solids ?? []) {
    glb(vfile(s.glb.includes("/") ? s.glb : `user/sculpted/${s.glb}.glb`), (g) => {
      const src = s.part ? g.scene.getObjectByName(s.part) : g.scene;
      if (!src) { console.error("solids: no part", s.part, "in", s.glb); return; }
      const obj = src.clone(true);
      obj.traverse((o) => { o.visible = true; }); // the loaded scene is shared: a props.hide elsewhere must not hide this copy (row 11)
      if (s.part) obj.position.set(0, obj.position.y, 0);
      obj.updateMatrixWorld(true);
      // the turning axle: `pivot`, else the part's own origin when the part is modelled around it (a gear with a long
      // hand has an off-centre box, and spinning it about the box centre wobbles), else the box centre (a part baked
      // in place)
      const bb = new THREE.Box3().setFromObject(obj), c = s.pivot ? new THREE.Vector3(...s.pivot) : bb.getCenter(new THREE.Vector3());
      if (!s.pivot && bb.min.x < 0 && bb.max.x > 0 && bb.min.z < 0 && bb.max.z > 0) { c.x = obj.position.x; c.z = obj.position.z; }
      if (s.id) obj.position.sub(c); // the part now turns about its own centre
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const name = (m.name || m.parent?.name || "").toLowerCase(), col = "#" + ((m.material as THREE.MeshStandardMaterial).color?.getHexString() ?? "888888");
        m.geometry = addEdge(m.geometry);
        m.material = wearFor(name, s.color ?? col);
        m.castShadow = true; m.receiveShadow = true;
      });
      const holder = new THREE.Group();
      holder.add(obj);
      holder.rotation.y = s.yaw ?? 0; holder.scale.setScalar(s.scale ?? 1);
      holder.position.set(...s.at);
      if (s.id) holder.position.add(c.clone().applyEuler(holder.rotation).multiplyScalar(s.scale ?? 1));
      root.add(holder);
      if (s.id) { holder.name = s.id; register(s.id, holder); }
    });
  }
};
