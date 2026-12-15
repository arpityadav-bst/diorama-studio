// Particle effects from plan.fx (kinds dust, smoke, fire, splash), soft sprites in the NOINK layer. Each is a pure
// function of the frame: particle j of an effect is born at a fixed frame from a seeded emitter, and its place, size
// and fade at frame f come from its age alone, so render tabs that draw frames out of order agree. Sprites fade out
// within 0.8 m of the lens (never a blob over the picture).
//   dust   { a, b, follow: node id | at: [x, y, z], rate (puffs a second, default 14), spread, size, color }
//          kicked-up dust behind a moving node (a truck, a running flock's leader), only while it moves
//   smoke  { a, b, at | follow, rate (6), size, color, rise (m a second) }  a rising, widening column
//   fire   { a, b, at | follow, rate (24), size }  flickering flames with a little smoke
//   splash { a, b, at | follow, rate (40 in a burst), size, color }  droplets thrown up and falling back
import * as THREE from "three";
import { NOINK } from "./layers";
import { softTex } from "./load";
import { PLAN, FxSpec, hh } from "./plan";
import { nodeBox, NODES } from "../world/registry";

type Kind = { life: number; rate: number; size: number; color: string; n: number };
const KINDS: Record<string, Kind> = {
  dust: { life: 2.2, rate: 14, size: 1.6, color: "#c9b089", n: 60 },
  smoke: { life: 5, rate: 6, size: 1.8, color: "#8d8a86", n: 40 },
  fire: { life: 0.8, rate: 24, size: 0.6, color: "#ffb04a", n: 30 },
  splash: { life: 0.9, rate: 40, size: 0.18, color: "#d8e8f0", n: 50 },
};
type Item = { spec: FxSpec & Record<string, unknown>; K: Kind; sprites: THREE.Sprite[] };
const v = new THREE.Vector3();

/** where the emitter is at frame g: a followed node's spot (its ground point), or the fixed `at` */
const emitter = (S: Record<string, unknown>, g: number): THREE.Vector3 | null => {
  if (typeof S.follow === "string") { const B = NODES.has(S.follow) ? nodeBox(S.follow, g) : null; if (!B) return null; const c = B.getCenter(new THREE.Vector3()); c.y = B.min.y; return c; }
  return Array.isArray(S.at) ? new THREE.Vector3(...(S.at as [number, number, number])) : null;
};

export class Particles {
  private items: Item[] = [];
  constructor(root: THREE.Object3D) {
    (PLAN?.fx ?? []).forEach((spec) => {
      const K0 = KINDS[spec.kind];
      if (!K0) return;
      const S = spec as FxSpec & Record<string, unknown>, K = { ...K0, rate: Number(S.rate ?? K0.rate), size: Number(S.size ?? K0.size), color: String(S.color ?? K0.color) };
      const n = Math.min(240, Math.ceil(K.rate * K.life) + 2), sprites: THREE.Sprite[] = [];
      for (let j = 0; j < n; j++) {
        const m = new THREE.SpriteMaterial({ map: softTex(), color: K.color, transparent: true, opacity: 0, depthWrite: false, fog: true, toneMapped: spec.kind !== "fire" });
        if (spec.kind === "fire") m.blending = THREE.AdditiveBlending;
        const sp = new THREE.Sprite(m); sp.layers.set(NOINK); sp.frustumCulled = false; sp.visible = false; sp.renderOrder = 4;
        sp.onBeforeRender = (_r, _s, cam) => { const d = cam.position.distanceTo(sp.position); (sp.material as THREE.SpriteMaterial).opacity = sp.userData.op * Math.min(1, Math.max(0, (d - 0.8) / 1.2)); };
        root.add(sp); sprites.push(sp);
      }
      this.items.push({ spec: S, K, sprites });
    });
  }
  update(f: number) {
    const fps = PLAN?.fps ?? 30;
    this.items.forEach(({ spec: S, K, sprites }, ei) => {
      const a = Number(S.a ?? 0), b = Number(S.b ?? PLAN?.frames ?? 1e9), dt = fps / K.rate, lifeF = K.life * fps, n = sprites.length;
      // particle slots cycle: slot j holds the particle born at the latest birth frame (a + k*dt) with k % n == j
      const kNow = Math.floor((f - a) / dt);
      sprites.forEach((sp, j) => {
        sp.visible = false;
        if (f < a) return;
        let k = kNow - ((((kNow - j) % n) + n) % n);
        if (k < 0) return;
        const born = a + k * dt, age = (f - born) / fps;
        if (born >= b || age < 0 || age * fps > lifeF) return;
        const E = emitter(S, Math.round(born));
        if (!E) return;
        const r = (s: number) => hh(k * 13 + ei * 101, s), u = age / K.life;
        if (S.kind === "dust") {
          // only while the followed node moves (no puffs from a parked truck)
          if (typeof S.follow === "string") { const p0 = emitter(S, Math.round(born) - 2); if (!p0 || p0.distanceTo(E) < 0.03) return; /* not there yet, or standing still: no dust */ }
          const sp2 = Number(S.spread ?? 1.2);
          v.set(E.x + (r(1) - 0.5) * sp2, E.y + 0.2 + age * 0.35, E.z + (r(2) - 0.5) * sp2).add(new THREE.Vector3((r(3) - 0.5) * age * 0.8, 0, (r(4) - 0.5) * age * 0.8));
          sp.userData.op = 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.4)) * (1 - u); sp.scale.setScalar(K.size * (0.5 + 1.3 * u) * (0.8 + 0.4 * r(5)));
        } else if (S.kind === "smoke") {
          const rise = Number(S.rise ?? 0.9);
          v.set(E.x + Math.sin(age * 1.3 + r(1) * 6) * 0.25 * age + age * 0.25, E.y + age * rise, E.z + Math.cos(age * 1.1 + r(2) * 6) * 0.2 * age);
          sp.userData.op = 0.38 * Math.min(1, u * 5) * (1 - u); sp.scale.setScalar(K.size * (0.4 + 1.6 * u));
        } else if (S.kind === "fire") {
          v.set(E.x + (r(1) - 0.5) * K.size * 0.6, E.y + age * 1.6 * K.size, E.z + (r(2) - 0.5) * K.size * 0.6);
          (sp.material as THREE.SpriteMaterial).color.set(u < 0.5 ? "#ffd27a" : "#ff6a2a");
          sp.userData.op = 0.85 * (1 - u) * (0.75 + 0.25 * Math.sin(f * 1.7 + j)); sp.scale.setScalar(K.size * (1 - 0.6 * u) * (0.7 + 0.5 * r(5)));
        } else {
          const a0 = r(1) * Math.PI * 2, sp0 = 1.2 + 2.2 * r(2), up = 2.5 + 2.5 * r(3);
          v.set(E.x + Math.cos(a0) * sp0 * age, E.y + up * age - 4.9 * age * age, E.z + Math.sin(a0) * sp0 * age);
          if (v.y < E.y - 0.05) return;
          sp.userData.op = 0.8 * (1 - u); sp.scale.setScalar(K.size * (0.6 + 0.6 * r(5)));
        }
        sp.position.copy(v); sp.visible = sp.userData.op > 0.005;
      });
    });
  }
}
