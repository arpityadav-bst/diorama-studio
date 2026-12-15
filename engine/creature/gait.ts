// Gaits for every body plan: which legs lift together (phase offsets), how long a foot stays down (duty factor), the
// stride for the speed, the foot lift and the body's bob. A creature picks the gait for its speed from the ones its
// spec allows (walk, trot, run, gallop, hop for legs; fly, glide, swim, slither without). Footfall orders follow real
// animals: a quadruped walk is the 4-beat lateral sequence (LH 0, LF .25, RH .5, RF .75, DOG-LEG-RULES), a trot moves
// diagonal pairs, a gallop is transverse (hinds then fores), insects walk on alternating tripods, crabs and spiders on
// alternating tetrapods, birds and people alternate, hoppers land both feet together.
import type { Spec } from "./spec";

export type Gait = { name: string; duty: number; strideK: number; lift: number; bob: number; pitch: number; hop: number };
export const GAITS: Record<string, Gait> = {
  walk: { name: "walk", duty: 0.64, strideK: 1.35, lift: 0.1, bob: 0.018, pitch: 0.01, hop: 0 },
  trot: { name: "trot", duty: 0.5, strideK: 2.0, lift: 0.16, bob: 0.03, pitch: 0.02, hop: 0 },
  run: { name: "run", duty: 0.36, strideK: 3.0, lift: 0.22, bob: 0.045, pitch: 0.03, hop: 0 },
  gallop: { name: "gallop", duty: 0.32, strideK: 4.0, lift: 0.24, bob: 0.03, pitch: 0.09, hop: 0 },
  hop: { name: "hop", duty: 0.42, strideK: 2.2, lift: 0.18, bob: 0, pitch: 0.06, hop: 0.22 },
};
/** the legs as left/right pairs flattened: index = pair * 2 + (0 left, 1 right) */
export const legCount = (S: Spec) => S.legs.length * 2;

/** phase offset of each leg for a gait (0..1 of the cycle) */
export const offsets = (S: Spec, g: string): number[] => {
  const n = S.legs.length;
  if (g === "hop") return Array.from({ length: n * 2 }, (_, i) => (i % 2 ? 0.02 : 0)); // both feet land together
  if (n === 1) return [0, 0.5];
  if (n === 2) {
    if (g === "trot") return [0, 0.5, 0.5, 0];          // fore L, fore R, hind L, hind R: diagonal pairs
    if (g === "gallop") return [0.5, 0.62, 0, 0.12];    // transverse: LH, RH, LF, RF
    return [0.25, 0.75, 0, 0.5];                         // lateral sequence walk
  }
  // insects (3 pairs): alternating tripods; 4 pairs: alternating tetrapods
  return Array.from({ length: n * 2 }, (_, i) => { const pair = Math.floor(i / 2), side = i % 2; return (pair + side) % 2 ? 0.5 : 0; });
};

/** the nominal speed of each gait the spec allows, slowest first */
export const ladder = (S: Spec): [string, number][] => {
  const sp = S.speed, out: [string, number][] = [];
  for (const g of S.gaits) {
    const v = g === "walk" ? sp.walk : g === "trot" ? sp.trot : g === "gallop" ? sp.gallop ?? sp.run : g === "hop" ? sp.run ?? sp.walk : sp[g];
    if (v !== undefined && GAITS[g]) out.push([g, v]);
  }
  if (!out.length && S.legs.length) out.push(["walk", sp.walk ?? 1]);
  if (out.length === 1 && S.speed.run && out[0][0] === "walk" && S.legs.length) out.push(["run", S.speed.run]);
  return out.sort((a, b) => a[1] - b[1]);
};

/** the gait for a speed (m/s), and a 0..1 level within the ladder (smooth across the switch points) */
export const gaitFor = (S: Spec, v: number, force?: string): { g: string; level: number } => {
  const L = ladder(S);
  if (!L.length) return { g: "none", level: 0 };
  if (force && GAITS[force] && L.some((x) => x[0] === force)) return { g: force, level: L.findIndex((x) => x[0] === force) / Math.max(1, L.length - 1) };
  let i = 0;
  while (i < L.length - 1 && v > (L[i][1] + L[i + 1][1]) / 2) i++;
  const lo = i ? (L[i - 1][1] + L[i][1]) / 2 : 0, hi = i < L.length - 1 ? (L[i][1] + L[i + 1][1]) / 2 : L[i][1] * 1.5;
  return { g: L[i][0], level: Math.min(1, (i + Math.max(0, Math.min(1, (v - lo) / Math.max(1e-6, hi - lo)))) / Math.max(1, L.length)) };
};

/** stride length (m, one full cycle) for a gait at speed v */
export const strideOf = (S: Spec, g: string, v: number) => {
  const G = GAITS[g] ?? GAITS.walk, leg = Math.max(0.01, S.hipY), nom = ladder(S).find((x) => x[0] === g)?.[1] ?? v;
  const crawl = S.arch === "crawler" ? 0.7 : 1;
  return leg * G.strideK * crawl * Math.max(0.5, Math.min(1.3, 0.55 + 0.45 * (v / Math.max(1e-3, nom))));
};
