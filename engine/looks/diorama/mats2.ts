// v2 materials: the muted near-real ground (grass / dirt blended by world noise, dirt paths with tank-track ruts) and
// realify(), which turns the v1 two-tone Lambert set pieces into desaturated MeshStandardMaterial so the whole world
// is lit by the same physical sun, sky light, HDRI reflections and ambient occlusion.
import * as THREE from "three";
import { phSet, pbr, PbrSet } from "../../core/assets";

/** dirt paths across the ground: [x0, z0, x1, z1, half width m, ruts 0/1] */
export type Path = [number, number, number, number, number, number];
export const PATHS: Path[] = [
  [6.6, 2.0, 220, 2.0, 1.9, 1],        // camp path (cyclists, walkers)
  [30, -20, 110, -24, 2.2, 1],         // track lane between the decoy rows
  [20, -6, 70, -14, 3.2, 0],           // painters' work yard
  [56, -8, 64, -20, 4.5, 1],           // hero tank pad
  [120, -10, 160, -10, 2.6, 1],        // speaker truck pad
  [74, 20, 82, 30, 3.5, 0],            // HQ tent yard
  [-200, 905, 400, 905, 3.0, 1],       // near-bank road at the Rhine
  [-120, 972, 120, 990, 3.6, 1],       // far-bank decoy park
  [-120, 960, 120, 960, 2.0, 1],
];
const MAXP = 12;

const GROUND_DECL = /* glsl */ `
uniform sampler2D gMapB, gNorB; uniform vec4 gSeg[${MAXP}]; uniform vec2 gSegW[${MAXP}]; uniform int gNSeg;
uniform vec3 gTintA, gTintB; uniform float gScaleA, gScaleB;
varying vec3 vGW;
float gHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }
float gFbm(vec2 p){ return 0.55 * gNoise(p) + 0.3 * gNoise(p * 2.13 + 7.1) + 0.15 * gNoise(p * 4.7 + 3.3); }
// dirt mask (0 grass .. 1 dirt) and rut darkening from the paths
vec2 gPaths(vec2 p){
  float dirt = 0.0, rut = 0.0;
  for (int i = 0; i < ${MAXP}; i++) {
    vec2 a = gSeg[i].xy, b = gSeg[i].zw, ab = b - a; float L = length(ab); vec2 t = ab / max(L, 1e-4);
    float u = clamp(dot(p - a, t), 0.0, L); vec2 q = a + t * u; float d = length(p - q);
    float side = dot(p - a, vec2(-t.y, t.x));
    float on = step(0.01, gSegW[i].x), w = max(gSegW[i].x, 0.01) * (0.85 + 0.3 * gNoise(p * 0.35));
    dirt = max(dirt, on * (1.0 - smoothstep(w * 0.65, w * 1.25, d)));
    if (gSegW[i].y > 0.5) { float lane = abs(abs(side) - 1.05); float tread = 0.6 + 0.4 * step(0.5, fract(u * 2.6));
      rut = max(rut, on * (1.0 - smoothstep(0.12, 0.3, lane)) * tread * step(d, w)); }
  }
  return vec2(dirt, rut);
}`;

export const groundMaterial = () => {
  const A: PbrSet = phSet("sparse_grass", "2k"), B: PbrSet = phSet("dry_mud_field_001", "2k");
  const m = pbr(A, { rough: 1, ns: 1.0 });
  const U = {
    gMapB: { value: B.map }, gNorB: { value: B.normalMap },
    gSeg: { value: Array.from({ length: MAXP }, (_, i) => { const p = PATHS[i]; return p ? new THREE.Vector4(p[0], p[1], p[2], p[3]) : new THREE.Vector4(); }) },
    gSegW: { value: Array.from({ length: MAXP }, (_, i) => { const p = PATHS[i]; return p ? new THREE.Vector2(p[4], p[5]) : new THREE.Vector2(); }) }, gNSeg: { value: Math.min(MAXP, PATHS.length) },
    gTintA: { value: new THREE.Color("#a3955f") }, gTintB: { value: new THREE.Color("#ae9675") }, gScaleA: { value: 1 / 5.5 }, gScaleB: { value: 1 / 4.0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + GROUND_DECL)
      .replace("#include <map_fragment>", /* glsl */ `
        vec2 gp = vGW.xz; vec2 pr = gPaths(gp);
        float n = gFbm(gp * 0.045), gpatch = smoothstep(0.52, 0.78, n) * 0.85;
        float gk = clamp(max(gpatch, pr.x), 0.0, 1.0);
        // the scans are dark (sparse grass mean lum 0.051, mud 0.102): keep their luminance detail, take the colour from the tints
        vec3 ta = texture2D(map, gp * gScaleA).rgb, tb = texture2D(gMapB, gp * gScaleB).rgb; const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
        vec3 ca = gTintA * mix(dot(ta, LW) / 0.051, 1.0, 0.25) * mix(vec3(1.0), ta / max(dot(ta, LW), 0.01), 0.18);
        vec3 cb = gTintB * mix(dot(tb, LW) / 0.102, 1.0, 0.2) * mix(vec3(1.0), tb / max(dot(tb, LW), 0.01), 0.25);
        float straw = gFbm(gp * 0.11 + 4.0);
        ca = mix(ca * vec3(0.92, 0.95, 0.8), ca * vec3(1.12, 1.02, 0.78), smoothstep(0.35, 0.7, straw));
        vec3 gc = mix(ca, cb, gk); gc *= 1.0 - 0.38 * pr.y; gc *= 0.9 + 0.2 * gNoise(gp * 0.6);
        diffuseColor.rgb *= gc;`)
      // roughness / AO as constants (the arm maps add little at ground scale; ruts darken the occlusion)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = mix(0.97, 0.9, gk) * roughness;`)
      .replace("#include <aomap_fragment>", `float ambientOcclusion = 1.0 - 0.3 * pr.y;
        reflectedLight.indirectDiffuse *= ambientOcclusion; reflectedLight.indirectSpecular *= ambientOcclusion;`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        vec3 nA = texture2D(normalMap, gp * gScaleA).xyz * 2.0 - 1.0, nB = texture2D(gNorB, gp * gScaleB).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(mix(nA, nB, gk)); mapN.xy *= normalScale * (1.0 + 1.5 * pr.y);
        normal = normalize(vec3(mapN.x, mapN.z, mapN.y));
        normal = normalize((viewMatrix * vec4(normal, 0.0)).xyz);`);
  };
  m.customProgramCacheKey = () => "ga2ground3";
  return m;
};

// ---------------- realify: v1 Lambert / Phong -> muted Standard ----------------
const cache = new Map<string, THREE.Material>();
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/** desaturate toward luminance (sat 0..1) and scale value */
export const mute = (c: THREE.Color, sat: number, val = 1) => { const l = lum(c); return c.setRGB((l + (c.r - l) * sat) * val, (l + (c.g - l) * sat) * val, (l + (c.b - l) * sat) * val); };
export type RealOpts = { sat?: number; val?: number; rough?: number; detail?: PbrSet | null };
export const realMat = (src: THREE.Material, o: RealOpts = {}): THREE.Material => {
  if (!(src instanceof THREE.MeshLambertMaterial) && !(src instanceof THREE.MeshPhongMaterial)) return src;
  const k = src.uuid + JSON.stringify([o.sat, o.val, o.rough, !!o.detail]);
  let m = cache.get(k);
  if (!m) {
    const c0 = src.color, green = c0.g > c0.r * 1.12 && c0.g > c0.b * 1.12;   // foliage / hills: darker, olive
    const s = new THREE.MeshStandardMaterial({
      color: green ? mute(c0.clone().lerp(new THREE.Color("#6f7a3e"), 0.35), 0.5, 0.55) : mute(c0.clone(), o.sat ?? 0.62, o.val ?? 0.92), map: src.map, roughness: o.rough ?? 0.88, metalness: 0,
      side: src.side, alphaTest: src.alphaTest, transparent: src.transparent, polygonOffset: src.polygonOffset,
      polygonOffsetFactor: src.polygonOffsetFactor, polygonOffsetUnits: src.polygonOffsetUnits,
    });
    if (o.detail) { s.normalMap = o.detail.normalMap; s.normalScale.setScalar(0.8); }
    if (src.map) { // painted canvases: pull their cartoon saturation down in the shader
      s.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>",
        `#include <map_fragment>\n{ float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, ${(o.sat ?? 0.62).toFixed(2)}); }`); };
      s.customProgramCacheKey = () => "real_" + (o.sat ?? 0.62).toFixed(2);
    }
    m = s; cache.set(k, m);
  }
  return m;
};
/** swap every Lambert/Phong under root (static set pieces and props) for its muted Standard twin */
export const realify = (root: THREE.Object3D, o: RealOpts = {}) => root.traverse((x) => {
  const mesh = x as THREE.Mesh;
  if (!mesh.isMesh || mesh.userData.keep) return;
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map((mm) => realMat(mm, o)) : realMat(mesh.material, o);
});
