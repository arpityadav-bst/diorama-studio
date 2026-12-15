// Run state per video (SET-13): videos/<slug>/run.json records each finished stage and its outputs, so a crash or a
// cleared session resumes from the last finished stage instead of paying again. Also the planned transitions
// (the same rule as core/timeline.ts), written to work/trans.json for render_qa.
import fs from "fs";
import path from "path";

export const readRun = (dir) => { const p = path.join(dir, "run.json"); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : { stages: {} }; };
export const stage = (dir, name, outputs = {}) => {
  const r = readRun(dir);
  r.stages[name] = { done: true, at: new Date().toISOString(), ...outputs };
  fs.writeFileSync(path.join(dir, "run.json"), JSON.stringify(r, null, 2));
};
export const done = (dir, name) => !!readRun(dir).stages[name]?.done;

/** [{at, kind, h}] for every shot boundary: a cut where the place changes, a whip where the mood changes, else a
 *  glide (core/timeline.ts); `cuts` lists glides the engine turned into cuts because the path met a wall (work/cuts.json) */
export const transitions = (plan, cuts = []) => {
  const S = plan.shots, T = plan.trans ?? {}, long = new Set(T.long ?? []);
  return S.slice(1).map((B, i) => {
    const A = S[i], k0 = B.trans ?? (A.place && B.place && A.place !== B.place ? "cut" : A.mood !== B.mood ? "whip" : "glide");
    const kind = k0 === "glide" && cuts.includes(B.a) ? "cut" : k0;
    return { at: B.a, kind, h: kind === "cut" || kind === "match" ? 0 : B.h ?? (kind === "whip" ? T.whipH ?? 7 : kind === "push" ? 9 : long.has(B.id) ? 10 : T.glideH ?? 7) };
  });
};
/** the glide-to-cut fallbacks the engine logged (DS_CUT lines, saved by render.mjs and scene_probe) */
export const savedCuts = (dir) => { const p = path.join(dir, "work", "cuts.json"); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : []; };
/** add a row to <videoDir>/assets.json unless the file already has one (the steps that make or use a file write its
 *  licence row themselves: DRYRUN-2 row 8) */
export const addAsset = (dir, row) => {
  const p = path.join(dir, "assets.json"), rows = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
  if (rows.some((r) => r.file === row.file)) return;
  rows.push(row); fs.writeFileSync(p, JSON.stringify(rows, null, 1));
};
