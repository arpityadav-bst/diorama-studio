// Terrain height for set.kind "world": a pure function h(x, z) from the plan's description (rolling noise, hills,
// an optional heightfield image), flattened where
// the world needs level ground: terraces beside canals, sea beds and lake beds, carved river beds, and the plan's
// own flats, then mountains with ridged tops and ranges along a line rise on top. Every flat blends into the land
// around it over its edge width, so banks slope instead of stepping.
import { TerrainSpec, XZ, fbm, rand } from "./keys";

export type Flat = { box: [number, number, number, number]; y: number; edge: number; yaw?: number; c?: XZ; wobble?: number }; // wobble: organic edge (shores), in units
export type Carve = { path: XZ[]; half: number; y: number; edge: number };
export type HeightImage = { w: number; h: number; data: Uint8ClampedArray };

const sstep = (a: number, b: number, x: number) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const bump = (d: number) => (d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d));
const segDist = (x: number, z: number, A: XZ, B: XZ) => {
  const dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (z - A[1]) * dz) / L));
  return Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t);
};
/** distance outside a (possibly turned) box; negative inside */
const boxDist = (x: number, z: number, F: Flat) => {
  let px = x, pz = z;
  if (F.yaw && F.c) { const dx = x - F.c[0], dz = z - F.c[1], c = Math.cos(F.yaw), s = Math.sin(F.yaw); px = F.c[0] + dx * c - dz * s; pz = F.c[1] + dx * s + dz * c; }
  const [x0, x1, z0, z1] = F.box, ox = Math.max(x0 - px, px - x1), oz = Math.max(z0 - pz, pz - z1);
  return ox > 0 || oz > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) : Math.max(ox, oz);
};

export const makeHeight = (T: TerrainSpec, seed: number, flats: Flat[], carves: Carve[], img?: HeightImage) => {
  const R = rand(seed + 11), peaks: [number, number, number, number][] = [...(T.mountains ?? [])];
  for (const g of T.ranges ?? []) {
    const n = g.n ?? 5;
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n, side = (R() - 0.5) * g.width * 0.6;
      const dx = g.to[0] - g.from[0], dz = g.to[1] - g.from[1], L = Math.hypot(dx, dz) || 1;
      peaks.push([g.from[0] + dx * k - (dz / L) * side, g.from[1] + dz * k + (dx / L) * side, g.width * (0.45 + R() * 0.3), g.h * (0.7 + R() * 0.45)]);
    }
  }
  const ns = T.noiseScale ?? 0.06, amp = T.noise ?? (T.hills?.length || T.mountains?.length || T.ranges?.length || T.heightfield ? 0.25 : 0.04) /* gentle ground unless a landscape is asked for (DRYRUN-3 row 9) */, base = T.base ?? 0;
  const HF = T.heightfield, [hcx, hcz] = HF?.center ?? [0, 0];
  const raw = (x: number, z: number) => {
    let y = base + amp * (fbm(x * ns + 3.7, z * ns - 1.3) - 0.5) * 2;
    for (const [hx, hz, r, h] of T.hills ?? []) y += h * bump(Math.hypot(x - hx, z - hz) / r);
    if (HF && img) {
      const u = (x - hcx) / HF.size[0] + 0.5, v = (z - hcz) / HF.size[1] + 0.5;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        const px = u * (img.w - 1), py = v * (img.h - 1), ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
        const g = (a: number, b: number) => img.data[(Math.min(img.h - 1, b) * img.w + Math.min(img.w - 1, a)) * 4] / 255;
        y += HF.height * ((g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy);
      }
    }
    return y;
  };
  return (x: number, z: number) => {
    let y = raw(x, z);
    for (const F of flats) { const d = boxDist(x, z, F) + (F.wobble ? (fbm(x * 0.13 + 7, z * 0.13 - 3, 3) - 0.5) * 2 * F.wobble : 0); if (d < F.edge) y += (F.y - y) * (d <= 0 ? 1 : 1 - sstep(0, F.edge, d)); }
    // mountains rise after the flats: a plateau or a lake never flattens a range (keep them apart in the plan)
    for (const [mx, mz, r, h] of peaks) {
      const d = Math.hypot(x - mx, z - mz) / r;
      if (d >= 1) continue;
      const ridge = 1 - Math.abs(2 * fbm(x * 0.35 + mx, z * 0.35 + mz, 3) - 1);
      y += h * Math.pow(bump(d), 1.25) * (0.72 + 0.42 * ridge);
    }
    for (const C of carves) {
      let d = Infinity;
      for (let i = 1; i < C.path.length; i++) d = Math.min(d, segDist(x, z, C.path[i - 1], C.path[i]));
      const out = d - C.half;
      if (out < C.edge) y = Math.min(y, y + (C.y - y) * (out <= 0 ? 1 : 1 - sstep(0, C.edge, out)));
    }
    return y;
  };
};
/** the highest point of the description (for the snow line default) */
export const peakOf = (T: TerrainSpec) => Math.max(0, ...(T.mountains ?? []).map((m) => m[3]), ...(T.ranges ?? []).map((g) => g.h * 1.1), ...(T.hills ?? []).map((h) => h[3]), T.heightfield?.height ?? 0);
