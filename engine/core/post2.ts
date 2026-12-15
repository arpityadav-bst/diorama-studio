// v2 post effects: camera motion blur (depth reprojection against the camera of the previous half frame, so a fast
// camera burst smears like a 180-degree shutter while holds stay sharp) and the filmic grade (muted saturation,
// warm highlights / cool shadows, soft contrast, vignette, fine grain), both as postprocessing Effects.
import * as THREE from "three";
import { BlendFunction, Effect, EffectAttribute } from "postprocessing";

const MB_FRAG = /* glsl */ `
uniform mat4 uInvVP; uniform mat4 uPrevVP; uniform float uStrength; uniform float uMax;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, min(depth, 0.99995) * 2.0 - 1.0, 1.0);
  vec4 wp = uInvVP * ndc; wp /= wp.w;
  vec4 pp = uPrevVP * wp; vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 v = (uv - puv) * uStrength; float L = length(v);
  if (L > uMax) v *= uMax / L;
  if (length(v * resolution) < 0.75) { outputColor = inputColor; return; }
  vec4 acc = vec4(0.0); float wsum = 0.0;
  for (int i = 0; i < 16; i++) { float t = float(i) / 15.0 - 0.5; float w = 1.0 - abs(t) * 0.6;
    acc += texture2D(inputBuffer, clamp(uv - v * t, 0.001, 0.999)) * w; wsum += w; }
  outputColor = acc / wsum;
}`;
export class MotionBlurEffect extends Effect {
  constructor() {
    super("GA2MotionBlur", MB_FRAG, {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([["uInvVP", new THREE.Uniform(new THREE.Matrix4())], ["uPrevVP", new THREE.Uniform(new THREE.Matrix4())],
        ["uStrength", new THREE.Uniform(1)], ["uMax", new THREE.Uniform(0.06)]]),
    });
  }
  /** cur = this frame's camera (matrices updated), prev = view-projection of the camera half a frame earlier */
  set(cur: THREE.PerspectiveCamera, prevVP: THREE.Matrix4, strength = 1) {
    const vp = new THREE.Matrix4().multiplyMatrices(cur.projectionMatrix, cur.matrixWorldInverse);
    (this.uniforms.get("uInvVP")!.value as THREE.Matrix4).copy(vp).invert();
    (this.uniforms.get("uPrevVP")!.value as THREE.Matrix4).copy(prevVP);
    this.uniforms.get("uStrength")!.value = strength;
  }
}

const GRADE_FRAG = /* glsl */ `
uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform float uSat; uniform float uContrast; uniform float uVig;
uniform float uGrain; uniform float uSeed; uniform float uExposure; uniform float uFade;
float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb * uExposure, 0.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = mix(c * uShadowTint, c * uHighTint, smoothstep(0.05, 0.75, l));
  c = mix(vec3(0.5), c, uContrast) + (c - 0.5) * 0.0;
  c = c * c * (3.0 - 2.0 * c) * 0.35 + c * 0.65;            // soft filmic S
  c = mix(c, vec3(0.06, 0.055, 0.07) + c * 0.94, uFade);      // lifted, slightly milky blacks
  vec2 q = uv - 0.5; q.x *= 0.62;
  c *= 1.0 - uVig * smoothstep(0.18, 0.62, length(q));
  c += (gh(uv * resolution) - 0.5) * uGrain;
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}`;
export type FilmLook = { shadow: [number, number, number]; high: [number, number, number]; sat: number; contrast: number; vig: number; grain: number; exposure: number; fade: number };
export const FILM: Record<"day" | "golden" | "night", FilmLook> = {
  day: { shadow: [0.9, 0.96, 1.06], high: [1.06, 1.0, 0.9], sat: 0.86, contrast: 1.04, vig: 0.32, grain: 0.022, exposure: 1.0, fade: 0.25 },
  golden: { shadow: [0.86, 0.9, 1.1], high: [1.1, 0.98, 0.84], sat: 0.9, contrast: 1.06, vig: 0.38, grain: 0.022, exposure: 1.0, fade: 0.22 },
  night: { shadow: [0.82, 0.92, 1.18], high: [0.94, 1.0, 1.1], sat: 0.8, contrast: 1.04, vig: 0.42, grain: 0.026, exposure: 1.0, fade: 0.3 },
};
/** grain: light and static (one seed for the whole video), so the encoder does not spend bits on per-frame noise
 *  (LESSONS 4, RND-04). k scales every look's grain; plan.grain overrides it (0 = off). */
export const GRAIN = { k: 0.45, seed: 1.37 };
export class FilmGradeEffect extends Effect {
  constructor() {
    super("GA2FilmGrade", GRADE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>(([
        ["uShadowTint", new THREE.Vector3(1, 1, 1)], ["uHighTint", new THREE.Vector3(1, 1, 1)], ["uSat", 1], ["uContrast", 1], ["uVig", 0.3],
        ["uGrain", 0.02], ["uSeed", 0], ["uExposure", 1], ["uFade", 0.2],
      ] as [string, unknown][]).map(([k, v]) => [k, new THREE.Uniform(v)])),
    });
  }
  /** blend between two looks (k 0..1); f is kept for callers, the grain seed is static */
  set(a: FilmLook, b: FilmLook, k: number, f: number) {
    const L = (x: number, y: number) => x + (y - x) * k, U = this.uniforms;
    (U.get("uShadowTint")!.value as THREE.Vector3).set(L(a.shadow[0], b.shadow[0]), L(a.shadow[1], b.shadow[1]), L(a.shadow[2], b.shadow[2]));
    (U.get("uHighTint")!.value as THREE.Vector3).set(L(a.high[0], b.high[0]), L(a.high[1], b.high[1]), L(a.high[2], b.high[2]));
    U.get("uSat")!.value = L(a.sat, b.sat); U.get("uContrast")!.value = L(a.contrast, b.contrast); U.get("uVig")!.value = L(a.vig, b.vig);
    U.get("uGrain")!.value = L(a.grain, b.grain) * GRAIN.k; U.get("uExposure")!.value = L(a.exposure, b.exposure); U.get("uFade")!.value = L(a.fade, b.fade);
    U.get("uSeed")!.value = GRAIN.seed; void f;
  }
}
