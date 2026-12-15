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
import { seatAll } from "../world/seat";
import { allLoaded } from "./load";
import { cInfAt, keyDir, light as lightOf, tilt as tiltOf } from "./polish";
import { actorsAt } from "./actors";
import { Creatures } from "../creature/herd";

export type Frame = { focus: number; cInf: number; mood: string; tilt: number; band: number };
/** where a focus target is at frame f: a plan node's box centre, or a person's chest (`cast:<id>`) */
const focusAt = (k: string, f: number): THREE.Vector3 | null => {
  if (k.startsWith("cast:")) { const a = actorsAt(f).find((x) => x.id === k.slice(5)); return a ? new THREE.Vector3(a.base[0], a.base[1] + 0.85 * (a.top - a.base[1]), a.base[2]) : null; }
  return nodeBox(k, f)?.getCenter(new THREE.Vector3()) ?? null;
};

export class World {
  root = new THREE.Group();
  private sun = new THREE.DirectionalLight("#fff3e0", 3);
  private hemi = new THREE.HemisphereLight("#dcecff", "#b49a78", 1);
  private lamp = new THREE.PointLight("#ffb36b", 0, 14, 1.6);
  private fog = new THREE.Fog("#cdbfa6", 30, 300);
  private envs: Partial<Record<string, THREE.Texture>> = {};
  /** read by the scene probe (core/scan.ts) */
  animal = new Animal(); sky = new Sky(); cast: Cast; creatures: Creatures; fx: Effects; marks: Marks; props: Props;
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
    // creatures after the set: their tracks read the ground and steer round its walls and things (engine/creature)
    const tmp = new THREE.PerspectiveCamera(); this.creatures = new Creatures(R, (f) => { applyCam(tmp, camAt(f)); return tmp.position.clone(); });
    this.cast = new Cast(R); this.fx = new Effects(R); this.marks = new Marks(R);
  }

  /** the light rig as built, for the probe's DPOST line (checks/polish_rules.mjs) */
  rig() {
    const moods = Object.keys(PLAN!.moods), el = (m: string) => { const L = moodLook(m), places = [...new Set(PLAN!.shots.filter((s) => s.mood === m).map((s) => s.place))];
      return places.map((p) => Math.round((Math.asin(new THREE.Vector3(...keyDir(m, p, L.sunDir, true)).normalize().y) * 1800) / Math.PI) / 10); };
    return { shadowMap: this.sun.shadow.mapSize.x, shadowRadius: this.sun.shadow.radius, castShadow: this.sun.castShadow, fog: !!this.fog,
      moods: Object.fromEntries(moods.map((m) => { const L = lightOf(moodLook(m)); return [m, { sunEl: el(m), hemiI: L.hemiI, envI: L.envI, fogFar: L.fogFar }]; })) };
  }

  /** the shot's focus target (LESSONS 62): the nearest hero subject, engage hero or person in view at the shot's
   *  middle frame, so every subject kind gets the focus pull and the pick never flips inside a shot */
  private focusKeys = new Map<string, string | null>();
  focusNow: string | null = null; // this frame's focus target (the probe logs its screen box for render_qa's sharpness check)
  focusKey(shot: { id: string; a: number; b: number; cam?: { frame?: { on?: string[] } } }, cam: THREE.PerspectiveCamera) {
    if (this.focusKeys.has(shot.id)) return this.focusKeys.get(shot.id)!;
    const fm = Math.round((shot.a + shot.b) / 2), c = cam.clone(); applyCam(c, camAt(fm)); c.updateMatrixWorld(); c.updateProjectionMatrix();
    const fwd = new THREE.Vector3(); c.getWorldDirection(fwd);
    const inView = (p: THREE.Vector3) => { const q = p.clone().project(c); return q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && p.clone().sub(c.position).dot(fwd) > 0.1; };
    const ids = [...(PLAN!.subjects ?? []).map((s) => s.id), (PLAN as { engage?: { hero?: string } }).engage?.hero].filter((x): x is string => !!x);
    // the shot's own subject first (its framing list, cam.frame.on: what the shot is about), then heroes and people:
    // the nearest person or hero in a shot about something else put the lens on the wrong plane (LESSONS 73)
    const on = (shot.cam?.frame?.on ?? []).map((k) => (PLAN!.cast ?? []).some((c) => c.id === k) ? `cast:${k}` : k);
    const keys = [...ids, ...actorsAt(fm).filter((a) => a.id !== "animal").map((a) => `cast:${a.id}`)];
    // a target present for the whole shot only: one that leaves mid-shot (a taxi driving off) would drop the focus
    const whole = (k: string) => [shot.a, shot.b - 1].every((g) => !!focusAt(k, g));
    const pick = (ks: string[]) => ks.map((k) => [k, focusAt(k, fm)] as const).filter((x): x is readonly [string, THREE.Vector3] => !!x[1] && inView(x[1]) && whole(x[0]))
      .sort((x, y) => x[1].distanceTo(c.position) - y[1].distanceTo(c.position))[0]?.[0] ?? null;
    const best = pick(on) ?? pick(keys);
    if (allLoaded()) this.focusKeys.set(shot.id, best); // a pick made before the models land differs per render chunk
    return best;
  }

  update(f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene): Frame {
    if (allLoaded()) seatAll(this.root); // once: every part seated, carried and draped (world/seat.ts)
    applyCam(cam, camAt(f));
    cam.layers.enable(NOINK);
    const shot = shotAt(f), mood = shot.mood, L = lightOf(moodLook(mood));
    // the story first: the animal's pose gives the focus point
    this.worldUp?.(f, PLAN!.fps);
    this.props.update(f);
    updateNodes(f);
    this.animal.update(f);
    this.creatures.update(f, cam.position);
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    let focusP = cam.position.clone().addScaledVector(fwd, 4);
    // the focus target is chosen once per shot and followed through it: a pick that flips frame to frame pops the
    // lens blur in one frame (render_qa spike). The animal's head while it is in front of the lens, in frame or not.
    const h = this.animal.head();
    if (h && h.clone().sub(cam.position).dot(fwd) > 0.3) focusP = h;
    else if (!h) { const k = this.focusKey(shot, cam), p = k ? focusAt(k, f) : null; if (p) focusP = p; this.focusNow = p ? k : null; }
    const dist = Math.max(0.3, focusP.clone().sub(cam.position).dot(fwd));
    // world-fixed sun per mood, shadow box around the subject
    this.sunDir.set(...keyDir(mood, shot.place, L.sunDir, allLoaded())).normalize(); // the key behind the cameras' shoulder
    // the box reaches back past the camera: a foreground shadow near the lens never pops when the focus moves
    const sh = THREE.MathUtils.clamp(Math.max(dist * 0.95, Math.min(dist, 12) * 1.15), 3.5, 16), sd = 80 + 2 * sh;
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
    let cInf = cInfAt(dist);
    const tr = transAt(f);
    if (tr) cInf *= 1 - 0.5 * Math.sin(Math.PI * smooth((f - (tr.at - tr.h)) / (2 * tr.h)));
    // tilt-shift on high wides (STYLE): grows as the camera looks down and the subject is far
    const down = -fwd.y, tilt = tiltOf(WORLD ? WORLD.tilt : undefined) * smooth((down - 0.28) / 0.3) * smooth((dist - 4) / 6); // every set kind
    const band = focusP.clone().project(cam).y * 0.5 + 0.5;
    return { focus: dist, cInf, mood, tilt, band: Math.max(0.2, Math.min(0.8, band)) };
  }
}
