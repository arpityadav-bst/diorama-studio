// Shots and how every boundary is crossed. Inside one place a boundary is a glide (one camera flies from A's framing
// into B's, the staging swaps at the fastest instant) or, where the mood changes, a whip (fast pan out of A and into
// B). Between two places (shots[].place differs) it is a hard cut (DRYRUN-4 row 9); `trans` on the later shot
// ("cut", "whip", "glide", "push", "match") overrides: a push is a fast push-in on A into a cut, a match a cut
// between two framings that line up (ENGAGEMENT.md). A glide whose camera path passes through a wall or a building becomes a cut
// (core/camera.ts). render_qa's cut_check reads the same list (trans.json written by render.mjs, engine/runstate.mjs).
import { PLAN, ShotSpec } from "./plan";

export type Trans = { at: number; kind: "glide" | "whip" | "cut" | "push" | "match"; h: number };
let cacheFor: unknown = null, TRANS: Trans[] = [];
export const shots = (): ShotSpec[] => PLAN!.shots;
export const shotAt = (f: number) => { const S = shots(); return S.find((s) => f >= s.a && f < s.b) ?? S[S.length - 1]; };
export const shotById = (id: string) => shots().find((s) => s.id === id)!;
export const transList = (): Trans[] => {
  if (cacheFor === PLAN) return TRANS;
  const S = shots(), T = PLAN!.trans ?? {}, long = new Set(T.long ?? []);
  TRANS = S.slice(1).map((B, i) => {
    const A = S[i], kind = B.trans ?? (A.place && B.place && A.place !== B.place ? "cut" : A.mood !== B.mood ? "whip" : "glide");
    return { at: B.a, kind, h: kind === "cut" || kind === "match" ? 0 : B.h ?? (kind === "whip" ? T.whipH ?? 7 : kind === "push" ? 9 : long.has(B.id) ? 10 : T.glideH ?? 7) };
  });
  cacheFor = PLAN;
  return TRANS;
};
export const transAt = (f: number) => transList().find((t) => f >= t.at - t.h && f < t.at + t.h);
/** the frame where the next transition starts after f (Infinity when none) */
export const nextTransStart = (f: number) => { const t = transList().find((x) => x.at - x.h > f); return t ? t.at - t.h : Infinity; };
/** the frame where the last transition before f ended (0 when none) */
export const prevTransEnd = (f: number) => { let e = 0; for (const t of transList()) if (t.at + t.h <= f) e = t.at + t.h; return e; };
