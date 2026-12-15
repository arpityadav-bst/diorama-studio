// The world for one plan: one world-fixed low sun per mood with soft shadows, sky light, HDRI reflections, fog haze
// and the sky dome (the look's mood presets), around the plan's set, props, cast, animal, effects and marks.
// update(f, camera, scene) poses everything for frame f (a pure function of f) and returns the lens focus.
import * as THREE from "three";
import { CHAR, untone } from "../cast/shade";
import { NOINK } from "./layers";
import { MOODS } from "../looks/diorama/moods";
import { moodLook, PRESETS } from "../looks/diorama/presets";
import { buildGarden, GardenSpec } from "../looks/diorama/garden";
import { hdri } from "./assets";
import { Sky } from "./sky";
import { PLAN, smooth } from "./plan";
import { shotAt, transAt } from "./timeline";
import { camAt, applyCam } from "./camera";
import { Props } from "./props";
import { Effects } from "./fx";
import { Marks } from "./marks";
import { Cast } from "../cast/people";
import { Animal } from "../animal/rig";
import { buildSolids } from "../looks/sculpted/solids";
import { buildDecals } from "../world/product";
import { attachToNodes } from "../animal/attach";
import { buildWorld, WORLD } from "../world/build";
import { WorldSpec } from "../world/keys";
import { nodeBox, updateNodes } from "../world/registry";

export type Frame = { focus: number; cInf: number; mood: string; tilt: number; band: number };
export class World {
  root = new THREE.Group();
  private sun = new THREE.DirectionalLight("#fff3e0", 3);
  private hemi = new THREE.HemisphereLight("#dcecff", "#b49a78", 1);
  private lamp = new THREE.PointLight("#ffb36b", 0, 14, 1.6);
  private fog = new THREE.Fog("#cdbfa6", 30, 300);
  private envs: Partial<Record<string, THREE.Texture>> = {};
  /** read by the scene probe (core/scan.ts) */
  animal = new Animal(); sky = new Sky(); cast: Cast; fx: Effects; marks: Marks; props: Props;
  private sunDir = new THREE.Vector3();
  private worldUp: ((f: number, fps: number) => void) | null = null;
  constructor(gl: THREE.WebGLRenderer) {
    const ids = new Set(Object.keys(PLAN!.moods).map((m) => moodLook(m).hdri));
    if (!ids.size) ids.add(PRESETS.day.hdri);
    for (const id of ids) hdri(gl, id, (t) => { this.envs[id] = t; });
    const R = this.root;
    R.add(this.sky.group, this.hemi, this.sun, this.sun.target, this.lamp);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.radius = 3;
    if (PLAN!.set?.kind === "garden") buildGarden(R, PLAN!.set as unknown as GardenSpec);
    if (PLAN!.set?.kind === "world") this.worldUp = buildWorld(R, PLAN!.set as unknown as WorldSpec);
    this.props = new Props(R);
    buildSolids(R);
    buildDecals(); attachToNodes(R); // decals and attachments wait for their host node (glTF and solids land later)
    R.add(this.animal.root);
    this.cast = new Cast(R); this.fx = new Effects(R); this.marks = new Marks(R);
  }

  update(f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene): Frame {
    applyCam(cam, camAt(f));
    cam.layers.enable(NOINK);
    const mood = shotAt(f).mood, L = moodLook(mood);
    // the story first: the animal's pose gives the focus point
    this.worldUp?.(f, PLAN!.fps);
    this.props.update(f);
    updateNodes(f);
    this.animal.update(f);
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    let focusP = cam.position.clone().addScaledVector(fwd, 4);
    const h = this.animal.head();
    if (h) {
      const d = h.clone().sub(cam.position).dot(fwd), p = h.clone().project(cam);
      if (d > 0.3 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) focusP = h;
    } else for (const s of PLAN!.subjects ?? []) {
      // no animal: the lens focuses on the first hero subject in view (a ship, a building)
      const b = nodeBox(s.id, f), c = b?.getCenter(new THREE.Vector3()), p = c?.clone().project(cam);
      if (c && p && p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) { focusP = c; break; }
    }
    const dist = Math.max(0.3, focusP.clone().sub(cam.position).dot(fwd));
    // world-fixed sun per mood, shadow box around the subject
    this.sunDir.set(...L.sunDir).normalize();
    const sh = THREE.MathUtils.clamp(dist * 0.95, 3.5, 16), sd = 80 + 2 * sh;
    const tgt = cam.position.clone().addScaledVector(fwd, Math.min(dist, 12));
    this.sun.position.copy(tgt).addScaledVector(this.sunDir, sd); this.sun.target.position.copy(tgt);
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    const sc = this.sun.shadow.camera;
    sc.left = -sh; sc.right = sh; sc.top = sh; sc.bottom = -sh; sc.near = sd - 4 * sh - 30; sc.far = sd + 4 * sh + 30; sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0002; this.sun.shadow.normalBias = 0.012 * (sh / 6);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.lamp.intensity = (L.lamp ?? 0) * 9; this.lamp.position.copy(this.props.lampAt());
    const P = MOODS[L.card].card;
    CHAR.uCharTint.value.set(...P.charTint); CHAR.uCharShade.value = P.charShade; CHAR.uGrad.value = P.charGrad;
    CHAR.uBodyGrad.value = P.bodyGrad; CHAR.uSideTint.value.set(...P.sideTint);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    if (WORLD) { const [hn, hf] = WORLD.haze ?? [WORLD.size * 0.12, WORLD.size * 1.05]; this.fog.near = hn; this.fog.far = hf; } // haze to the horizon
    scene.fog = this.fog; scene.background = null;
    scene.environment = this.envs[L.hdri] ?? null; scene.environmentIntensity = L.envI;
    this.sky.update(L.skyKey, cam, this.sunDir);
    const su = (this.sky as unknown as { mat: THREE.ShaderMaterial }).mat.uniforms;
    L.skyC.forEach((c, i) => untone(c, su["c" + i].value));
    const light = Math.round(Math.atan2(-this.sunDir.y, this.sunDir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0))) / (Math.PI / 4)) * (Math.PI / 4);
    this.cast.update(f, cam, light, (c, ff) => this.props.reach(c, ff));
    this.fx.update(f, { hip: () => this.animal.hip(), box: (n, ff) => this.props.box(n, ff) });
    this.marks.update(f, cam);
    let cInf = dist < 2.2 ? 11 : dist < 4.5 ? 8 : 5;
    const tr = transAt(f);
    if (tr) cInf *= 1 - 0.5 * Math.sin(Math.PI * smooth((f - (tr.at - tr.h)) / (2 * tr.h)));
    // tilt-shift on high wides (STYLE): grows as the camera looks down and the subject is far
    const down = -fwd.y, tilt = WORLD && WORLD.tilt !== false ? WORLD.tilt * smooth((down - 0.28) / 0.3) * smooth((dist - 4) / 6) : 0;
    const band = focusP.clone().project(cam).y * 0.5 + 0.5;
    return { focus: dist, cInf, mood, tilt, band: Math.max(0.2, Math.min(0.8, band)) };
  }
}
