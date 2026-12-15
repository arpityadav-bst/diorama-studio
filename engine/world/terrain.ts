// Terrain mesh and its ground material (the STYLE defaults: textured ground, never a flat lawn). One shader blends,
// in world space: olive grass with straw patches and worn dirt, a sand or mud shore band at the waterline, rock on
// steep slopes and high ground (triplanar, so cliffs never stretch), and snow above the snow line (off with
// terrain.snowline false). Colour comes from tints; the CC0 scans only give detail (Ghost Army rule).
import * as THREE from "three";
import { tex } from "../core/assets";
import { TerrainSpec } from "./keys";

const scan = (id: string, res = "1k") => tex(`tex/${id}/${id}_diff_${res}.jpg`, true);
export const TINTS = { grass: "#7f8a4c", dry: "#a39a62", dirt: "#8f7656", rock: "#8a8274", snow: "#eef1f5", shore: "#b9a684" };

export const terrainMaterial = (T: TerrainSpec, snowline: number, shoreY: number, rockY = 0) => {
  const t = { ...TINTS, ...(T.tints ?? {}) };
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, map: scan("sparse_grass", "2k") });
  const U = {
    tDirt: { value: scan("brown_mud_dry") }, tRock: { value: scan("rock_wall_08") }, tAer: { value: scan("aerial_grass_rock", "2k") },
    cGrass: { value: new THREE.Color(t.grass) }, cDry: { value: new THREE.Color(t.dry) }, cDirt: { value: new THREE.Color(t.dirt) },
    cRock: { value: new THREE.Color(t.rock) }, cSnow: { value: new THREE.Color(t.snow) }, cShore: { value: new THREE.Color(t.shore) },
    uSnow: { value: snowline }, uRockY: { value: rockY }, uRockSlope: { value: T.rockSlope ?? 0.42 }, uShore: { value: shoreY },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGW; varying vec3 vGN;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D tDirt, tRock, tAer; uniform vec3 cGrass, cDry, cDirt, cRock, cSnow, cShore; uniform float uSnow, uRockY, uRockSlope, uShore;
varying vec3 vGW; varying vec3 vGN;
float tH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tH(i), tH(i + vec2(1, 0)), f.x), mix(tH(i + vec2(0, 1)), tH(i + vec2(1, 1)), f.x), f.y); }
float tF(vec2 p){ return 0.55 * tN(p) + 0.3 * tN(p * 2.13 + 7.1) + 0.15 * tN(p * 4.7 + 3.3); }
float lumT(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 detail(sampler2D s, vec2 uv, vec3 tint, float k){ vec3 c = texture2D(s, uv).rgb; float a = lumT(textureLod(s, vec2(0.5), 12.0).rgb);
  return tint * mix(1.0, lumT(c) / max(a, 0.02), k) * mix(vec3(1.0), c / max(lumT(c), 0.01), 0.12); }`)
      .replace("#include <map_fragment>", `{
        vec2 gp = vGW.xz; vec3 n = normalize(vGN); float slope = 1.0 - n.y, y = vGW.y;
        float n1 = tF(gp * 0.35 + 4.0), n2 = tF(gp * 0.9 + 5.0);
        vec3 g = detail(map, gp / 1.6, cGrass, 0.7);
        g = mix(g, detail(map, gp / 1.3 + 0.37, cDry, 0.7), smoothstep(0.38, 0.74, n1));
        g = mix(g, detail(tAer, gp / 5.0, mix(cGrass, cRock, 0.35), 0.8), smoothstep(0.15, 0.32, slope) * 0.55);
        g = mix(g, detail(tDirt, gp / 1.4, cDirt, 0.6), smoothstep(0.66, 0.84, n2) * 0.7);
        vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
        vec3 rk = detail(tRock, vGW.zy / 2.2, cRock, 0.9) * w.x + detail(tRock, gp / 2.2, cRock, 0.9) * w.y + detail(tRock, vGW.xy / 2.2, cRock, 0.9) * w.z;
        float rock = smoothstep(uRockSlope - 0.08, uRockSlope + 0.08, slope + (n2 - 0.5) * 0.3);
        if (uRockY > 0.0) rock = max(rock, smoothstep(uRockY, uRockY * 1.3, y + (n1 - 0.5) * 0.6) * 0.85);
        g = mix(g, rk, rock);
        float shore = 1.0 - smoothstep(uShore + 0.04, uShore + 0.16 + n2 * 0.08, y);
        g = mix(g, detail(tDirt, gp / 1.2, cShore, 0.5) * mix(1.0, 0.72, 1.0 - smoothstep(uShore - 0.1, uShore + 0.02, y)), shore * (1.0 - rock));
        if (uSnow > 0.0) g = mix(g, cSnow * (0.93 + 0.07 * n2), smoothstep(uSnow, uSnow + 0.35, y + (n1 - 0.5) * 0.7) * (1.0 - smoothstep(0.55, 0.85, slope)));
        g *= 0.9 + 0.2 * tN(gp * 2.2);
        diffuseColor.rgb *= g; }`)
      .replace("#include <aomap_fragment>", "");
  };
  m.customProgramCacheKey = () => "terrain" + JSON.stringify(t) + snowline + shoreY + rockY;
  return m;
};

/** the terrain mesh over terrain.size (default 120 x 120) at terrain.res cells a side (default 220) */
export const terrainMesh = (T: TerrainSpec, h: (x: number, z: number) => number, snowline: number, shoreY: number, rockY = 0) => {
  const [W, D] = T.size ?? [120, 120], [cx, cz] = T.center ?? [0, 0], res = T.res ?? 220;
  const g = new THREE.PlaneGeometry(W, D, res, Math.round((res * D) / W)).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz; p.setXYZ(i, x, h(x, z), z); }
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, terrainMaterial(T, snowline, shoreY, rockY));
  mesh.name = "ground_terrain"; mesh.receiveShadow = true; mesh.castShadow = true;
  return mesh;
};
