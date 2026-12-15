// Diorama look: the mood presets (one world-fixed low sun per story mood), built on the Ghost Army moods (ghostarmy2/lights.ts) and
// film looks (ghostarmy2/post2.ts FILM): night cold, rain, frost, dusk (heat escaping), wind, summer heat, snow night,
// warm ending. Sun azimuth sits behind the cameras' shoulder (the v6 cameras mostly look toward -z, +x side lit).
import * as THREE from "three";
import { MOODS } from "./moods";
import { FILM, FilmLook } from "../../core/post2";
import { PLAN, MoodSpec } from "../../core/plan";
import { SCULPTED } from "../sculpted/presets";

export type Look = {
  sunDir: [number, number, number]; sunCol: string; sunI: number; sky: string; ground: string; hemiI: number; envI: number;
  hdri: string; fog: string; fogNear: number; fogFar: number; skyKey: "day" | "golden" | "night"; skyC: string[];
  film: FilmLook; card: "day" | "golden" | "night"; lamp?: number;
};
/** direction toward the sun from elevation and azimuth (deg; azimuth 0 = +z, 90 = +x) */
export const sunFrom = (el: number, az: number): [number, number, number] => {
  const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
};
export const SUN_AZ = 35;
const D = MOODS.day, N = MOODS.night, G = MOODS.golden;
const f = (b: FilmLook, o: Partial<FilmLook>): FilmLook => ({ ...b, ...o });
export const PRESETS: Record<string, Look> = {
  day: { ...D, sunDir: sunFrom(28, SUN_AZ), fogNear: 30, fogFar: 320, skyKey: "day", skyC: D.look.sky.c, film: FILM.day, card: "day" },
  wind: { ...D, sunDir: sunFrom(26, SUN_AZ), sunCol: "#f4ead8", sunI: 3.6, sky: "#b4c2cf", hemiI: 1.45, fog: "#c3c2b8", fogNear: 24, fogFar: 260,
    skyKey: "day", skyC: ["#d6d2c4", "#c9c8bf", "#b3b9bd", "#9faab4", "#8e9aa6"], film: f(FILM.day, { sat: 0.8, high: [1.02, 1.0, 0.95] }), card: "day" },
  heat: { ...D, sunDir: sunFrom(30, SUN_AZ), sunCol: "#ffd8a0", sunI: 5.4, sky: "#c9c2b0", ground: "#8a6c4a", hemiI: 1.2, fog: "#dcc8a6", fogNear: 26, fogFar: 280,
    skyKey: "day", skyC: ["#ecd6ae", "#e0cfb2", "#c6c4b8", "#a9b3ba", "#8fa0b0"], film: f(FILM.day, { sat: 0.92, high: [1.1, 1.0, 0.86], contrast: 1.07 }), card: "day" },
  rain: { ...D, sunDir: sunFrom(24, SUN_AZ), sunCol: "#c9d0d8", sunI: 1.1, sky: "#9aa6b2", ground: "#4a4a46", hemiI: 1.6, envI: 0.55, fog: "#8f979e", fogNear: 14, fogFar: 160,
    skyKey: "day", skyC: ["#a3a9ad", "#9aa1a7", "#8d959d", "#808a94", "#737e8a"], film: f(FILM.day, { sat: 0.68, shadow: [0.88, 0.95, 1.08], high: [0.98, 1.0, 1.03], vig: 0.4 }), card: "day" },
  frost: { ...D, sunDir: sunFrom(12, SUN_AZ), sunCol: "#f6dcc6", sunI: 3.0, sky: "#b9c3db", ground: "#6e6c76", hemiI: 1.35, fog: "#b9c0d2", fogNear: 20, fogFar: 220,
    skyKey: "day", skyC: ["#e9d6cb", "#d3cdd3", "#b9c1d4", "#9eaccb", "#8796bd"], film: f(FILM.day, { sat: 0.72, shadow: [0.86, 0.94, 1.14], high: [1.04, 1.0, 1.0] }), card: "day" },
  dusk: { ...G, sunDir: sunFrom(10, SUN_AZ + 15), sunCol: "#c9b2dc", sunI: 2.2, sky: "#6f7aa8", ground: "#3a3446", hemiI: 1.5, envI: 0.6, hdri: "evening_field", fog: "#6c6f92", fogNear: 20, fogFar: 240,
    skyKey: "golden", skyC: ["#c9a0a8", "#a993ac", "#8584a8", "#646d98", "#4c5684"], film: f(FILM.night, { sat: 0.82, exposure: 1.05 }), card: "night" },
  night: { ...N, sunDir: sunFrom(40, SUN_AZ), fogNear: 18, fogFar: 200, skyKey: "night", skyC: N.look.sky.c, film: FILM.night, card: "night" },
  snow: { ...N, sunDir: sunFrom(40, SUN_AZ), fog: "#323d58", fogNear: 12, fogFar: 120, skyKey: "night", skyC: N.look.sky.c, film: f(FILM.night, { exposure: 1.05 }), card: "night", lamp: 1 },
  warm: { ...G, sunDir: sunFrom(14, SUN_AZ), sunCol: "#ffb36b", sunI: 2.0, sky: "#8a7466", hemiI: 0.9, fog: "#4a3e3a", fogNear: 20, fogFar: 200,
    skyKey: "night", skyC: N.look.sky.c, film: f(FILM.golden, { sat: 0.92, exposure: 1.06 }), card: "golden", lamp: 1.6 },
};
/** a plan mood resolved: its preset, the sun moved by sunEl / sunAz, any other field overridden */
const cache = new Map<string, Look>();
export const moodLook = (name: string): Look => {
  const hit = cache.get(name);
  if (hit) return hit;
  const spec: MoodSpec = PLAN?.moods[name] ?? { preset: name };
  const { preset, sunEl, sunAz, ...rest } = spec;
  const table = PLAN?.look === "sculpted" ? { ...PRESETS, ...SCULPTED } : PRESETS;
  const base = table[preset] ?? PRESETS.day, out = { ...base, ...(rest as Partial<Look>) } as Look;
  if (sunEl !== undefined || sunAz !== undefined) {
    const d = base.sunDir, el = sunEl ?? (Math.asin(d[1]) * 180) / Math.PI, az = sunAz ?? (Math.atan2(d[0], d[2]) * 180) / Math.PI;
    out.sunDir = sunFrom(el, az);
  }
  cache.set(name, out);
  return out;
};
