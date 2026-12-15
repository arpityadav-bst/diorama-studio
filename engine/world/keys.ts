// Shared bits of the procedural world (set.kind "world", ENGINE.md "Worlds for any topic"): the spec types read
// from plan.set, and eased keys. A key value is a number (constant) or rows [f, ...values]; between two rows the
// value moves with the track's ease: "inout" (default: starts and stops gently), "linear", "in", "out",
// "smooth" (Catmull-Rom through the rows, no stop at each row) or "step".
export type Ease = "inout" | "linear" | "in" | "out" | "smooth" | "step";
export type Keyed = number | number[][];
export type XZ = [number, number];
export type Box4 = [x0: number, x1: number, z0: number, z1: number];

const eases: Record<string, (u: number) => number> = {
  linear: (u) => u, in: (u) => u * u, out: (u) => 1 - (1 - u) * (1 - u), step: () => 0,
  inout: (u) => u * u * u * (u * (6 * u - 15) + 10),
};
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** index of the last row at or before f (-1 before the first) */
export const rowAt = (rows: number[][], f: number) => {
  if (!rows.length || f < rows[0][0]) return -1;
  let lo = 0, hi = rows.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rows[m][0] <= f) lo = m; else hi = m - 1; }
  return lo;
};
/** all values of eased rows at frame f (holds the ends) */
export const evalRows = (rows: number[][], f: number, ease: Ease = "inout"): number[] => {
  const n = rows[0].length - 1, i = rowAt(rows, f);
  if (i < 0) return rows[0].slice(1);
  const A = rows[i], B = rows[i + 1];
  if (!B) return A.slice(1);
  const u = clamp((f - A[0]) / Math.max(1e-6, B[0] - A[0]));
  if (ease === "smooth") {
    const P = rows[Math.max(0, i - 1)], Q = rows[Math.min(rows.length - 1, i + 2)], out: number[] = [];
    for (let k = 1; k <= n; k++) {
      const p0 = P[k], p1 = A[k], p2 = B[k], p3 = Q[k], u2 = u * u, u3 = u2 * u;
      out.push(0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3));
    }
    return out;
  }
  const k = (eases[ease] ?? eases.inout)(u), out: number[] = [];
  for (let j = 1; j <= n; j++) out.push(A[j] + (B[j] - A[j]) * k);
  return out;
};
/** one keyed number at frame f */
export const evalKeyed = (v: Keyed | undefined, f: number, ease: Ease = "inout", d = 0) =>
  v === undefined ? d : typeof v === "number" ? v : evalRows(v, f, ease)[0];

/** world scale (DRYRUN-2 row 12): plan.set.unit = metres per world unit (default 1, real scale, like the cast and
 *  the animal). The helpers' built-in sizes were drawn at 9.4 m per unit (a 0.32 storey); fac converts them. */
export const LEGACY_M = 9.4;
export const SCALE = { fac: LEGACY_M, unit: 1 };
export const hash = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
export const rand = (seed: number) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const vn = (x: number, z: number) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number) => hash(a * 57.31 + b * 113.7, 3.1);
  return h(ix, iz) * (1 - ux) * (1 - uz) + h(ix + 1, iz) * ux * (1 - uz) + h(ix, iz + 1) * (1 - ux) * uz + h(ix + 1, iz + 1) * ux * uz;
};
/** fractal value noise 0..1 */
export const fbm = (x: number, z: number, oct = 4) => { let a = 0, w = 0.5, s = 1, t = 0; for (let i = 0; i < oct; i++) { a += w * vn(x * s + i * 17.3, z * s - i * 9.1); t += w; w *= 0.5; s *= 2.03; } return a / t; };

// ---------------- the world spec (plan.set when kind is "world") ----------------
export type TerrainSpec = {
  size?: XZ; center?: XZ; res?: number; base?: number; noise?: number; noiseScale?: number;
  hills?: [x: number, z: number, r: number, h: number][];
  mountains?: [x: number, z: number, r: number, h: number][];
  ranges?: { from: XZ; to: XZ; h: number; width: number; n?: number }[];
  flats?: [x0: number, x1: number, z0: number, z1: number, y: number, edge?: number][];
  heightfield?: { file: string; size: XZ; height: number; center?: XZ };
  tints?: Partial<Record<"grass" | "dry" | "dirt" | "rock" | "snow" | "shore", string>>;
  snowline?: number | false; rockline?: number; rockSlope?: number; shoreY?: number;
};
export type WaterSpec = { id: string; box?: Box4; poly?: XZ[]; level: Keyed; floor?: number; depth?: number; deep?: string; shallow?: string; foam?: number; waves?: number; carve?: boolean; carveBox?: Box4; shore?: number; wobble?: number };
export type CanalSpec = {
  id: string; path: XZ[]; width: number; wall?: number; tops: number[]; floors: number[]; levels?: Record<string, Keyed>;
  gates?: { at: number; open: Keyed; color?: string }[]; bank?: number; color?: string;
};
export type PathSpec = { path: XZ[]; width: number; kind?: "dirt" | "road" | "stone"; level?: number; depth?: number };
export type BuildingSpec = { at: XZ; yaw?: number; size: [w: number, d: number, h: number]; roof?: "gable" | "flat" | "hip"; color?: string; roofColor?: string; id?: string };
export type TownSpec = { area: Box4; n: number; seed?: number; size?: [number, number]; palette?: string[]; roofs?: string[] };
/** drive: the vehicle runs from -> to (x, z) between frames a and b (linear, facing along the move); cars that pass through shots */
export type VehicleSpec = { id: string; kind: string; at?: [number, number, number]; yaw?: number; length?: number; beam?: number; colors?: Record<string, string>; cargo?: [rows: number, cols: number, tiers: number]; cars?: number; drive?: { from: XZ; to: XZ; a: number; b: number; ease?: Ease }[] };
export type ForestSpec = { area?: Box4; around?: [x: number, z: number, r: number]; n: number; kind?: "broadleaf" | "conifer" | "palm" | "mixed"; scale?: number; seed?: number; mask?: boolean; clear?: boolean };
export type PavementSpec = { id?: string; path: XZ[]; width: number; height?: number; color?: string; kerb?: string; drop?: [number, number][] };
export type CrossingSpec = { at: XZ; yaw?: number; width: number; length: number; color?: string };
import type { RoomSpec } from "./room";
export type BenchSpec = { size?: XZ; top?: number; color?: string; at?: XZ };
export type ProductSpec = { id: string; kind: "phone" | "box" | "bag" | "bottle" | "can" | "card" | "tub"; at: [number, number, number]; yaw?: number; pitch?: number; size?: number[]; colors?: Record<string, string>; ground?: boolean };
export type ModelSpec = { id: string; file: string; at: [number, number, number]; yaw?: number; scale?: number; surface?: string; tint?: string; ground?: boolean };
export type WorldSpec = {
  kind: "world"; seed?: number; unit?: number; bench?: BenchSpec; pavements?: PavementSpec[]; crossings?: CrossingSpec[]; products?: ProductSpec[]; terrain?: TerrainSpec; water?: WaterSpec[]; canals?: CanalSpec[]; rivers?: PathSpec[]; roads?: PathSpec[];
  rooms?: RoomSpec[]; buildings?: BuildingSpec[]; towns?: TownSpec[]; vehicles?: VehicleSpec[]; forests?: ForestSpec[] | false; models?: ModelSpec[];
  keepOut?: Box4[]; near?: { area: Box4; n?: number } | false; horizon?: { rings?: number; color?: string } | false;
  haze?: [near: number, far: number]; tiltShift?: number | false;
  /** procedural things by kind (world/things) and crop fields (world/crops.ts) */
  things?: ThingSpec[]; crops?: CropSpec[];
};
import type { ThingSpec } from "./things/kit";
import type { CropSpec } from "./crops";
