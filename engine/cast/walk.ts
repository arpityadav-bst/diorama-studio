// The walking helper for the cast (DRYRUN-2 row 11): plan.cast[i].walk = [[f, x, y, z], ...] (y = the ground under
// the feet) instead of 23 landmark numbers per key. Between rows the person walks at the speed the rows give (eased
// through the rows, never stopping at each one), faces along the move (keeps the last facing while standing), with a
// 2 cm hip bob and the feet stepping 0.65 m strides; faster than 3 m/s the person rides (feet still, facing the move). Rows one frame apart are a staging swap (a teleport).
// Returns landmark keys in the cast layout (core/actors.ts): [f, pos3, fwd2, hips3, head3, lh3, rh3, lf3, rf3].
import { evalRows } from "../world/keys";

const cache = new WeakMap<object, number[][]>();
export const walkKeys = (a: { walk?: number[][] }): number[][] => {
  const W = a.walk!;
  const got = cache.get(W);
  if (got) return got;
  const out: number[][] = [], f0 = W[0][0], f1 = W[W.length - 1][0];
  let fx = 0, fz = 1, phase = 0, prev = evalRows(W, f0, "linear");
  for (let f = f0; f <= f1; f += 2) {
    const p = evalRows(W, f, "linear"), dx = p[0] - prev[0], dz = p[2] - prev[2], d = Math.hypot(dx, dz);
    if (d > 0.004 && d < 1.5) { fx = dx / d; fz = dz / d; }
    // faster than 3 m/s is a ride (standing on a truck tray, a cart): carried, so the feet stay still
    const moving = d > 0.004 && d < 0.2;
    if (moving) phase += d / 0.65; // one stride = 0.65 m
    const s = Math.sin(phase * Math.PI), c = Math.cos(phase * Math.PI);
    const sx = fz, sz = -fx, gy = p[1], bob = moving ? 0.02 * Math.abs(c) : 0;
    const foot = (side: number, ph: number) => [p[0] + sx * side * 0.1 + (moving ? fx * 0.16 * ph : 0), gy + 0.07 + (moving ? 0.04 * Math.max(0, Math.sin(phase * Math.PI + (side > 0 ? 0 : Math.PI))) : 0), p[2] + sz * side * 0.1 + (moving ? fz * 0.16 * ph : 0)];
    out.push([f, p[0], gy, p[2], fx, fz, p[0], gy + 0.98 + bob, p[2], p[0] + fx * 0.04, gy + 1.62 + bob, p[2] + fz * 0.04,
      p[0] - sx * 0.24, gy + 0.86, p[2] - sz * 0.24, p[0] + sx * 0.24, gy + 0.86, p[2] + sz * 0.24, ...foot(-1, s), ...foot(1, -s)]);
    prev = p;
  }
  cache.set(W, out);
  return out;
};
