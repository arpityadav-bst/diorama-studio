// set.kind "world": builds a whole diorama world for any topic from plan.set (ENGINE.md "Worlds for any topic").
// Order: the flats every feature needs (canal banks, sea and lake beds, river beds, the plan's flats) shape the
// terrain; then water, canals, roads and rivers, buildings and towns, vehicles, placed models (free-catalogue or fal
// hero props, re-surfaced in diorama materials), and last the depth layers (ridges, forests, rocks, near clutter).
// Returns update(f): water levels and gates for frame f (core/world.ts then poses every plan.anim node).
import * as THREE from "three";
import { continueRender, delayRender } from "remotion";
import { glb } from "../core/load";
import { vfile } from "../core/plan";
import { muted } from "../looks/diorama/pmats";
import { WorldSpec, Box4, evalKeyed, SCALE, LEGACY_M } from "./keys";
import { buildPavements, buildCrossings } from "./street";
import { buildBench, buildProducts } from "./product";
import { PLAN } from "../core/plan";
import { makeHeight, peakOf, Flat, HeightImage } from "./height";
import { resetWorld, setTerrain, terrainH, groundAt, register } from "./registry";
import { placeable, resetSeats } from "./seat";
import { terrainMesh } from "./terrain";
import { waterBody } from "./water";
import { buildCanal, canalFlats } from "./canal";
import { buildPaths, riverCarves } from "./paths";
import { building, town } from "./town";
import { vehicle } from "./vehicles";
import { buildScatter } from "./scatter";
import { surface } from "./mats";
import { buildRooms, roomBoxes } from "./room";
import { buildThings, thingPad } from "./things/index";
import { buildCrops } from "./crops";

export type WorldInfo = { size: number; tilt: number | false; haze?: [number, number] };
export let WORLD: WorldInfo | null = null;

const focusBox = (S: WorldSpec): Box4 => {
  const pts: [number, number][] = [...(S.canals ?? []).flatMap((c) => c.path), ...(S.roads ?? []).flatMap((r) => r.path), ...(S.buildings ?? []).map((b) => b.at), ...(S.vehicles ?? []).map((v) => [v.at?.[0] ?? 0, v.at?.[2] ?? 0] as [number, number])];
  if (!pts.length) return [-6, 6, -6, 6];
  return [Math.min(...pts.map((p) => p[0])) - 4, Math.max(...pts.map((p) => p[0])) + 4, Math.min(...pts.map((p) => p[1])) - 4, Math.max(...pts.map((p) => p[1])) + 4];
};

const build = (root: THREE.Object3D, S: WorldSpec, img?: HeightImage) => {
  const T = S.terrain ?? {}, seed = S.seed ?? 7, ups: ((f: number, fps: number) => void)[] = [];
  const flats: Flat[] = [];
  // later flats win: the plan's own, then canal banks and channels, then sea and lake beds (water.carve, a box with
  // `carveBox` when the bed must be smaller than the water plane); mountains rise after all of them (height.ts)
  for (const [x0, x1, z0, z1, y, e] of T.flats ?? []) flats.push({ box: [x0, x1, z0, z1], y, edge: e ?? 1.5 });
  // placed things sit on flat ground: the default bumps never bury a model, product, solid or pavement (DRYRUN-3 row 9)
  const base = T.base ?? 0, pad = (x: number, z: number, r: number) => flats.push({ box: [x - r, x + r, z - r, z + r], y: base, edge: r });
  for (const M of S.models ?? []) if (M.ground !== false) pad(M.at[0], M.at[2], 1.5 * (M.scale ?? 1));
  for (const Th of S.things ?? []) { const r = thingPad(Th); if (r > 0 && Th.ground !== false) pad(Th.at[0], Th.at[2], r); }
  for (const P of S.products ?? []) pad(P.at[0], P.at[2], 0.6);
  for (const s of PLAN?.solids ?? []) pad(s.at[0], s.at[2], 2 * (s.scale ?? 1));
  for (const P of S.pavements ?? []) for (const [x, z] of P.path) pad(x, z, P.width);
  for (const [x0, x1, z0, z1] of roomBoxes(S.rooms ?? [])) flats.push({ box: [x0, x1, z0, z1], y: base, edge: 1.5 }); // a room stands on level ground
  for (const C of S.canals ?? []) flats.push(...canalFlats(C));
  for (const W of S.water ?? []) if (W.carve && (W.carveBox ?? W.box)) flats.push({ box: (W.carveBox ?? W.box)!, y: evalKeyed(W.level, 0) - (W.depth ?? 0.4), edge: W.shore ?? 2.2, wobble: W.wobble ?? 3 }); // never a ruler-straight shore
  setTerrain(makeHeight(T, seed, flats, riverCarves(S.rivers ?? []), img));
  const peak = peakOf(T), snow = T.snowline === false ? 0 : T.snowline ?? (peak > 3 ? peak * 0.78 : 0);
  const rockY = T.rockline ?? (peak > 2.5 ? (snow || peak) * 0.62 : 0); // rock tops on mountains, with or without snow
  const shore = T.shoreY ?? Math.min(0, ...(S.water ?? []).map((w) => evalKeyed(w.level, 0)));
  root.add(terrainMesh(T, terrainH, snow, shore, rockY));
  for (const W of S.water ?? []) {
    const b = waterBody(W.id, W, W.floor !== undefined ? () => W.floor! : terrainH);
    root.add(b.mesh); ups.push(b.update);
  }
  for (const C of S.canals ?? []) ups.push(buildCanal(root, C));
  ups.push(buildPaths(root, S.roads ?? [], S.rivers ?? [], terrainH));
  const keep: Box4[] = [...(S.keepOut ?? []), ...(S.roads ?? []).flatMap((r) => r.path.slice(1).map((B, i) => { const A = r.path[i], w = r.width / 2 + 0.2; return [Math.min(A[0], B[0]) - w, Math.max(A[0], B[0]) + w, Math.min(A[1], B[1]) - w, Math.max(A[1], B[1]) + w] as Box4; }))];
  (S.buildings ?? []).forEach((B, i) => building(root, B, i));
  let n = (S.buildings ?? []).length;
  for (const Tn of S.towns ?? []) n += town(root, Tn, keep, n);
  buildPavements(root, S.pavements ?? []); buildCrossings(root, S.crossings ?? []);
  if (S.rooms?.length) { const up = buildRooms(root, S.rooms, PLAN?.fps ?? 30); ups.push((f) => up(f)); }
  if (S.bench) buildBench(root, S.bench);
  buildProducts(root, S.products ?? []);
  for (const V of S.vehicles ?? []) vehicle(root, V);
  if (S.things?.length) ups.push(buildThings(root, S.things, PLAN?.fps ?? 30)); // procedural things (world/things)
  for (const M of S.models ?? []) {
    glb(vfile(M.file), (g) => {
      const o = g.scene.clone(true);
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        m.material = M.surface ? surface(M.surface, M.tint) : muted((m.material as THREE.Material).clone(), 0.7, 0.92);
        // tint without surface re-colours the model's own material (DRYRUN-4 row 8: it used to do nothing)
        if (M.tint && !M.surface) { const mm = m.material as THREE.MeshStandardMaterial; if (mm.color) mm.color.set(M.tint); }
      });
      const [x, y, z] = M.at;
      o.position.set(x, M.ground ? groundAt(x, z) + y : y, z); o.rotation.y = ((M.yaw ?? 0) * Math.PI) / 180; o.scale.setScalar(M.scale ?? 1);
      o.name = M.id; root.add(o); register(M.id, o); placeable(o, M.id, o.position.y, M.id, (M as { seat?: boolean }).seat !== false);
    });
  }
  const focus = focusBox(S), keepAll = [...keep, ...roomBoxes(S.rooms ?? []), ...(S.buildings ?? []).map((b) => [b.at[0] - b.size[0], b.at[0] + b.size[0], b.at[1] - b.size[1], b.at[1] + b.size[1]] as Box4),
    ...(S.things ?? []).map((t) => [t, thingPad(t)] as const).filter(([, r]) => r > 0.7).map(([t, r]) => [t.at[0] - r, t.at[0] + r, t.at[2] - r, t.at[2] + r] as Box4)];
  if (S.crops?.length) ups.push(buildCrops(root, S.crops, keepAll)); // fields stand clear of roads, buildings and things
  // a bench set is an object close-up: no near clutter, horizon or forest unless the plan asks for them
  buildScatter(root, S.bench ? { near: false, horizon: false, forests: false, ...S } : S, keepAll, snow, shore, focus);
  return ups;
};

export const buildWorld = (root: THREE.Object3D, S: WorldSpec) => {
  resetWorld(); resetSeats();
  SCALE.unit = S.unit ?? 1; SCALE.fac = LEGACY_M / SCALE.unit;
  const size = Math.max(...(S.terrain?.size ?? [120, 120]));
  WORLD = { size, tilt: S.tiltShift ?? 1, haze: S.haze };
  let ups: ((f: number, fps: number) => void)[] = [];
  const HF = S.terrain?.heightfield;
  if (HF) {
    const h = delayRender("heightfield " + HF.file, { timeoutInMilliseconds: 120000 }), im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      const g = c.getContext("2d")!; g.drawImage(im, 0, 0);
      ups = build(root, S, { w: im.width, h: im.height, data: g.getImageData(0, 0, im.width, im.height).data });
      continueRender(h);
    };
    im.onerror = () => { console.error("heightfield fail", HF.file); ups = build(root, S); continueRender(h); };
    im.src = vfile(HF.file);
  } else ups = build(root, S);
  return (f: number, fps: number) => { for (const u of ups) u(f, fps); };
};
