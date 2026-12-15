// Every creature in plan.creatures, drawn with instancing: one InstancedMesh per body part per species, sized for the
// group; each frame the rig (rig.ts) solves every visible member and writes its part matrices, with a stable per-member
// tint so no two look cloned. Each creature is a world node by its id (the group's box: camera framing, focus,
// subjects) and each member by `<id>:<k>`, so `cam.frame.on: ["emus:3"]` follows one bird. scan() feeds the probe.
import * as THREE from "three";
import { PLAN, inSpans } from "../core/plan";
import { AUTO, NODES, register } from "../world/registry";
import { specOf, presetName, Spec } from "./spec";
import { buildTrack, chan, CH, CreatureSpec, Track, actAt } from "./track";
import { plantFeet, Feet, footAt } from "./feet";
import { legCount } from "./gait";
import { solve, Out } from "./rig";
import { chainW } from "./rig2";
import { bodyGeo, boneGeo, knotGeo, segGeo, col } from "./coat";
import { headGeo } from "./head";
import { inkMaterial } from "../cast/inkhull";
import { eyeGeo, footGeo, wingGeo, finGeo, handGeo, abdomenGeo, tailBitGeo } from "./parts";

type Part = { name: string; per: number; geo: THREE.BufferGeometry; mat: THREE.Material; shade?: boolean };
type Herd = { C: CreatureSpec; S: Spec; T: Track; F: Feet; parts: Part[]; meshes: Record<string, THREE.InstancedMesh>; scratch: Out };
const hh = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

const ribbonMat = (rough: number) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide });
  // feather and hair ribbons keep their root normal on both faces (lit the same from either side)
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")); };
  m.customProgramCacheKey = () => "creatureRibbon" + rough;
  return m;
};
/** the part list for a spec: name, copies per member, geometry and material */
const layout = (S: Spec): Part[] => {
  const rough = S.coat.kind === "shell" ? 0.35 : S.coat.kind === "scale" ? 0.5 : 0.88, coatM = ribbonMat(rough), solidM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough }), skinM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const eyeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12 }), nl = legCount(S), P: Part[] = [];
  const legC = S.arch === "bird" ? S.skin : S.upright ? S.coat.belly : S.coat.base, legC2 = S.arch === "bird" ? S.skin : S.upright ? S.coat.belly : S.coat.tip;
  const add = (name: string, per: number, geo: THREE.BufferGeometry, mat: THREE.Material, shade = true) => { if (per > 0) P.push({ name, per, geo, mat, shade }); };
  if (S.arch !== "swimmer" && S.arch !== "serpent") add("body", 1, bodyGeo(S), coatM, S.coat.kind !== "shaggy");
  if (S.abdomen) add("abdomen", 1, abdomenGeo(S), coatM);
  add("head", 1, headGeo(S), coatM); add("eye", S.eye.size > 0 ? 2 : 0, eyeGeo(S.eye.color), eyeM);
  if (S.neck) { add("neckSeg", S.neck.segs, segGeo(S, true, chainW(S, "neck").t), solidM); add("neckKnot", S.neck.segs, knotGeo(S.coat.base), solidM); }
  if (nl) {
    // a mammal's upper leg is a muscle cone that grows out of the body (wide at the hip), a bird's a feathered thigh
    add("legU", nl, boneGeo(S.arch === "bird" ? S.coat.base : S.coat.base, legC, S.legs[0]?.fix === "last" ? 0.45 : 0.85), solidM);
    add("legM", nl, boneGeo(legC, legC2, 0.85), skinM); add("legL", nl, boneGeo(legC2, legC2, 0.85), skinM);
    add("knot", nl * 2, knotGeo(legC), skinM);
    for (let i = 0; i < S.legs.length; i++) add("foot" + i, 2, footGeo(S, S.legs[i]), skinM);
  }
  if (S.arms) { const ac = S.upright ? S.coat.base : S.coat.base; add("armU", 2, boneGeo(ac, ac), solidM); add("armL", 2, boneGeo(ac, ac), solidM); add("armKnot", 2, knotGeo(ac), solidM); add("hand", 2, handGeo(S), skinM); }
  if (S.tail) { if (/fan|puff|curl/.test(S.tail.kind)) add("tailBit", 1, tailBitGeo(S), coatM); else { add("tailSeg", S.tail.segs, segGeo(S, false, chainW(S, "tail").t), solidM); add("tailKnot", S.tail.segs, knotGeo(S.tail.kind === "tuft" ? S.coat.tip : S.coat.base), solidM); } }
  if (S.wings) { add("wingIn", 2, wingGeo(S, false), coatM); add("wingOut", 2, wingGeo(S, true), coatM); }
  if (S.arch === "swimmer" || S.arch === "serpent") { add("spineSeg", S.body.segs, segGeo(S), solidM); add("spineKnot", S.body.segs, knotGeo(S.coat.base), solidM); }
  if (S.fins) { add("finTail", 1, finGeo(S, "tail"), ribbonMat(0.6)); add("finDorsal", S.fins.dorsal > 0 ? 1 : 0, finGeo(S, "dorsal"), ribbonMat(0.6)); add("finPec", 2, finGeo(S, "pectoral"), ribbonMat(0.6)); }
  return P;
};

export class Creatures {
  root = new THREE.Group();
  herds: Herd[] = [];
  constructor(parent: THREE.Object3D, camPos: (f: number) => THREE.Vector3) {
    parent.add(this.root);
    const list = ((PLAN as unknown as { creatures?: CreatureSpec[] }).creatures ?? []), N = PLAN!.frames, fps = PLAN!.fps;
    for (const C of list) {
      const s0 = specOf(C.species).size, S = specOf(C.species, { size: s0 * (C.scale ?? 1), coat: C.colors ?? {} });
      const T = buildTrack({ ...C, scale: 1 }, S, N, fps, camPos), F = plantFeet(S, T, fps), parts = layout(S), meshes: Herd["meshes"] = {}, scratch: Out = {};
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geo, p.mat, T.n * p.per);
        im.castShadow = true; im.receiveShadow = !!p.shade; im.frustumCulled = false; im.count = 0; im.name = `creature_${C.id}_${p.name}`;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1));
        meshes[p.name] = im; this.root.add(im);
        // the ink outline where the look draws one (diorama) or the plan asks for it (`ink`, pixels): an inverted hull
        // sharing the part's instance matrices
        const px = C.ink ?? (PLAN!.look === "diorama" ? 2 : 0);
        if (px > 0 && p.name !== "eye") { const ink = new THREE.InstancedMesh(p.geo, inkMaterial(px, undefined, PLAN!.width, PLAN!.height), T.n * p.per); ink.instanceMatrix = im.instanceMatrix; ink.frustumCulled = false; ink.count = 0; ink.name = im.name + "_ink"; meshes[p.name + "~ink"] = ink; this.root.add(ink); }
        const base = p.name.replace(/\d+$/, ""); // feet of each leg pair write into one shared scratch list
        scratch[p.name] = Array.from({ length: p.per }, () => new THREE.Matrix4());
        if (base === "foot") { scratch.foot ??= []; scratch.foot.push(...scratch[p.name]); }
      }
      const H: Herd = { C, S, T, F, parts, meshes, scratch };
      this.herds.push(H);
      this.registerNodes(H);
    }
  }
  /** member k's box at frame f (world), from the track (no scene needed) */
  private memberBox(H: Herd, k: number, f: number) {
    const S = H.S, x = chan(H.T, k, CH.x, f), y = chan(H.T, k, CH.y, f), z = chan(H.T, k, CH.z, f);
    const land = S.arch !== "swimmer" && S.arch !== "serpent" && S.arch !== "crawler", hgt = land ? S.size : Math.max(S.body.h, S.size * 0.12), l = land ? Math.max(S.body.len * 1.4, S.size * 0.6) : S.size;
    return new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y + (land ? hgt / 2 : 0), z), new THREE.Vector3(l, hgt, l));
  }
  private visible(H: Herd, f: number) { return !H.C.vis || inSpans(H.C.vis, f); }
  private registerNodes(H: Herd) {
    const mk = (id: string, box: (f: number) => THREE.Box3 | null) => {
      const o = new THREE.Object3D(); o.name = id; register(id, o); const n = NODES.get(id)!;
      n.box.set(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
      n.dyn = (f) => { const b = box(f) ?? new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, -999, 0), new THREE.Vector3(1e-3, 1e-3, 1e-3)); return new THREE.Matrix4().compose(b.getCenter(new THREE.Vector3()), new THREE.Quaternion(), b.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-3, 1e-3, 1e-3))); };
      if (H.C.vis) AUTO[id] = { vis: H.C.vis };
    };
    mk(H.C.id, (f) => { const b = new THREE.Box3(); for (let k = 0; k < H.T.n; k++) b.union(this.memberBox(H, k, f)); return b; });
    for (let k = 0; k < H.T.n; k++) mk(`${H.C.id}:${k}`, (f) => this.memberBox(H, k, f));
  }
  /** pose every visible member for frame f */
  update(f: number, camPos: THREE.Vector3) {
    const c = new THREE.Color();
    for (const H of this.herds) {
      const on = this.visible(H, f), A = actAt(H.C, f), lookP = A.at === "camera" ? camPos : A.at ? new THREE.Vector3(...A.at) : undefined;
      for (const p of H.parts) { H.meshes[p.name].count = on ? H.T.n * p.per : 0; const ink = H.meshes[p.name + "~ink"]; if (ink) ink.count = H.meshes[p.name].count; }
      if (!on) continue;
      for (let k = 0; k < H.T.n; k++) {
        solve(H.S, H.T, H.F, k, f, H.scratch, lookP);
        const t = hh(k, (H.C.seed ?? 7) + 3), dark = 0.84 + 0.26 * hh(k, (H.C.seed ?? 7) + 5);
        c.setRGB(dark * (1 + 0.08 * (t - 0.5)), dark, dark * (1 - 0.08 * (t - 0.5)));
        for (const p of H.parts) {
          const im = H.meshes[p.name], M = H.scratch[p.name];
          for (let j = 0; j < p.per; j++) { im.setMatrixAt(k * p.per + j, M[j]); im.setColorAt(k * p.per + j, p.name === "eye" ? col("#ffffff") : c); }
        }
      }
      for (const p of H.parts) { const im = H.meshes[p.name]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    }
  }
  /** the probe's creature line: per herd, members in view (up to 40) with feet, leg measures, head and body; the
   *  closest two members of any herd (pass-through) and any member inside a solid's footprint */
  scan(f: number, cam: THREE.PerspectiveCamera) {
    const out: unknown[] = [], v = new THREE.Vector3();
    for (const H of this.herds) {
      if (!this.visible(H, f)) continue;
      const mem: unknown[] = [], scratch: Out = {}; for (const k of Object.keys(H.scratch)) scratch[k] = H.scratch[k].map(() => new THREE.Matrix4());
      let minD = Infinity;
      for (let k = 0; k < H.T.n; k++) for (let j = k + 1; j < H.T.n; j++) minD = Math.min(minD, Math.hypot(chan(H.T, k, CH.x, f) - chan(H.T, j, CH.x, f), chan(H.T, k, CH.z, f) - chan(H.T, j, CH.z, f), chan(H.T, k, CH.y, f) - chan(H.T, j, CH.y, f)));
      for (let k = 0; k < H.T.n && mem.length < 40; k++) {
        const b = this.memberBox(H, k, f); v.copy(b.getCenter(new THREE.Vector3())).project(cam);
        if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue;
        const m = solve(H.S, H.T, H.F, k, f, scratch), feet = Array.from({ length: legCount(H.S) }, (_, i) => footAt(H.F, k, i, f).map((q) => Math.round(q * 1000) / 1000));
        const r = (p: THREE.Vector3) => [p.x, p.y, p.z].map((q) => Math.round(q * 1000) / 1000);
        mem.push({ k, feet, st: Math.round(m.stretch * 1000) / 1000, ang: Math.round(m.minAngle), head: r(m.head), body: r(m.body) });
      }
      out.push({ id: H.C.id, sp: H.S.name, arch: H.S.arch, size: H.S.size, real: H.S.real, rad: H.T.rad, minD: Math.round(minD * 1000) / 1000, mem });
    }
    return out;
  }
}
export { presetName };
