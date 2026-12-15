// Stylised water (the STYLE default for every water body): colour by depth (shallow teal to deep blue-green from the
// real ground under each point), soft see-through edges where it meets the shore, a foam line along shores and
// walls (broken by noise, drifting slowly), and gentle waves in the normals only (the surface stays flat, so boats
// float exactly at the level). No floor rings, ever (LESSONS 2). The level is keyed, so locks, tides and floods
// rise and fall from plan.json alone; the registry answers waterAt() for floating boats.
import * as THREE from "three";
import { addWater } from "./registry";
import { Box4, Keyed, XZ, evalKeyed } from "./keys";

const inPoly = (x: number, z: number, P: XZ[]) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
};
const polyEdge = (x: number, z: number, P: XZ[]) => {
  let d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const A = P[j], B = P[i], dx = B[0] - A[0], dz = B[1] - A[1], t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    d = Math.min(d, Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t));
  }
  return d;
};
export type Body = { box?: Box4; poly?: XZ[]; yaw?: number; c?: XZ; level: Keyed; floor?: number; deep?: string; shallow?: string; foam?: number; waves?: number; clear?: number };

const TIME = { value: 0 };
const waterMaterial = (B: Body) => {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.14, metalness: 0, transparent: true, depthWrite: true });
  const U = { cDeep: { value: new THREE.Color(B.deep ?? "#24586a") }, cShallow: { value: new THREE.Color(B.shallow ?? "#5fa3a0") }, uFoam: { value: B.foam ?? 0.09 }, uWave: { value: B.waves ?? 1 }, uClear: { value: B.clear ?? 0 }, uTime: TIME };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aGround; attribute float aEdge; varying float vGround; varying float vEdge; varying vec3 vWW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGround = aGround; vEdge = aEdge; vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform vec3 cDeep, cShallow; uniform float uFoam, uWave, uTime, uClear; varying float vGround; varying float vEdge; varying vec3 vWW;
float wH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wH(i), wH(i + vec2(1, 0)), f.x), mix(wH(i + vec2(0, 1)), wH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace("#include <map_fragment>", `
        float wd = max(vWW.y - vGround, 0.0);
        vec3 wc = mix(cShallow, cDeep, smoothstep(0.0, 0.55, wd));
        float br = wN(vWW.xz * 7.0 + vec2(uTime * 0.25, -uTime * 0.18)) * 0.6 + wN(vWW.xz * 15.0 - uTime * 0.3) * 0.4;
        float foam = max(1.0 - smoothstep(0.0, uFoam, wd), 1.0 - smoothstep(0.0, uFoam * 1.3, vEdge));
        foam = smoothstep(0.35, 0.7, foam * (0.55 + 0.6 * br));
        wc = mix(wc, vec3(0.93, 0.95, 0.94), foam * 0.85);
        diffuseColor.rgb = wc;
        diffuseColor.a = mix(0.72, 0.94, smoothstep(0.0, 0.4, wd)) * (1.0 - 0.6 * uClear * (1.0 - foam)) * smoothstep(0.0, 0.025, wd + foam * 0.02);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec2 q = vWW.xz * 3.2; float e = 0.06, t = uTime * 0.6;
          float a = wN(q + vec2(t, t * 0.7)) + 0.5 * wN(q * 2.3 - vec2(t * 0.8, -t));
          float ax = wN(q + vec2(e, 0.0) + vec2(t, t * 0.7)) + 0.5 * wN((q + vec2(e, 0.0)) * 2.3 - vec2(t * 0.8, -t));
          float az = wN(q + vec2(0.0, e) + vec2(t, t * 0.7)) + 0.5 * wN((q + vec2(0.0, e)) * 2.3 - vec2(t * 0.8, -t));
          vec3 pw = vec3(-(ax - a) / e, 0.0, -(az - a) / e) * 0.035 * uWave;
          normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz); }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, foam);");
  };
  m.customProgramCacheKey = () => "water" + (B.deep ?? "") + (B.shallow ?? "") + (B.foam ?? "") + (B.waves ?? "") + (B.clear ?? "");
  return m;
};

/** a water body: a grid over its box or polygon (cells about 0.2), each vertex knowing the ground under it and its
 *  distance to the body's edge; ground(x, z) is the bed (the canal floor, or the terrain) */
export const waterBody = (id: string, B: Body, ground: (x: number, z: number) => number) => {
  const yaw = B.yaw ?? 0, c = B.c ?? [0, 0];
  const toLocal = (x: number, z: number): XZ => { const dx = x - c[0], dz = z - c[1], co = Math.cos(yaw), s = Math.sin(yaw); return [c[0] + dx * co - dz * s, c[1] + dx * s + dz * co]; };
  const box = B.box ?? (() => { const P = B.poly!; return [Math.min(...P.map((p) => p[0])), Math.max(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[1]))] as Box4; })();
  const [x0, x1, z0, z1] = box, nx = Math.min(240, Math.max(2, Math.ceil((x1 - x0) / 0.2))), nz = Math.min(240, Math.max(2, Math.ceil((z1 - z0) / 0.2)));
  const inside = (lx: number, lz: number) => (B.poly ? inPoly(lx, lz, B.poly) : lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1);
  const pos: number[] = [], gr: number[] = [], ed: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const lx = x0 + ((x1 - x0) * i) / nx, lz = z0 + ((z1 - z0) * j) / nz;
    const co = Math.cos(-yaw), s = Math.sin(-yaw), dx = lx - c[0], dz = lz - c[1], wx = c[0] + dx * co - dz * s, wz = c[1] + dx * s + dz * co;
    pos.push(wx, 0, wz); gr.push(ground(wx, wz));
    ed.push(B.poly ? polyEdge(lx, lz, B.poly) : Math.min(lx - x0, x1 - lx, lz - z0, z1 - lz));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
    const cx = x0 + ((x1 - x0) * (i + 0.5)) / nx, cz = z0 + ((z1 - z0) * (j + 0.5)) / nz;
    if (inside(cx, cz)) idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aGround", new THREE.Float32BufferAttribute(gr, 1));
  g.setAttribute("aEdge", new THREE.Float32BufferAttribute(ed, 1)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, waterMaterial(B));
  mesh.name = "water_" + id; mesh.receiveShadow = true; mesh.renderOrder = 2;
  addWater(id, (x, z) => { const [lx, lz] = toLocal(x, z); return inside(lx, lz); }, B.level);
  return { mesh, update: (f: number, fps: number) => { mesh.position.y = evalKeyed(B.level, f); TIME.value = f / fps; } };
};
