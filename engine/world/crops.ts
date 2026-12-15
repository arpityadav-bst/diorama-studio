// set.crops: fields of standing plants with real volume, general for any crop (wheat, corn, grass, reeds, flowers):
// instanced three-plane cards, each a painted clump (world/croptex.ts), jittered rows, per-card colour, wind sway
// (two gust frequencies, tips move most), alpha-cut shadows so the field shades itself, trampled trails (flattened,
// tilted, darker) along `trails` or along the plan's creature paths (`trailsFrom: "creatures"`), lens-clear discs
// (`clear`) and kept-clear boxes (roads, buildings, placed things). Ported from the Emu War paddock as data.
//   { kind, area: [x0, x1, z0, z1], density (cards per m2), height (x), color, bloom, fine: [[x, z, r]], trails, trailWidth, clear }
import * as THREE from "three";
import { PLAN } from "../core/plan";
import { rng } from "../core/paint";
import { cropTex, CROP } from "./croptex";
import { terrainH } from "./registry";
import type { Box4, XZ } from "./keys";

export type CropSpec = {
  kind?: string; area: Box4; density?: number; height?: number; color?: string; bloom?: string; seed?: number;
  fine?: [number, number, number][]; trails?: XZ[][]; trailWidth?: number; trailsFrom?: "creatures"; clear?: [number, number, number][];
};
const CAP = 120000;
export const WIND = { t: { value: 0 } };

const cardGeo = (w: number, h: number) => {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(w, h, 1, 2); p.translate(0, h / 2, 0); p.rotateY((i * Math.PI) / 3);
    const pp = p.attributes.position, nn = p.attributes.normal, uu = p.attributes.uv, o = pos.length / 3;
    for (let k = 0; k < pp.count; k++) {
      pos.push(pp.getX(k), pp.getY(k), pp.getZ(k));
      const v = new THREE.Vector3(nn.getX(k) * 0.45, 0.9, nn.getZ(k) * 0.45).normalize(); nor.push(v.x, v.y, v.z); // bent up: soft, even light
      uv.push(uu.getX(k), uu.getY(k));
    }
    const ix = p.index!; for (let k = 0; k < ix.count; k++) idx.push(ix.getX(k) + o);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
};
const sway = (sh: THREE.WebGLProgramParametersWithUniforms) => {
  sh.uniforms.uWT = WIND.t;
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWT;")
    .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
      {
        vec3 ip = instanceMatrix[3].xyz; float tip = uv.y * uv.y;
        float gust = 0.5 + 0.5 * sin(uWT * 0.7 + ip.x * 0.045 - ip.z * 0.03);
        vec3 ww = vec3(1.0, 0.0, 0.35) * (sin(uWT * 1.9 + ip.x * 0.31 + ip.z * 0.17) * (0.05 + 0.07 * gust) + sin(uWT * 4.3 + ip.z * 0.9 + ip.x * 0.4) * 0.018) * tip;
        vec3 wl = transpose(mat3(instanceMatrix)) * ww; wl /= max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-4);
        transformed += wl; transformed.y -= 0.03 * tip * gust;
      }`);
};
/** the trails: the plan's own, else the creature paths ([f, x, z] or [f, x, y, z, yaw] rows) */
const trailsOf = (C: CropSpec): { pts: XZ[]; w: number }[] => {
  const w = C.trailWidth ?? 1.3, out = (C.trails ?? []).map((pts) => ({ pts, w }));
  if (C.trailsFrom === "creatures") for (const c of ((PLAN as unknown as { creatures?: { path?: number[][]; width?: number }[] })?.creatures ?? [])) {
    const rows = c.path ?? [];
    if (rows.length > 1) out.push({ pts: rows.map((r) => (r.length >= 5 ? [r[1], r[3]] : [r[1], r[2]]) as XZ), w: c.width ?? w });
  }
  return out;
};
const segDist = (T: { pts: XZ[]; w: number }[], x: number, z: number) => {
  let d = 1e9;
  for (const t of T) for (let i = 0; i < t.pts.length - 1; i++) {
    const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u) / t.w);
  }
  return d;
};

/** build one crop field; keep = boxes no card stands in (roads, buildings, placed things) */
export const buildCrop = (root: THREE.Object3D, C: CropSpec, keep: Box4[]) => {
  const kind = CROP[C.kind ?? "wheat"] ? C.kind ?? "wheat" : "wheat", K = CROP[kind], R = rng(C.seed ?? 1932), [x0, x1, z0, z1] = C.area;
  let step = C.density ? 1 / Math.sqrt(C.density) : K.step;
  const est = ((x1 - x0) * (z1 - z0)) / (step * step);
  if (est > CAP) step *= Math.sqrt(est / CAP); // stay renderable: never more than ~120k cards per field
  const T = trailsOf(C), geo = cardGeo(K.w, K.h), H = C.height ?? 1, tint = new THREE.Color(C.color ?? "#ffffff");
  const stepAt = (x: number, z: number) => ((C.fine ?? []).some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r) ? step * 0.75 : step);
  const lists: THREE.Matrix4[][] = [[], [], []], cols: THREE.Color[][] = [[], [], []];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let n = 0;
  for (let z = z1 - 0.1; z > z0 && n < CAP; ) {
    const sz = stepAt(x0, z);
    for (let x = x0; x < x1 && n < CAP; ) {
      const st = stepAt(x, z), jx = x + (R() - 0.5) * st * 0.9, jz = z + (R() - 0.5) * st * 0.9;
      x += st;
      if ((C.clear ?? []).some(([cx, cz, r]) => Math.hypot(jx - cx, jz - cz) < r)) continue;
      if (keep.some(([a, b, c, d]) => jx > a && jx < b && jz > c && jz < d)) continue;
      const td = T.length ? segDist(T, jx, jz) : 9, flat = td < 1 ? 1 - td : 0, edge = Math.min(1, Math.min(jz - z0, z1 - jz, jx - x0, x1 - jx) / 1.2);
      const h = H * (0.95 + 0.25 * R()) * (1 - K.flat * flat) * (0.75 + 0.25 * edge);
      e.set((R() - 0.5) * 0.12 + flat * (0.9 + 0.5 * R()) * (R() < 0.5 ? 1 : -1), R() * Math.PI * 2, (R() - 0.5) * 0.12 + flat * (R() - 0.5) * 0.8, "YXZ");
      q.setFromEuler(e); s.set(1, h, 1); p.set(jx, terrainH(jx, jz) - 0.02, jz);
      const k = Math.floor(R() * 3);
      lists[k].push(new THREE.Matrix4().compose(p, q, s));
      const v = 0.82 + 0.3 * R() - 0.18 * flat;
      cols[k].push(new THREE.Color(v * (1.0 + 0.06 * (R() - 0.5)), v * (0.97 + 0.06 * (R() - 0.5)), v * (0.9 + 0.1 * (R() - 0.5))).multiply(tint));
      n++;
    }
    z -= sz * (0.9 + 0.2 * R());
  }
  lists.forEach((ms, k) => {
    if (!ms.length) return;
    const map = cropTex(kind, k, K.hue, C.bloom); map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.82, color: kind === "wheat" ? "#f3e2b8" : "#ffffff" });
    mat.onBeforeCompile = (sh) => { sway(sh); sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")); };
    mat.customProgramCacheKey = () => "crop";
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide });
    dm.onBeforeCompile = sway; dm.customProgramCacheKey = () => "cropD";
    const im = new THREE.InstancedMesh(geo, mat, ms.length);
    ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cols[k][i]); });
    im.name = `crop_${kind}_grass`; // soft for the probe's supports (an animal walks through it, not on it)
    im.customDepthMaterial = dm; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    root.add(im);
  });
  return n;
};
/** every crop field; returns the per-frame wind update */
export const buildCrops = (root: THREE.Object3D, list: CropSpec[], keep: Box4[]) => {
  for (const C of list) buildCrop(root, C, keep);
  return (f: number, fps: number) => { WIND.t.value = f / fps; };
};
