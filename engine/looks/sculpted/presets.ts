// Sculpted look (from the Emu War kit): solid hand-modelled props (built in sculta, looks/sculpted/sculta/*.sculta,
// with the wear.ts weathering shader) under one low golden afternoon. Its mood presets sit on top of the diorama
// ones, so a sculpted plan can still use night, rain and the rest.
import { MOODS } from "../diorama/moods";
import { FILM } from "../../core/post2";
import type { Look } from "../diorama/presets";

const G = MOODS.golden;
export const SCULPTED: Record<string, Look> = {
  wheatbelt: {
    ...G, sunDir: [-0.62, 0.38, 0.69], sunCol: "#ffd2a0", sunI: 6.2, sky: "#c9c4bc", ground: "#7a6448", hemiI: 1.45, envI: 1.0, hdri: "evening_field",
    fog: "#dcbf98", fogNear: 70, fogFar: 720, skyKey: "golden", skyC: ["#f2d6ae", "#ead0b0", "#d6c8b8", "#b4bac4", "#8ea2ba"],
    film: { ...FILM.golden, sat: 0.9, contrast: 1.06 }, card: "golden",
  },
};
