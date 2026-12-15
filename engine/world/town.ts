// Simple buildings and towns (set.buildings, set.towns): plaster boxes on a plinth that meets sloping ground, gable,
// hip or flat roofs with eaves, rows of dark windows per storey and a door, colours from a muted palette.
//   building: { at: [x, z], yaw, size: [w, d, h], roof, color, roofColor, id }  (id makes it animatable / frameable)
//   town:     { area: [x0, x1, z0, z1], n, seed, size: [min, max], palette, roofs } scattered on dry, gentle ground,
//             clear of water, canals, roads' keep-outs and each other.
import * as THREE from "three";
import { BuildingSpec, TownSpec, Box4, rand, SCALE } from "./keys";
import { groundAt, terrainH, waterAt, register, addSolid } from "./registry";
import { surface, boxAt } from "./mats";

const PALETTE = ["#d8cbb2", "#cdbb9c", "#e0d3bd", "#c9b8a6", "#d6c3a0", "#bfc0b0", "#e3d9c6"];
const ROOFS = ["#8a5546", "#7a4c40", "#94604c", "#6f5a4c", "#8b6a55"];
const gable = (w: number, d: number, h: number) => {
  const s = new THREE.Shape(); s.moveTo(-d / 2 - 0.04, 0); s.lineTo(d / 2 + 0.04, 0); s.lineTo(0, h); s.lineTo(-d / 2 - 0.04, 0);
  return new THREE.ExtrudeGeometry(s, { depth: w + 0.08, bevelEnabled: false }).translate(0, 0, -(w + 0.08) / 2).rotateY(Math.PI / 2);
};
let winMat: THREE.Material | null = null;

export const building = (root: THREE.Object3D, B: BuildingSpec, i: number) => {
  const u = SCALE.fac, [w, d, h] = B.size, yaw = ((B.yaw ?? 0) * Math.PI) / 180, [x, z] = B.at, g = new THREE.Group();
  const c = Math.cos(yaw), s = Math.sin(yaw), corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => groundAt(x + (a * w * c + b * d * s) / 2, z + (-a * w * s + b * d * c) / 2));
  const lo = Math.min(...corners), hi = Math.max(...corners);
  const pl = Math.min(0.04 * u, h * 0.25); // plinth lip, at most a quarter of a low slab
  g.position.set(x, lo - pl, z); g.rotation.y = yaw; g.name = B.id ?? `bld_${i}`;
  const wallH = h + (hi - lo);
  g.add(boxAt(`bld_plinth_${i}`, [w + pl, hi - lo + 2 * pl, d + pl], [0, 0, 0], 0, surface("stone", "#a89c88")));
  g.add(boxAt(`bld_wall_${i}`, [w, wallH, d], [0, pl, 0], 0, surface("plaster", B.color ?? PALETTE[i % PALETTE.length])));
  const roofMat = surface("roof", B.roofColor ?? ROOFS[i % ROOFS.length]), top = wallH + pl;
  if ((B.roof ?? "gable") === "gable") { const r = new THREE.Mesh(gable(w, d, Math.min(w, d) * 0.45), roofMat); r.position.y = top; r.castShadow = r.receiveShadow = true; r.name = `bld_roof_${i}`; g.add(r); }
  else if (B.roof === "hip") { const r = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0), roofMat); r.scale.set(w + 0.1, Math.min(w, d) * 0.4, d + 0.1); r.position.y = top; r.castShadow = r.receiveShadow = true; r.name = `bld_roof_${i}`; g.add(r); }
  else { const t = Math.min(0.05 * u, 0.3 * h); g.add(boxAt(`bld_roof_${i}`, [w + pl, t, d + pl], [0, top - t, 0], 0, roofMat)); } // a flat roof is the wall top: a slab walks at h
  if (h < 0.22 * u) { root.add(g); if (B.id) register(B.id, g); return; } // a slab (pavement, plinth): no windows or door
  // windows: one row per storey (3 m at real scale) on the long faces, a door on the front
  winMat ??= surface("plain:#39424a", undefined, { rough: 0.25, metal: 0.1 });
  const st = 0.32 * u, floors = Math.max(1, Math.round(h / st)), per = Math.max(1, Math.floor(w / (0.26 * u))), ms: THREE.Matrix4[] = [];
  for (let f = 0; f < floors; f++) for (let k = 0; k < per; k++) for (const side of [1, -1]) {
    if (f === 0 && side === 1 && k === Math.floor(per / 2)) continue;
    ms.push(new THREE.Matrix4().compose(new THREE.Vector3(-w / 2 + (w * (k + 0.5)) / per, hi - lo + pl + 0.1 * u + f * st, side * (d / 2 + 0.004 * u)), new THREE.Quaternion(), new THREE.Vector3(0.1 * u, 0.13 * u, 0.01 * u)));
  }
  const win = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), winMat, ms.length);
  ms.forEach((m, k) => win.setMatrixAt(k, m)); win.name = `bld_win_${i}`; win.frustumCulled = false; g.add(win);
  g.add(boxAt(`bld_door_${i}`, [0.11 * u, 0.22 * u, 0.012 * u], [-w / 2 + (w * (Math.floor(per / 2) + 0.5)) / per, hi - lo + pl, d / 2], 0, surface("wood", "#5e4a38")));
  root.add(g); g.updateMatrixWorld(true); addSolid(new THREE.Box3().setFromObject(g));
  if (B.id) register(B.id, g);
};

const clearAt = (x: number, z: number, r: number, keep: Box4[]) => {
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const px = x + dx, pz = z + dz;
    if (waterAt(px, pz, 0) !== null || groundAt(px, pz) > terrainH(px, pz) + 0.03) return false;
    if (keep.some(([x0, x1, z0, z1]) => px > x0 && px < x1 && pz > z0 && pz < z1)) return false;
  }
  const hs = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => terrainH(x + dx, z + dz));
  return Math.max(...hs) - Math.min(...hs) < r * 0.45;
};
export const town = (root: THREE.Object3D, T: TownSpec, keep: Box4[], start: number) => {
  const R = rand(T.seed ?? 5), [x0, x1, z0, z1] = T.area, [smin, smax] = T.size ?? [0.5 * SCALE.fac, 0.9 * SCALE.fac], placed: [number, number, number][] = [];
  let i = 0;
  for (let tries = 0; tries < T.n * 30 && i < T.n; tries++) {
    const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), w = smin + R() * (smax - smin), d = w * (0.6 + R() * 0.3), r = Math.hypot(w, d) / 2 + 0.08 * SCALE.fac;
    if (placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + r) || !clearAt(x, z, r, keep)) continue;
    placed.push([x, z, r]);
    const pal = T.palette ?? PALETTE, roofs = T.roofs ?? ROOFS;
    building(root, { at: [x, z], yaw: Math.round(R() * 4) * 90 + (R() - 0.5) * 16, size: [w, d, w * (0.45 + R() * 0.5)], roof: R() < 0.75 ? "gable" : "hip", color: pal[Math.floor(R() * pal.length)], roofColor: roofs[Math.floor(R() * roofs.length)] }, start + i);
    i++;
  }
  return i;
};
