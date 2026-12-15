// The polish baseline (core/baseline.json, LESSONS 62) applied to every video: the tank video's light, contact
// occlusion, depth of field, bloom, tone map, grade, grain, haze and tilt-shift, whatever the look, set, props or
// subject. A look preset or plan.polish may tune a value inside its range, never drop it: every value passes through
// here and is clamped. Video.tsx builds the post chain from it, world.ts the light rig, and the probe logs what was
// built (DPOST) so checks/polish_rules.mjs proves the render is at the baseline.
import * as THREE from "three";
import B from "./baseline.json";
import { PLAN } from "./plan";
import type { FilmLook } from "./post2";
import { camAt } from "./camera";

const clamp = (v: number, r: number[]) => Math.max(r[0], Math.min(r[1], v));
export type PolishTune = { maxCoC?: number; nearScale?: number; bloom?: number; ao?: number; tilt?: number; keyBehind?: boolean };
const tune = (): PolishTune => ((PLAN as { polish?: PolishTune } | null)?.polish ?? {});
export const BASE = B;

export const lens = () => ({ maxCoC: clamp(tune().maxCoC ?? 12, B.dof.maxCoC), nearScale: clamp(tune().nearScale ?? 0.8, B.dof.nearScale) });
export const bloom = () => ({ intensity: clamp(tune().bloom ?? 0.4, B.bloom.intensity), threshold: clamp(0.92, B.bloom.threshold), radius: B.bloom.radius, levels: B.bloom.levels });
export const ao = () => ({ intensity: clamp(2.4, B.ao.intensity), distanceFalloff: clamp(0.6, B.ao.distanceFalloff), aoSamples: B.ao.aoSamples[0], denoiseSamples: B.ao.denoiseSamples[0], denoiseRadius: 10 });
/** contact occlusion radius for a subject `dist` m away: the tank's 2.2 m at about 10 m, scaled down for close-ups */
export const aoRadius = (dist: number) => clamp(dist * B.ao.radiusPerMetre * (tune().ao ?? 1), B.ao.radius);
/** blur-disc radius of things at infinity for a subject `dist` m away (focus pulls on close shots) */
export const cInfAt = (dist: number) => (dist < 2.2 ? B.dof.cInf.close : dist < 4.5 ? B.dof.cInf.mid : B.dof.cInf.far);
export const tilt = (t: number | false | undefined) => (t === false ? 0 : clamp(tune().tilt ?? t ?? 1, B.tilt));
/** a look's film grade, kept inside the baseline (a look may push saturation down for rain, never to a flat grade) */
export const film = (f: FilmLook): FilmLook => ({ ...f, sat: clamp(f.sat, B.grade.sat), contrast: clamp(f.contrast, B.grade.contrast), vig: clamp(f.vig, B.grade.vig), fade: clamp(f.fade, B.grade.fade) });
/** the static grain multiplier so the final grain stays inside the baseline (plan.grain may lower it, never to off) */
export const grainK = (k: number, g = 0.022) => clamp(k * g, B.grade.grain) / g;
export const motionBlurOn = (kind?: string) => !!kind && (B.motionBlur as string[]).includes(kind);
export const light = <T extends { hemiI: number; envI: number }>(L: T): T => ({ ...L, hemiI: clamp(L.hemiI, B.light.hemiI), envI: clamp(L.envI, B.light.envI) });

/** the key light per mood and place: the preset's sun height, its azimuth put behind the cameras' shoulder (the tank's
 *  rule: subjects lit from the lens side, never backlit by accident). World-fixed for every shot of that mood in that
 *  place, so shadows never jump inside a place. A mood with sunAz in the plan keeps it. */
const KEY = new Map<string, [number, number, number]>();
export const keyDir = (mood: string, place: string | undefined, preset: [number, number, number], ready: boolean): [number, number, number] => {
  const spec = PLAN?.moods?.[mood] as { sunAz?: number } | undefined;
  if (spec?.sunAz !== undefined || tune().keyBehind === false || !ready) return preset;
  const k = `${mood}|${place ?? ""}`, hit = KEY.get(k);
  if (hit) return hit;
  let sx = 0, sz = 0;
  for (const s of PLAN!.shots) {
    if (s.mood !== mood || (s.place ?? "") !== (place ?? "")) continue;
    const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(camAt(Math.round((s.a + s.b) / 2)).q), len = s.b - s.a, h = Math.hypot(fw.x, fw.z);
    if (h > 1e-3) { sx += (-fw.x / h) * len; sz += (-fw.z / h) * len; }
  }
  if (Math.hypot(sx, sz) < 1e-6) { KEY.set(k, preset); return preset; }
  const el = clamp((Math.asin(Math.max(-1, Math.min(1, preset[1]))) * 180) / Math.PI, B.light.sunEl), az = (Math.atan2(sx, sz) * 180) / Math.PI + B.light.keyBehind;
  const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180, out: [number, number, number] = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
  KEY.set(k, out);
  return out;
};

/** what was built, logged once by the probe (DPOST) for checks/polish_rules.mjs */
export const postReport = (o: Record<string, unknown>) => console.log("DPOST " + JSON.stringify(o));
