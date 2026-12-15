// Weathering for every hand-made surface (object-space, so patterns ride with the moving truck): triplanar CC0 scan
// detail, chipped paint showing primer and bare metal (strongest on bevels, bolts and small parts: the `edge`
// attribute marks narrow faces), rust streaks running down, scratches, dust settling on top faces and low down,
// mud splatter near the ground, a bump from the paint layer edge and the scans. Wood gets grain and grey weathering,
// rubber gets dust in the tread. One shader, many presets.
import * as THREE from "three";
import { tex } from "../../core/assets";

export type Wear = {
  color: string; rough?: number; metal?: number;
  det?: string; detS?: number; detK?: number; detMean?: number;     // triplanar detail scan (luminance only)
  wear?: number; bare?: string; rust?: number; rustCol?: string; scratch?: number;
  dust?: number; dustCol?: string; mud?: number; mudCol?: string; ground?: number; bump?: number; grain?: number;
  corr?: number;                                                       // corrugated iron along object z (76 mm pitch)
};
const DECL = /* glsl */ `
varying vec3 vOP; varying vec3 vON; varying float vEdge;
uniform sampler2D uDet; uniform float uDetS, uDetK, uDetMean, uWear, uRust, uScratch, uDust, uMud, uGround, uBump, uGrain, uCorr;
uniform vec3 uBare, uRustCol, uDustCol, uMudCol;
float wH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float wN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wH(i), wH(i + vec3(1,0,0)), f.x), mix(wH(i + vec3(0,1,0)), wH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wH(i + vec3(0,0,1)), wH(i + vec3(1,0,1)), f.x), mix(wH(i + vec3(0,1,1)), wH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float wF(vec3 p){ return 0.5 * wN(p) + 0.27 * wN(p * 2.07 + 5.1) + 0.15 * wN(p * 4.3 + 1.3) + 0.08 * wN(p * 8.9 + 7.7); }
vec3 wTri(sampler2D t, vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
vec3 wPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos.xyz)); vec3 vSigmaY = normalize(dFdy(surf_pos.xyz)); vec3 vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX); float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2); return normalize(abs(fDet) * surf_norm - vGrad); }
`;
const FRAG = /* glsl */ `
  vec3 op = vOP, on = normalize(vON); const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  float det = dot(wTri(uDet, op * uDetS, on), LW) / uDetMean;
  vec3 c = diffuseColor.rgb * mix(1.0, det, uDetK);
  // wood grain along the longest run (object x / z), weathered grey on top
  float grain = wN(vec3(op.x * 1.2, op.y * 38.0, op.z * 38.0)) * 0.6 + wN(vec3(op.x * 38.0, op.y * 38.0, op.z * 1.2)) * 0.4;
  c *= mix(1.0, 0.78 + 0.42 * grain, uGrain);
  float chipN = wF(op * 7.0 + 2.0) + vEdge * 0.42 + wN(op * 31.0) * 0.12;
  float chip = smoothstep(0.7, 0.74, chipN) * uWear, primer = smoothstep(0.66, 0.7, chipN) * uWear;
  c = mix(c, c * 0.55 + vec3(0.06, 0.05, 0.04), primer * 0.5);
  c = mix(c, uBare * (0.8 + 0.4 * wN(op * 60.0)), chip);
  float streak = smoothstep(0.68, 0.9, wN(vec3(op.x * 16.0, op.y * 1.4 - op.x * 0.3, op.z * 16.0))) * smoothstep(0.3, 0.7, wF(op * 2.0 + 9.0));
  c = mix(c, uRustCol, streak * uRust * 0.75);
  float scr = smoothstep(0.93, 0.99, wN(vec3(op.x * 70.0 + op.y * 9.0, op.y * 3.0, op.z * 70.0 - op.y * 9.0))) * uScratch;
  c = mix(c, uBare * 1.2, scr * 0.6);
  float low = 1.0 - smoothstep(uGround, uGround + 0.95, op.y);
  float dust = clamp(smoothstep(0.5, 0.95, on.y) * 0.62 + low * 0.55, 0.0, 1.0) * (0.55 + 0.45 * wF(op * 2.6)) * uDust;
  c = mix(c, uDustCol * (0.9 + 0.2 * wN(op * 23.0)), dust);
  float mudM = (1.0 - smoothstep(uGround + 0.02, uGround + 0.6, op.y + 0.28 * wF(op * 5.0))) * smoothstep(0.42, 0.56, wF(op * 9.0 + 3.0));
  c = mix(c, uMudCol * (0.75 + 0.4 * wN(op * 41.0)), mudM * uMud);
  diffuseColor.rgb = c;
  float wRoughAdd = dust * 0.25 + mudM * uMud * 0.2 - chip * 0.35;
  float cph = op.z * 82.7, corrH = uCorr * (0.5 + 0.5 * sin(cph)) * (1.0 - smoothstep(0.6, 2.2, fwidth(cph)));
  diffuseColor.rgb *= 1.0 - 0.1 * corrH;
  float wHeight = corrH * 3.0 + primer * 0.6 + chip * 0.4 + det * 0.25 * uDetK + scr * 0.2 + grain * uGrain * 0.5 + mudM * uMud * 0.8;
`;

const cache = new Map<string, THREE.MeshStandardMaterial>();
/** a MeshStandardMaterial with the weathering shader; meshes need an `edge` attribute (addEdge) or get 0 */
export const worn = (w: Wear, key = JSON.stringify(w)) => {
  const hit = cache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ color: w.color, roughness: w.rough ?? 0.7, metalness: w.metal ?? 0 });
  const U = {
    uDet: { value: tex(w.det ?? "tex/green_metal_rust/green_metal_rust_diff_1k.jpg", true) }, uDetS: { value: w.detS ?? 1.2 }, uDetK: { value: w.detK ?? 0.35 },
    uDetMean: { value: w.detMean ?? 0.25 }, uWear: { value: w.wear ?? 0.5 }, uRust: { value: w.rust ?? 0.3 }, uScratch: { value: w.scratch ?? 0.5 },
    uDust: { value: w.dust ?? 0.5 }, uMud: { value: w.mud ?? 0.4 }, uGround: { value: w.ground ?? 0 }, uBump: { value: w.bump ?? 0.6 }, uGrain: { value: w.grain ?? 0 }, uCorr: { value: w.corr ?? 0 },
    uBare: { value: new THREE.Color(w.bare ?? "#6e6a62") }, uRustCol: { value: new THREE.Color(w.rustCol ?? "#6a3a1e") },
    uDustCol: { value: new THREE.Color(w.dustCol ?? "#b49a76") }, uMudCol: { value: new THREE.Color(w.mudCol ?? "#5a4230") },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float edge; varying vec3 vOP; varying vec3 vON; varying float vEdge;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOP = position; vON = normal; vEdge = edge;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + DECL)
      .replace("#include <map_fragment>", "#include <map_fragment>\n" + FRAG)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + wRoughAdd, 0.05, 1.0);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = clamp(metalnessFactor + chip * 0.5, 0.0, 1.0);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = wPerturb(-vViewPosition, normal, vec2(dFdx(wHeight), dFdy(wHeight)) * uBump * 0.02, faceDirection);");
  };
  m.customProgramCacheKey = () => "worn1";
  cache.set(key, m);
  return m;
};

/** per-vertex `edge` = 1 on narrow faces (bevels, bolts, louvre lips, small parts), 0 on broad panels */
export const addEdge = (g: THREE.BufferGeometry, narrow = 0.035) => {
  const src = g.index ? g.toNonIndexed() : g, p = src.attributes.position, n = p.count, e = new Float32Array(n);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a), longest = Math.max(ab, bc, ca);
    const area = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;
    const alt = (2 * area) / Math.max(longest, 1e-6), v = alt < narrow ? 1 : alt < narrow * 3 ? 0.4 : 0;
    e[i] = e[i + 1] = e[i + 2] = v;
  }
  src.setAttribute("edge", new THREE.BufferAttribute(e, 1));
  return src;
};
/** constant edge attribute (code-built geometry) */
export const edgeConst = (g: THREE.BufferGeometry, v = 0) => { g.setAttribute("edge", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };

// ---------------- presets ----------------
const PM = "tex/PaintedMetal004/PaintedMetal004_1K-JPG_Roughness.jpg", WOOD = "tex/wood_planks_dirt/wood_planks_dirt_diff_1k.jpg", RUB = "tex/Rubber004/Rubber004_1K-JPG_Color.jpg";
export const W = {
  armyPaint: (ground = 0) => worn({ color: "#6c6d48", rough: 0.62, det: PM, detS: 1.4, detK: 0.25, detMean: 0.45, wear: 0.65, bare: "#6b665c", rust: 0.45, scratch: 0.6, dust: 0.6, mud: 0.75, ground }),
  armyPaintDark: (ground = 0) => worn({ color: "#575a3a", rough: 0.66, det: PM, detS: 1.4, detK: 0.25, detMean: 0.45, wear: 0.6, bare: "#6b665c", rust: 0.5, scratch: 0.5, dust: 0.55, mud: 0.8, ground }),
  steel: (ground = 0) => worn({ color: "#3b3a36", rough: 0.55, metal: 0.6, wear: 0.4, bare: "#8a857a", rust: 0.6, scratch: 0.6, dust: 0.45, mud: 0.7, ground }),
  blued: () => worn({ color: "#25262a", rough: 0.4, metal: 0.75, wear: 0.55, bare: "#9a958a", rust: 0.15, scratch: 0.8, dust: 0.2, mud: 0, ground: -5 }),
  rubber: (ground = 0) => worn({ color: "#2a2725", rough: 0.92, det: RUB, detS: 3, detK: 0.4, detMean: 0.2, wear: 0, rust: 0, scratch: 0, dust: 0.7, dustCol: "#a89070", mud: 0.6, ground }),
  wood: (col = "#8a6c4c", ground = 0) => worn({ color: col, rough: 0.85, det: WOOD, detS: 0.9, detK: 0.55, detMean: 0.32, wear: 0.25, bare: "#a8a29a", rust: 0.1, rustCol: "#3a2c20", scratch: 0.2, dust: 0.5, mud: 0.4, ground, grain: 0.55 }),
  corr: (ground = 0) => worn({ color: "#8f8e88", rough: 0.5, metal: 0.7, det: PM, detS: 2, detK: 0.3, detMean: 0.45, wear: 0.15, bare: "#b0aea6", rust: 0.7, rustCol: "#7a4422", scratch: 0.2, dust: 0.45, mud: 0.2, ground, corr: 1, bump: 1 }),
  galv: (ground = 0) => worn({ color: "#8d8e8a", rough: 0.45, metal: 0.75, det: PM, detS: 2, detK: 0.3, detMean: 0.45, wear: 0.2, bare: "#b0aea6", rust: 0.55, rustCol: "#7a4a26", scratch: 0.3, dust: 0.4, mud: 0.3, ground }),
  paint: (col: string, ground = 0) => worn({ color: col, rough: 0.75, det: PM, detS: 1.2, detK: 0.25, detMean: 0.45, wear: 0.45, bare: "#9a9286", rust: 0.25, scratch: 0.3, dust: 0.45, mud: 0.3, ground }),
  stone: () => worn({ color: "#a08a72", rough: 0.95, det: "tex/rustic_stone_wall/rustic_stone_wall_diff_1k.jpg", detS: 0.6, detK: 0.9, detMean: 0.3, wear: 0, rust: 0, scratch: 0, dust: 0.3, mud: 0.2 }),
  leather: () => worn({ color: "#3a2416", rough: 0.75, wear: 0.3, bare: "#6a4a32", rust: 0, scratch: 0.4, dust: 0.3, mud: 0 }),
};
