// One command for every check (SKILL.md quick start). Runs, in order, each check whose inputs exist, stops at the
// first FAIL and prints only the FAIL lines with their fixes, plus one line per check. A check that passed after its
// inputs last changed (run.json) is kept, not rerun.
//   node checks/all.mjs <videoDir> [--light] [--fresh]
//   --light   skips the two heavy checks (scene_probe renders the scene, render_qa decodes the video): no lock needed
//   --fresh   reruns every check
// scene_probe and render_qa are heavy jobs: on a shared PC run the whole command under the heavy lock.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { readRun } from "../engine/runstate.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), dir = path.resolve(args[0] ?? "");
if (!args[0] || !fs.existsSync(dir)) { console.log("usage: node checks/all.mjs <videoDir> [--light] [--fresh]"); process.exit(2); }
const has = (f) => fs.existsSync(path.join(dir, f));
const CHECKS = [
  ["brief_check", ["brief.md"], ["brief.md", "bi/brief.json", "accepted.json"]],
  ["vo_check", ["words.json"], ["words.json", "audio/mix.wav", "brief.md", "work/transcript.json", "accepted.json"]],
  ["engage_check", ["plan.json"], ["plan.json", "words.json", "accepted.json"]],
  ["asset_check", ["plan.json"], ["plan.json", "assets.json", "accepted.json"]],
  ["scene_probe", ["plan.json"], ["plan.json", "words.json", "accepted.json"], true],
  ["render_qa", ["out/final.mp4"], ["out/final.mp4", "plan.json", "accepted.json"], true],
];
const run = readRun(dir).stages;
// a heavy check is also rerun when the engine or the checks changed since it passed (a fix to the skill reaches every
// video, LESSONS 64): the newest source file in these folders counts as one of its inputs
const ENG = path.join(HERE, "..", "engine"), newestSrc = (() => { let m = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules|public/.test(e.name)) walk(p); } else if (/\.(ts|tsx|mjs|json)$/.test(e.name)) m = Math.max(m, fs.statSync(p).mtimeMs); } };
  for (const d of ["core", "world", "text", "looks", "cast", "animal"]) if (fs.existsSync(path.join(ENG, d))) walk(path.join(ENG, d)); walk(HERE); return m; })();
let ran = 0;
for (const [name, need, inputs, heavy] of CHECKS) {
  if (!need.every(has) || (heavy && args.includes("--light"))) continue;
  const at = run[name]?.done ? Date.parse(run[name].at) : 0, newest = Math.max(heavy ? newestSrc : 0, ...inputs.filter(has).map((f) => fs.statSync(path.join(dir, f)).mtimeMs));
  if (!args.includes("--fresh") && at && newest < at) { console.log(`${name}: PASS (kept, inputs unchanged)`); continue; }
  const r = spawnSync(process.execPath, [path.join(HERE, `${name}.mjs`), dir, ...(name === "render_qa" ? ["--sheets"] : [])], { encoding: "utf8" });
  const out = (r.stdout ?? "") + (r.stderr ?? ""), lines = out.split(/\r?\n/);
  ran++;
  if (r.status === 0) { for (const l of lines.filter((x) => /copy into the card/.test(x))) console.log(l); console.log(lines.filter((l) => l.startsWith(`${name}:`)).pop() ?? `${name}: PASS`); continue; }
  // only the failures: each FAIL line and its fix line, then the verdict
  lines.forEach((l, i) => { if (l.startsWith("FAIL ")) { console.log(l); if (lines[i + 1]?.trim().startsWith("fix:")) console.log(lines[i + 1]); } });
  if (!lines.some((l) => l.startsWith("FAIL "))) console.log(out.trim().split("\n").slice(-5).join("\n"));
  console.log(lines.filter((l) => l.startsWith(`${name}:`)).pop() ?? `${name}: FAIL (exit ${r.status})`);
  console.log(`all: stopped at ${name}; fix the lines above and run again (passed checks are kept)`);
  process.exit(1);
}
console.log(`all: PASS (${ran} run)`);
