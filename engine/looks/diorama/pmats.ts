// Dog-house Short: muted near-real surfaces for the exported v6 props and garden pieces (Ghost Army rule: colour
// from tints, the CC0 scans only give detail). triMat() box-projects a scan in the object's own space (so a house
// that is carried, tipped or shrunk keeps its grain), then multiplies the tint. matFor() picks by v6 material name.
import * as THREE from "three";
import { tex } from "../../core/assets";
import { mute } from "./mats2";

const cache = new Map<string, THREE.Material>();
type Opt = { rough?: number; scale?: number; detail?: number; opacity?: number; metal?: number; side?: THREE.Side };
/** scan id: Poly Haven folder (diff_1k) or ambientCG folder (1K-JPG_Color) under public/assets/tex */
const RES2K = new Set(["cobblestone_floor_08", "sparse_grass", "aerial_grass_rock", "dry_mud_field_001"]);
const scan = (id: string) => (/^[A-Z]/.test(id) ? tex(`tex/${id}/${id}_1K-JPG_Color.jpg`, true) : tex(`tex/${id}/${id}_diff_${RES2K.has(id) ? "2k" : "1k"}.jpg`, true));
export const triMat = (id: string, tint: string, o: Opt = {}) => {
  const key = [id, tint, JSON.stringify(o)].join("|");
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: tint, roughness: o.rough ?? 0.9, metalness: o.metal ?? 0, side: o.side ?? THREE.DoubleSide,
    transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1 });
  const map = scan(id), sc = o.scale ?? 1, k = o.detail ?? 0.8;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tMap = { value: map };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLP; varying vec3 vLN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLP = position; vLN = normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tMap; varying vec3 vLP; varying vec3 vLN;")
      .replace("#include <map_fragment>", `{
        vec3 n = abs(normalize(vLN)); vec2 uv = n.x > n.y && n.x > n.z ? vLP.zy : (n.y > n.z ? vLP.xz : vLP.xy);
        vec3 t = texture2D(tMap, uv * ${sc.toFixed(3)}).rgb; float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
        float avg = dot(textureLod(tMap, vec2(0.5), 12.0).rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 d = mix(vec3(l), t, 0.35) / max(0.02, avg);
        diffuseColor.rgb *= mix(vec3(1.0), clamp(d, 0.0, 2.5), ${k.toFixed(2)}); }`);
  };
  m.customProgramCacheKey = () => key;
  cache.set(key, m);
  return m;
};
export const plain = (col: string, o: Opt = {}) => {
  const key = "plain|" + col + JSON.stringify(o);
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: col, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, transparent: (o.opacity ?? 1) < 1,
      opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: (o.opacity ?? 1) >= 1 });
    cache.set(key, m);
  }
  return m;
};
/** keep a textured glTF material (Poly Haven models, the plan sheet) but pull its colour toward muted */
export const muted = (src: THREE.Material, sat = 0.72, val = 0.92) => {
  const s = src as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial || s.userData.muted) return src;
  mute(s.color, sat, val); s.userData.muted = true; s.roughness = Math.max(s.roughness, 0.7);
  if (s.map) {
    s.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>",
      `#include <map_fragment>\n{ float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, ${sat.toFixed(2)}); }`); };
    s.customProgramCacheKey = () => "muted" + sat;
  }
  return s;
};

/** material by v6 material name (null = keep the glTF one, muted) */
export const matFor = (name: string): THREE.Material | null => {
  const n = name.replace(/\.\d+$/, "");
  const T: Record<string, () => THREE.Material> = {
    G_Brick: () => triMat("stacked_stone_wall", "#b07a62", { scale: 0.9 }),
    G_Coping: () => triMat("plastered_stone_wall", "#cfc6b4", { scale: 1.2 }),
    G_Fence: () => triMat("wood_planks_dirt", "#8f7a62", { scale: 0.8 }),
    G_Render: () => triMat("PaintedPlaster017", "#d9ccb3", { scale: 0.5, detail: 0.5 }),
    G_Neighbour: () => triMat("PaintedPlaster017", "#d2c2a6", { scale: 0.4, detail: 0.5 }),
    G_Neighbour2: () => triMat("PaintedPlaster017", "#c9b9a5", { scale: 0.4, detail: 0.5 }),
    G_RoofTile: () => triMat("rock_wall_08", "#8a5546", { scale: 1.4 }),
    G_Window: () => plain("#3c4651", { rough: 0.2, metal: 0.1 }),
    G_Glass: () => plain("#8a9aa4", { rough: 0.1, opacity: 0.35, side: THREE.DoubleSide }),
    G_Frame: () => plain("#e2ddd2", { rough: 0.6 }),
    G_Tile: () => triMat("cobblestone_floor_08", "#c3baa8", { scale: 0.7 }),
    G_Tile2: () => triMat("cobblestone_floor_08", "#b3aa98", { scale: 0.7 }),
    G_InFloor: () => triMat("Planks037A", "#b88d62", { scale: 0.9 }),
    G_InWall: () => triMat("PaintedPlaster017", "#e3cfb0", { scale: 0.5, detail: 0.4 }),
    Blanket: () => triMat("Fabric026", "#8c97a3", { scale: 2.5 }),
    G_Rug: () => triMat("Fabric026", "#a2533f", { scale: 2.5 }),
    G_Sideboard: () => triMat("Planks037A", "#7d5a3e", { scale: 1.5 }),
    G_Hedge: () => plain("#5f6a3c", { rough: 0.95 }),
    G_Tuft: () => plain("#7d8048", { rough: 1, side: THREE.DoubleSide }),
    G_Puddle: () => plain("#3e4954", { rough: 0.04, metal: 0.2, opacity: 0.8 }),
    G_Bowl: () => plain("#8e3c32", { rough: 0.4 }),
    G_Pic: () => plain("#6e5a48", { rough: 0.6 }),
    DH_Board: () => triMat("Planks037A", "#a59d90", { scale: 1.3 }),
    DH_Board2: () => triMat("Planks037A", "#9a9286", { scale: 1.3 }),
    DH_Batten: () => triMat("wood_planks_dirt", "#8d8378", { scale: 1.6 }),
    DH_Lid: () => triMat("Planks037A", "#8f877c", { scale: 1.3 }),
    DH_Floor: () => triMat("Planks037A", "#a1907a", { scale: 1.3 }),
    DH_Sill: () => triMat("Planks037A", "#d0b48a", { scale: 1.3 }),
    DH_Brick: () => triMat("stacked_stone_wall", "#a3604c", { scale: 2 }),
    DH_Foam: () => plain("#cdbfae", { rough: 0.95 }),
    DH_Ply: () => triMat("Planks037A", "#d8bd92", { scale: 1.0, detail: 0.5 }),
    DH_Flap: () => triMat("Rubber004", "#47433e", { scale: 2 }),
    DH_HB: () => triMat("Planks037A", "#a87b52", { scale: 1.3 }),
    DH_HBIn: () => triMat("Planks037A", "#c09a6e", { scale: 1.3 }),
    DH_Trim: () => triMat("Planks037A", "#e0cfae", { scale: 1.3 }),
    DH_Shingle: () => triMat("rock_wall_08", "#6f5a4c", { scale: 2 }),
    StrawBase: () => triMat("withered_grass", "#d6b46a", { scale: 2.5 }),
    BaleMat: () => triMat("withered_grass", "#d2b064", { scale: 2.5 }),
    Snow: () => plain("#f2f5fa", { rough: 0.7 }),
  };
  const f = T[n];
  return f ? f() : null;
};
