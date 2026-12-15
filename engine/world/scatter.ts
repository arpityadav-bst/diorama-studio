// Depth layers for any world (STYLE defaults, all automatic unless the plan says false):
//  far   two rings of hazy ridge silhouettes beyond the terrain, coloured toward the haze (set.horizon)
//  mid   forests on dry, gentle ground: broadleaf crowns, conifers or palms, per-tree colour and size jitter
//        (set.forests; without it, woods grow on the higher ground by a noise mask), and rocks on steep slopes
//  near  grass tufts and stones around the action (set.near; default: around the canals, roads and buildings)
// Nothing is placed in water, on a canal wall, in a keep-out box or above the snow line.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { instModel } from "../core/assets";
import { Box4, ForestSpec, WorldSpec, fbm, rand, SCALE } from "./keys";
import { groundAt, terrainH, waterAt } from "./registry";
import { surface } from "./mats";

const GREENS = ["#5d6b3a", "#66733f", "#55633a", "#6f7a45", "#4f5d36", "#7a7f4a", "#617040"];
const dry = (x: number, z: number, keep: Box4[], snow: number, shore: number) => {
  if (waterAt(x, z, 0) !== null || waterAt(x + 0.3, z, 0) !== null || waterAt(x, z + 0.3, 0) !== null || waterAt(x - 0.3, z, 0) !== null || waterAt(x, z - 0.3, 0) !== null) return false;
  const y = terrainH(x, z);
  if (groundAt(x, z) > y + 0.03 || y < shore + 0.06 || (snow > 0 && y > snow * 0.8)) return false;
  return !keep.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
};
const slopeAt = (x: number, z: number) => Math.hypot(terrainH(x + 0.2, z) - terrainH(x - 0.2, z), terrainH(x, z + 0.2) - terrainH(x, z - 0.2)) / 0.4;

const geos = () => {
  const crown = new THREE.IcosahedronGeometry(1, 1).translate(0, 1.15, 0), trunk = new THREE.CylinderGeometry(0.09, 0.13, 0.9, 6).translate(0, 0.45, 0);
  const cone = mergeGeometries([new THREE.ConeGeometry(0.55, 1.4, 8).translate(0, 1.2, 0), new THREE.ConeGeometry(0.42, 1.0, 8).translate(0, 1.85, 0), new THREE.CylinderGeometry(0.07, 0.1, 0.6, 5).translate(0, 0.3, 0)]);
  const fr: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) fr.push(new THREE.BoxGeometry(0.9, 0.03, 0.22).translate(0.45, 0, 0).rotateZ(-0.35).rotateY((i / 7) * Math.PI * 2).translate(0, 2.0, 0));
  const palm = mergeGeometries([...fr, new THREE.CylinderGeometry(0.05, 0.08, 2.0, 6).translate(0, 1.0, 0)]);
  return { crown, trunk, cone, palm };
};
let G: ReturnType<typeof geos> | null = null;

const plantForest = (root: THREE.Object3D, F: ForestSpec, keep: Box4[], snow: number, shore: number, seed: number, mask = false) => {
  G ??= geos();
  const R = rand(F.seed ?? seed), sc = 0.2 * (F.scale ?? 1) * SCALE.fac, list: [number, number, number, number, string][] = [];
  const area: Box4 = F.area ?? (F.around ? [F.around[0] - F.around[2], F.around[0] + F.around[2], F.around[1] - F.around[2], F.around[1] + F.around[2]] : [-50, 50, -50, 50]);
  for (let t = 0; t < F.n * 6 && list.length < F.n; t++) {
    const x = area[0] + R() * (area[1] - area[0]), z = area[2] + R() * (area[3] - area[2]);
    if (F.around && Math.hypot(x - F.around[0], z - F.around[1]) > F.around[2]) continue;
    if (mask && fbm(x * 0.07 + 2, z * 0.07 - 5) < 0.47) continue;
    if (!dry(x, z, keep, snow, shore) || slopeAt(x, z) > 0.75) continue;
    const kind = F.kind === "mixed" || !F.kind ? (R() < 0.7 ? "broadleaf" : R() < 0.5 ? "conifer" : "palm") : F.kind;
    list.push([x, terrainH(x, z) - 0.02, z, sc * (0.7 + R() * 0.6), kind]);
  }
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, rows: typeof list, colour: boolean, flat = false) => {
    if (!rows.length) return;
    const im = new THREE.InstancedMesh(geo, mat, rows.length), q = new THREE.Quaternion(), e = new THREE.Euler();
    rows.forEach(([x, y, z, s], i) => {
      e.set((R() - 0.5) * 0.08, R() * 6.28, (R() - 0.5) * 0.08); q.setFromEuler(e);
      im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * (flat ? 1.1 : 1), s * (0.85 + R() * 0.35), s)));
      if (colour) im.setColorAt(i, new THREE.Color(GREENS[Math.floor(R() * GREENS.length)]).multiplyScalar(0.9 + R() * 0.2));
    });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.name = "scatter_trees"; root.add(im);
  };
  const leaf = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, flatShading: true });
  const bl = list.filter((r) => r[4] === "broadleaf"), co = list.filter((r) => r[4] === "conifer"), pa = list.filter((r) => r[4] === "palm");
  mk(G.crown.clone().scale(0.62, 0.55, 0.62), leaf, bl, true, true); mk(G.trunk, surface("wood", "#5a4a3a"), bl, false);
  mk(G.cone, leaf, co, true); mk(G.palm, leaf, pa, true);
  return list.length;
};

export const buildScatter = (root: THREE.Object3D, S: WorldSpec, keep: Box4[], snow: number, shore: number, focus: Box4) => {
  const [W, D] = S.terrain?.size ?? [120, 120], [cx, cz] = S.terrain?.center ?? [0, 0], seed = S.seed ?? 7;
  // far: hazy ridges in two rings
  if (S.horizon !== false) {
    const rings = S.horizon?.rings ?? 2, col = new THREE.Color(S.horizon?.color ?? "#6f7c6a");
    for (let k = 0; k < rings; k++) {
      const rad = Math.max(W, D) * (0.74 + 0.3 * k), g = new THREE.CylinderGeometry(rad, rad, 1, 160, 1, true), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, rad * (0.05 + 0.1 * fbm(Math.cos(a) * 3 + k * 9, Math.sin(a) * 3, 4) ** 1.6)); } else p.setY(i, -2);
      g.computeVertexNormals(); g.translate(cx, 0, cz);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col.clone().lerp(new THREE.Color("#9fb0b8"), 0.25 * k), roughness: 1, side: THREE.DoubleSide }));
      m.name = "scatter_ridge"; root.add(m);
    }
  }
  // mid: forests and slope rocks
  let trees = 0;
  if (S.forests !== false) {
    const list: ForestSpec[] = S.forests ?? [{ area: [cx - W / 2, cx + W / 2, cz - D / 2, cz + D / 2], n: 1400, kind: "mixed" }];
    const auto = !S.forests;
    for (const F of list) trees += plantForest(root, F, F.clear === false ? keep : [...keep, ...maskBoxes(focus)], snow, shore, seed + trees, auto || !!F.mask);
  }
  const R = rand(seed + 99), rocks: [number, number, number, number, number][] = [];
  for (let t = 0; t < 3000 && rocks.length < 90; t++) {
    const x = cx + (R() - 0.5) * W * 0.8, z = cz + (R() - 0.5) * D * 0.8;
    if (slopeAt(x, z) > 0.55 && waterAt(x, z, 0) === null) rocks.push([x, terrainH(x, z) - 0.05, z, R() * 6, 0.12 + R() * 0.25]);
  }
  instModel(root, "namaqualand_rocks_01", rocks, true, (m) => { (m as THREE.MeshStandardMaterial).color.set("#a49a88"); });
  // near: tufts and stones around the action
  if (S.near !== false) {
    const A = S.near?.area ?? focus, n = S.near?.n ?? 420, tufts: [number, number, number, number, number][] = [], stones: typeof tufts = [];
    for (let i = 0; i < n; i++) {
      const x = A[0] + R() * (A[1] - A[0]), z = A[2] + R() * (A[3] - A[2]);
      if (!dry(x, z, keep, snow, shore)) continue;
      if (R() < 0.85) tufts.push([x, terrainH(x, z), z, R() * 6, 0.1 + R() * 0.12]); else stones.push([x, terrainH(x, z), z, R() * 6, 0.02 + R() * 0.04]);
    }
    instModel(root, "grass_medium_01", tufts, true, (m) => { (m as THREE.MeshStandardMaterial).color.set("#a9a874"); });
    instModel(root, "rock_07", stones, true, (m) => { (m as THREE.MeshStandardMaterial).color.set("#b8ad98"); });
  }
  return trees;
};
/** the auto forest keeps a clearing around the action so the subject is never hidden */
const maskBoxes = (f: Box4): Box4[] => [[f[0] - 1, f[1] + 1, f[2] - 1, f[3] + 1]];
