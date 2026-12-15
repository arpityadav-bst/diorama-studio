// Diorama set "garden": a muted lawn (olive grass with worn straw patches, colour from tints), far layers (cypress
// and broadleaf rows to a hazy ridge, simple neighbour houses) and near-lens clutter (tufts, stones) kept off the
// action areas, plus placed CC0 models. Every number comes from plan.set (defaults below = the dog-house garden).
import * as THREE from "three";
import { phSet, pbr, instModel } from "../../core/assets";
import { rng } from "../../core/paint";
import { triMat } from "./pmats";

// a ring is a LINE of n trees from (x0, z0) to (x1, z1), jittered 1 unit either side (a hedge row, not a filled box);
// trees are garden-sized (5 to 13 units tall): scale them with treeScale for other worlds, or use a world set's forests
type Ring = [x0: number, z0: number, x1: number, z1: number, n: number];
type Box = [x0: number, x1: number, z0: number, z1: number];
export type GardenSpec = {
  seed?: number; lawn?: [string, string]; rings?: Ring[]; treeScale?: number; houses?: [x: number, z: number, yaw: number][];
  near?: { area: Box; keepOut: Box[]; minX?: number; tufts?: number; stones?: number; stoneEdge?: [number, number] };
  models?: [id: string, x: number, y: number, z: number, yaw: number, scale: number][]; ridge?: string;
};

const lawnMaterial = (tA: string, tB: string) => {
  const A = phSet("sparse_grass", "2k"), B = phSet("brown_mud_dry", "1k");
  const m = pbr(A, { rough: 1, ns: 0.9 });
  const U = { gMapB: { value: B.map }, gTintA: { value: new THREE.Color(tA) }, gTintB: { value: new THREE.Color(tB) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D gMapB; uniform vec3 gTintA, gTintB; varying vec3 vGW;
float gHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y); }
float gFbm(vec2 p){ return 0.55 * gNoise(p) + 0.3 * gNoise(p * 2.13 + 7.1) + 0.15 * gNoise(p * 4.7 + 3.3); }`)
      .replace("#include <map_fragment>", `
        vec2 gp = vGW.xz; const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
        vec3 ta = texture2D(map, gp / 1.6).rgb, tb = texture2D(gMapB, gp / 1.4).rgb;
        vec3 ca = gTintA * mix(dot(ta, LW) / 0.051, 1.0, 0.3) * mix(vec3(1.0), ta / max(dot(ta, LW), 0.01), 0.15);
        vec3 cb = gTintB * mix(dot(tb, LW) / 0.12, 1.0, 0.3);
        float straw = gFbm(gp * 0.35 + 4.0);
        ca = mix(ca * vec3(0.9, 0.96, 0.82), ca * vec3(1.14, 1.03, 0.78), smoothstep(0.35, 0.72, straw));
        float worn = smoothstep(0.62, 0.8, gFbm(gp * 0.5)) * 0.8;
        vec3 gc = mix(ca, cb, worn); gc *= 0.9 + 0.2 * gNoise(gp * 2.2);
        diffuseColor.rgb *= gc;`)
      .replace("#include <aomap_fragment>", "");
  };
  m.customProgramCacheKey = () => "lawn" + tA + tB;
  return m;
};

const inst = (root: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, ms: THREE.Matrix4[], cast = true) => {
  const im = new THREE.InstancedMesh(g, m, ms.length); ms.forEach((x, i) => im.setMatrixAt(i, x));
  im.castShadow = cast; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; root.add(im);
};
const at = (x: number, y: number, z: number, sx: number, sy: number, sz = sx, yaw = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, sy, sz));

export const buildGarden = (root: THREE.Object3D, S: GardenSpec) => {
  const R = rng(S.seed ?? 712), [tA, tB] = S.lawn ?? ["#8f8f55", "#a99272"];
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), lawnMaterial(tA, tB));
  lawn.position.y = -0.008; lawn.receiveShadow = true; root.add(lawn);
  const cyp = new THREE.ConeGeometry(1, 1, 9, 1).translate(0, 0.5, 0), dark = new THREE.MeshStandardMaterial({ color: "#3e4630", roughness: 1 });
  const crown = new THREE.IcosahedronGeometry(1, 1), leaf = new THREE.MeshStandardMaterial({ color: "#55603c", roughness: 1, flatShading: true });
  const trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], cyps: THREE.Matrix4[] = [];
  for (const [x0, z0, x1, z1, n] of S.rings ?? []) {
    for (let i = 0; i < n; i++) {
      const k = (i + R() * 0.6) / n, x = x0 + (x1 - x0) * k + (R() - 0.5) * 2, z = z0 + (z1 - z0) * k + (R() - 0.5) * 2, t = S.treeScale ?? 1;
      if (R() < 0.55) cyps.push(at(x, 0, z, (0.9 + R() * 0.7) * t, (7 + R() * 6) * t));
      else { const s = (2.2 + R() * 2) * t; crowns.push(at(x, 3 * t + s * 0.8, z, s, s * 1.1, s, R() * 6)); trunks.push(at(x, 0, z, 0.25 * t, 3.2 * t + s * 0.6)); }
    }
  }
  inst(root, cyp, dark, cyps); inst(root, crown, leaf, crowns); inst(root, new THREE.CylinderGeometry(1, 1.2, 1, 6).translate(0, 0.5, 0), triMat("wood_planks_dirt", "#5a4a3a"), trunks);
  const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), roof = new THREE.ConeGeometry(0.75, 0.5, 4, 1).rotateY(Math.PI / 4).translate(0, 0.25, 0);
  const walls: THREE.Matrix4[] = [], roofs: THREE.Matrix4[] = [];
  for (const [x, z, yaw] of S.houses ?? []) {
    const w = 7 + R() * 4, d = 6 + R() * 3, h = 5 + R() * 2;
    walls.push(at(x, 0, z, w, h, d, yaw)); roofs.push(at(x, h, z, w * 1.05, 3, d * 1.05, yaw));
  }
  inst(root, body, triMat("PaintedPlaster017", "#cdbda4", { scale: 0.3, detail: 0.4 }), walls);
  inst(root, roof, triMat("rock_wall_08", "#80524a", { scale: 0.5 }), roofs);
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(140, 150, 9, 48, 1, true).translate(0, 2.5, 0), new THREE.MeshStandardMaterial({ color: S.ridge ?? "#6d7350", roughness: 1, side: THREE.BackSide })));
  const N = S.near;
  if (N) {
    const [ax0, ax1, az0, az1] = N.area, minX = N.minX ?? -Infinity;
    const clear = (x: number, z: number) => x > minX && !N.keepOut.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const tufts: [number, number, number, number, number][] = [], stones: [number, number, number, number, number][] = [];
    for (let i = 0; i < (N.tufts ?? 260); i++) { const x = ax0 + R() * (ax1 - ax0), z = az0 + R() * (az1 - az0); if (clear(x, z)) tufts.push([x, 0, z, R() * 6, 0.35 + R() * 0.35]); }
    const [ex, ez] = N.stoneEdge ?? [ax1 - 1, az0 + 0.4];
    for (let i = 0; i < (N.stones ?? 26); i++) { const x = R() < 0.5 ? ex + R() * 0.7 : ax0 + R() * (ax1 - ax0), z = R() < 0.5 ? ez - R() * 0.5 : az0 + R() * (az1 - az0); if (clear(x, z)) stones.push([x, 0, z, R() * 6, 0.05 + R() * 0.08]); }
    instModel(root, "grass_medium_01", tufts, true, (m) => { (m as THREE.MeshStandardMaterial).color.set("#b5ad7a"); });
    instModel(root, "rock_07", stones, true, (m) => { (m as THREE.MeshStandardMaterial).color.set("#b8ad98"); });
  }
  for (const [id, x, y, z, yaw, s] of S.models ?? []) instModel(root, id, [[x, y, z, yaw, s]]);
};
