// v2 light moods, measured by eye from the Segment Zero frames (A01 / A07): a low warm sun with long soft shadows,
// hazy warm horizon, muted sky; golden is the same idea lower and oranger; night is a cool moon with dim clouds.
// The sun is WORLD-fixed per mood (so shadows never jump on a camera move). Card (character) tints still come from
// the v1 presets (LIGHTS[..].charTint etc.), which only the card shader reads.
import * as THREE from "three";
import { LIGHTS as L0, LOOK as K0, LightPreset, WorldLook } from "../../cast/cardlights";
export type Light = "day" | "golden" | "night";

export type Mood = {
  sunDir: [number, number, number];   // world direction TOWARD the sun (normalised in use)
  sunCol: string; sunI: number;        // directional light
  sky: string; ground: string; hemiI: number; envI: number; hdri: string;
  fog: string; fogNear: number; fogFar: number;
  look: WorldLook;                      // sky stops + clouds + water (sky.ts / water.ts)
  card: LightPreset;                    // character card tint preset (v1)
};
const CLOUD_NIGHT = { lit: "#55617c", mid: "#414c66", shade: "#2f384f" };
export const MOODS: Record<Light, Mood> = {
  day: {
    sunDir: [-0.3, 0.5, 0.81], sunCol: "#ffd9a8", sunI: 4.6, sky: "#b9c8d6", ground: "#7a6a52", hemiI: 1.3, envI: 0.8, hdri: "spruit_sunrise",
    fog: "#cdbfa6", fogNear: 40, fogFar: 520,
    look: { ...K0.day, sky: { c: ["#e2cfb0", "#d4c6b2", "#b7bdc2", "#9eaebd", "#8399b0"], e: [0, 3, 8, 16, 40] },
      cloud: { lit: "#f1e4cf", mid: "#d2c7bd", shade: "#a9a7ad" }, sat: 1 },
    card: { ...L0.day, charTint: [1.0, 0.95, 0.88] },
  },
  golden: {
    sunDir: [-0.6, 0.25, 0.75], sunCol: "#ffb36b", sunI: 6.2, sky: "#c9a99a", ground: "#5e4c3e", hemiI: 1.1, envI: 0.8, hdri: "evening_field",
    fog: "#d9a77e", fogNear: 60, fogFar: 600,
    look: { ...K0.golden, sky: { c: ["#f3b77c", "#e3a47c", "#c99282", "#9c8088", "#6f6577"], e: [0, 4, 10, 20, 40] },
      cloud: { lit: "#f6c79c", mid: "#d79c86", shade: "#8c7a8e" }, sat: 1 },
    card: L0.golden,
  },
  night: {
    sunDir: [-0.4, 0.65, 0.65], sunCol: "#9fb4e0", sunI: 2.8, sky: "#5a6d96", ground: "#262c3c", hemiI: 1.7, envI: 0.7, hdri: "dikhololo_night",
    fog: "#27334d", fogNear: 30, fogFar: 330,
    look: { ...K0.day, sky: { c: ["#34456a", "#2b3b5c", "#22304d", "#1a253c", "#111a2b"], e: [0, 3, 8, 16, 40] }, cloud: CLOUD_NIGHT, bounce: [0, 0, 0], sat: 1 },
    card: {
      ...L0.day, charTint: [0.66, 0.74, 0.98], charShade: 0.84, charGrad: 0.08, bodyGrad: 0.22, sideTint: [0.8, 0.85, 1.0],
    },
  },
};
export const LOOK: Record<Light, WorldLook> = { day: MOODS.day.look, golden: MOODS.golden.look, night: MOODS.night.look };
export const sunVec = (l: Light) => new THREE.Vector3(...MOODS[l].sunDir).normalize();
