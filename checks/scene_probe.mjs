// scene_probe: steps the three.js scene headlessly (no pictures are drawn to disk) and checks what each frame would
// show (QA-01). The three.js version of the Blender qa-eye, with its thresholds.
//   node checks/scene_probe.mjs <videoDir> [--step 2] [--frames a-b] [--keep work/scan.jsonl]
// It is a render job (Chrome draws every sampled frame): one heavy job at a time on the machine.
// The page side is engine/core/scan.ts; the rules are in probe_rules.mjs.
import fs from "fs";
import path from "path";
import { reporter, readJSON } from "./lib.mjs";
import { rules } from "./probe_rules.mjs";
import { overlapRules } from "./overlap_rules.mjs";
import { polishRules } from "./polish_rules.mjs";
import { creatureRules } from "./creature_rules.mjs";

const args = process.argv.slice(2), dir = path.resolve(args[0] ?? "");
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node checks/scene_probe.mjs <videoDir> [--step 2] [--frames a-b] [--from scan.jsonl]"); process.exit(2); }
const plan = readJSON(path.join(dir, "plan.json")), step = Number(opt("--step", "2"));
if (plan.words && fs.existsSync(path.join(dir, plan.words))) { const j = readJSON(path.join(dir, plan.words)); plan._words = Array.isArray(j) ? j : j.words; } // subjects[].words
const keep = path.join(dir, opt("--keep", "work/scan.jsonl")), from = opt("--from");
let lines = [];
const t0 = Date.now();
if (from) lines = fs.readFileSync(path.resolve(dir, from), "utf8").split("\n").filter(Boolean);
else {
  const { prepare, renderer } = await import("../engine/bundle.mjs");
  const { renderFrames } = await renderer();
  const B = await prepare(dir, { scan: true, audio: false });
  const fr = opt("--frames"), frameRange = fr ? fr.split("-").map(Number) : null;
  await renderFrames({
    serveUrl: B.serveUrl, composition: B.composition, inputProps: B.inputProps, chromiumOptions: B.chromiumOptions, concurrency: B.concurrency,
    imageFormat: "none", outputDir: null, everyNthFrame: step, frameRange, onStart: () => {}, onFrameUpdate: () => {},
    logLevel: "error", onBrowserLog: (l) => { if (/^D(SCAN|SEGS|SCALE|POST|S_CUT|S_MISS) /.test(l.text)) lines.push(l.text); },
    timeoutInMilliseconds: 240000,
  });
  B.cleanup();
  fs.mkdirSync(path.dirname(keep), { recursive: true });
  fs.writeFileSync(keep, lines.join("\n"));
}
const frames = lines.filter((l) => l.startsWith("DSCAN ")).map((l) => JSON.parse(l.slice(6))).sort((a, b) => a.f - b.f);
const segs = lines.filter((l) => l.startsWith("DSEGS ")).map((l) => JSON.parse(l.slice(6)))[0] ?? null;
const scale = lines.filter((l) => l.startsWith("DSCALE ")).map((l) => JSON.parse(l.slice(7)))[0] ?? null;
const R = reporter("scene_probe", dir);
// glides the engine turned into cuts (a wall in the path) count as cuts here and in render_qa (work/cuts.json)
const cuts = [...new Set(lines.filter((l) => l.startsWith("DS_CUT ")).map((l) => Number(l.slice(7))))].sort((a, b) => a - b);
if (!from) { fs.writeFileSync(path.join(dir, "work", "cuts.json"), JSON.stringify(cuts)); for (const c of cuts) R.note(`glide at ${c} crosses a wall or building: drawn as a cut`); }
plan._cuts = from && fs.existsSync(path.join(dir, "work", "cuts.json")) ? readJSON(path.join(dir, "work", "cuts.json")) : cuts;
for (const l of lines.filter((x) => x.startsWith("DS_MISS ")).slice(0, 5)) { const [, f, what] = l.split(" "); R.fail(`missing.${what}`, `frame ${f} was drawn without ${what}`, "a decal host id or file is wrong, or a model failed to load: check the page errors above"); }
if (!frames.length) { R.fail("scan", "the probe logged no frames", "check that the plan renders: node engine/render.mjs <videoDir> stills 0"); R.end(); }
const n = rules(plan, frames, segs, step, R, scale);
overlapRules(plan, frames, R); // mesh interpenetration (LESSONS 60)
creatureRules(plan, frames, R); // creature legs, planted feet, pose pops, flock spacing, scale
polishRules(plan, lines.filter((l) => l.startsWith("DPOST ")).map((l) => JSON.parse(l.slice(6)))[0] ?? null, R); // the polish baseline (LESSONS 62)
R.end(`${frames.length} frames sampled every ${step} in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${n} checks`);
