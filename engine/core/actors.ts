// Where every actor is at frame f, straight from the plan (no scene needed): the cast's control points and the
// animal's path. The camera uses it to frame on the union of all actors in a beat (LESSONS 12); checks use it too.
import { PLAN, lerpKey, inSpans, V3 } from "./plan";
import { walkKeys } from "../cast/walk";

export type ActorBox = { id: string; base: V3; top: number; r: number };
/** cast key layout after the frame: pos(3) fwd(2) hips(3) head(3) lh(3) rh(3) lf(3) rf(3) */
export const CAST_N = 23;
const buf: number[] = [];
export const castAt = (id: string, f: number) => {
  const a = PLAN?.cast?.find((c) => c.id === id);
  if (!a || !inSpans(a.vis, f)) return null;
  const r = lerpKey(a.keys ?? walkKeys(a), f, buf).slice();
  // sit: the hips and head drop 0.5 m over 12 frames, so the card draws its squat (seated, dozing; DRYRUN-4 fix run)
  const S = (a.sit ?? []).find(([x, y]) => f >= x && f < y);
  if (S) { const d = 0.5 * Math.min(1, (f - S[0]) / 12); r[6] -= d; r[9] -= d; }
  const p = (i: number): V3 => [r[i], r[i + 1], r[i + 2]];
  return { pos: p(0), fwd: [r[3], r[4]] as [number, number], hips: p(5), head: p(8), lh: p(11), rh: p(14), lf: p(17), rf: p(20) };
};
export type Person = NonNullable<ReturnType<typeof castAt>>;

/** animal path key layout after the frame: x, y, z, yaw */
export const animalPathAt = (f: number) => {
  const A = PLAN?.animal;
  if (!A) return null;
  const r = lerpKey(A.path, f, buf);
  return { x: r[0], y: r[1], z: r[2], yaw: r[3] };
};
export const animalVisible = (f: number) => !!PLAN?.animal && inSpans(PLAN.animal.vis, f);

/** every visible actor as a vertical capsule: base point, top height, radius (metres) */
export const actorsAt = (f: number, only?: string[]): ActorBox[] => {
  const out: ActorBox[] = [];
  for (const c of PLAN?.cast ?? []) {
    if (only && !only.includes(c.id)) continue;
    const p = castAt(c.id, f);
    if (p) out.push({ id: c.id, base: [p.pos[0], Math.min(p.lf[1], p.rf[1]), p.pos[2]], top: p.head[1] + 0.14, r: 0.3 });
  }
  const A = PLAN?.animal;
  if (A && (!only || only.includes("animal")) && animalVisible(f)) {
    const p = animalPathAt(f)!;
    out.push({ id: "animal", base: [p.x, p.y, p.z], top: p.y + A.scale * 1.25, r: A.scale * 0.85 });
  }
  return out;
};
