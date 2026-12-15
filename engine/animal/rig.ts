// The rigged animal (plan.animal: file, kind = rig profile, scale, coat tint). planner.ts says where it is and which
// clips play; this file poses it. Base clips blend with weights that sum to 1; Turn and Look are additive one-frame
// poses (frame 1 = reference) for turns and chin-down beats; curls, the get-up lead and the closed mouth are the
// authored poses in clips.ts. Coat texture warmed by the tint; plum ink hull.
// Sit and lie clips move the body back over the hind paws: the body is slid forward by most of that shift, so the
// rump stays inside walls (LESSONS 11). head() and hip() give bone positions for focus and effects.
import * as THREE from "three";
import { glb } from "../core/load";
import { PLAN, vfile, lerpKey } from "../core/plan";
import { animalVisible } from "../core/actors";
import { inkMaterial } from "../cast/inkhull";
import { animalPose, profile, clipRig, Layer } from "./planner";
import { applyCurl, applyCalm, applyLead } from "./clips";
import { attachToAnimal } from "./attach";

type Clip = { a: THREE.AnimationAction; t0: number; t1: number };
export class Animal {
  root = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private clips: Record<string, Clip> = {};
  private add: Record<string, THREE.AnimationAction> = {};
  private layer: Record<string, Clip> = {};
  private bones: Record<string, THREE.Object3D | null> = {};
  private all = new Map<string, THREE.Object3D>();
  /** the body mesh (the scene probe reads its skinned vertices) */
  skin: THREE.SkinnedMesh | null = null;
  private rest = new Map<string, THREE.Quaternion>();
  constructor() {
    this.root.visible = false;
    const A = PLAN?.animal;
    if (!A) return;
    const P = profile();
    this.root.scale.setScalar(A.scale);
    glb(vfile(A.file), (g) => {
      let big: THREE.SkinnedMesh | null = null;
      g.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.map && A.tint) { mat.color.set(A.tint); mat.metalness = 0; mat.roughness = Math.max(mat.roughness, 0.85); }
        if (m.isSkinnedMesh && (!big || m.geometry.attributes.position.count > big.geometry.attributes.position.count)) big = m;
      });
      if (big) {
        this.skin = big;
        const sk = big as THREE.SkinnedMesh, hull = new THREE.SkinnedMesh(sk.geometry, inkMaterial(A.ink ?? 2.4, undefined, PLAN!.width, PLAN!.height));
        hull.bind(sk.skeleton, sk.bindMatrix); hull.frustumCulled = false; hull.castShadow = false;
        hull.position.copy(sk.position); hull.quaternion.copy(sk.quaternion); hull.scale.copy(sk.scale);
        sk.parent!.add(hull);
      }
      this.root.add(g.scene);
      for (const [k, n] of Object.entries(P.bones)) this.bones[k] = g.scene.getObjectByName(n) ?? null;
      g.scene.traverse((o) => { if ((o as THREE.Bone).isBone) { this.all.set(o.name, o); this.rest.set(o.name, o.quaternion.clone()); } });
      const mixer = new THREE.AnimationMixer(g.scene), byName = new Map(g.animations.map((c) => [c.name, c]));
      for (const n of P.base) {
        const c = byName.get(n);
        if (!c) { console.error("animal: no clip", n); continue; }
        const a = mixer.clipAction(c); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); a.setEffectiveWeight(0);
        this.clips[n] = { a, t0: Math.min(...c.tracks.map((t) => t.times[0])), t1: c.duration };
      }
      const pose = (src: string, k: number, name: string) => {
        const c = byName.get(src);
        if (!c) return;
        const ref = THREE.AnimationUtils.subclip(c, src + "_ref", 0.5, 1.5, 30), p = THREE.AnimationUtils.subclip(c, name, k - 0.5, k + 0.5, 30);
        THREE.AnimationUtils.makeClipAdditive(p, 0, ref, 30);
        p.duration = 1;
        const a = mixer.clipAction(p); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); a.setEffectiveWeight(0); a.time = 0;
        this.add[name] = a;
      };
      if (P.look) pose(P.look.src, P.look.down, "lookD");
      if (P.turn) { pose(P.turn.src, P.turn.left, "turnL"); pose(P.turn.src, P.turn.right, "turnR"); }
      // whole additive clips (a Look over a sit keeps the sit: DRYRUN-2 row 16), reference = the clip's own first key.
      // The clip is its own reference: a separate subclip drops tracks with no key in its window, and three leaves
      // those tracks absolute, which then add a whole pose on top (the dog flew off in the first probe).
      for (const n of P.layers ?? []) {
        const c = byName.get(n);
        if (!c) continue;
        const full = c.clone(), t0 = Math.min(...full.tracks.map((t) => t.times[0])); full.name = n + "_layer";
        THREE.AnimationUtils.makeClipAdditive(full, Math.round(t0 * 30), full, 30);
        const a = mixer.clipAction(full); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); a.setEffectiveWeight(0);
        this.layer[n] = { a, t0: Math.min(...full.tracks.map((t) => t.times[0])), t1: full.duration };
      }
      this.mixer = mixer;
      attachToAnimal(this.all, this.skin, this.root);
    });
  }
  private time(c: Clip, l: Layer) {
    const P = (c.t1 - c.t0) * 30;
    const k = l.mode === "norm" ? l.t * P : l.mode === "loop" ? ((((l.t - 1) % P) + P) % P) : Math.max(0, Math.min(P - 0.01, l.t - 1));
    return c.t0 + k / 30;
  }
  /** pose for frame f */
  update(f: number) {
    const p = this.mixer ? animalPose(f) : null;
    this.root.visible = !!p && animalVisible(f);
    if (!p || !this.mixer) return;
    const P = profile(), A = PLAN!.animal!, S = A.scale;
    this.root.position.copy(p.pos);
    this.root.rotation.set(0, p.yaw, 0);
    const w: Record<string, { t: number; w: number }> = {};
    const sum = p.base.reduce((s, l) => s + l.w, 0) || 1;
    for (const l of p.base) {
      const c = this.clips[l.clip];
      if (!c) continue;
      const t = this.time(c, l), o = w[l.clip];
      if (!o || l.w > o.w) w[l.clip] = { t, w: (o?.w ?? 0) + l.w / sum }; else o.w += l.w / sum;
    }
    for (const n of Object.keys(this.clips)) {
      const c = this.clips[n], s = w[n];
      c.a.setEffectiveWeight(s ? s.w : 0);
      if (s) c.a.time = s.t;
    }
    const turn = Math.max(-1, Math.min(1, p.turn)), curl = p.curl;
    const set = (n: string, x: number) => { const a = this.add[n]; if (a) { a.setEffectiveWeight(Math.max(0, x)); a.time = 0; } };
    set("turnL", turn); set("turnR", -turn); set("lookD", curl ? 0 : 0.8 * p.chin);
    for (const [n, c] of Object.entries(this.layer)) {
      const L = p.layer?.clip === n ? p.layer : null;
      c.a.setEffectiveWeight(L ? L.w : 0);
      if (L) c.a.time = this.time(c, { clip: n, t: L.t, w: L.w, mode: "frame" });
    }
    this.mixer.update(0);
    // authored poses on top of the clips (clips.ts): curl ball, get-up head lead, closed mouth
    const CR = clipRig();
    this.root.updateMatrixWorld(true);
    applyCurl(CR, this.all, this.root, curl, f);
    applyLead(this.all, this.root, p.lead);
    applyCalm(CR, this.all, this.rest, p.calm);
    const { pelvis, chest, head } = this.bones;
    if (pelvis && chest) {
      this.root.updateMatrixWorld(true);
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), a = pelvis.getWorldPosition(new THREE.Vector3()), b = chest.getWorldPosition(new THREE.Vector3());
      const along = (((a.x + b.x) / 2 - p.pos.x) * fx + ((a.z + b.z) / 2 - p.pos.z) * fz) / S;
      const d = Math.min(0, along - P.midStand) * P.centre * S;
      this.root.position.x -= fx * d; this.root.position.z -= fz * d;
    }
    // curls: a long animal is slid part-way so its head sits on the planned head spot (plan.animal.head keys)
    if (curl && head && A.head?.length) {
      this.root.updateMatrixWorld(true);
      const h = head.getWorldPosition(new THREE.Vector3()), v = lerpKey(A.head, f), k = P.headPull * Math.abs(curl);
      this.root.position.x += (v[0] - h.x) * k; this.root.position.z += (v[2] - h.z) * k;
    }
    this.root.updateMatrixWorld(true);
  }
  head() { return this.root.visible && this.bones.head ? this.bones.head.getWorldPosition(new THREE.Vector3()) : null; }
  hip() { return this.root.visible && this.bones.pelvis ? this.bones.pelvis.getWorldPosition(new THREE.Vector3()) : null; }
}
