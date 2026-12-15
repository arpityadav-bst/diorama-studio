// After stop 2 (DRYRUN-1 row 19): free the space a finished video holds, keep what a rebuild or a resend needs.
//   node engine/clean.mjs <videoDir> [--dry]
// Keeps: out/ (final, share, captions), brief.md, plan.json, words.json, assets.json, cost.csv, run.json, accepted.json,
// audio/ (the paid voice, music and sfx: a rebuild costs nothing), props/, CREDITS.md and the provider cache index.
// Deletes: work/ (chunks, raw.mp4, stills, scan, premix), the fetched free assets in cache/assets (fetch.mjs gets them
// again in seconds). It never touches the engine's shared temp folder (engine/.rtmp): another video may be rendering
// from it (DRYRUN-3 row 18); clear it by hand only when no render runs on the PC. Prints what it freed.
import fs from "node:fs";
import path from "node:path";
import { stage } from "./runstate.mjs";

const args = process.argv.slice(2), dir = path.resolve(args[0] ?? ""), dry = args.includes("--dry");
if (!args[0] || !fs.existsSync(path.join(dir, "plan.json"))) { console.log("usage: node engine/clean.mjs <videoDir> [--dry]"); process.exit(2); }
if (!fs.existsSync(path.join(dir, "out", "final.mp4"))) { console.log("FAIL no out/final.mp4 yet\n     fix: clean only after stop 2, when the video is delivered"); process.exit(1); }
const size = (p) => { try { const s = fs.statSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((a, n) => a + size(path.join(p, n)), 0) : s.size; } catch { return 0; } };
let freed = 0;
for (const p of [path.join(dir, "work"), path.join(dir, "cache", "assets")]) {
  const n = size(p);
  if (!n) continue;
  freed += n;
  console.log(`${dry ? "would delete" : "deleted"} ${path.relative(dir, p) || p} (${(n / 1048576).toFixed(0)} MB)`);
  if (!dry) fs.rmSync(p, { recursive: true, force: true });
}
console.log(`clean: ${dry ? "would free" : "freed"} ${(freed / 1048576).toFixed(0)} MB; the folder now holds ${(size(dir) / 1048576 - (dry ? freed / 1048576 : 0)).toFixed(0)} MB`);
if (!dry) stage(dir, "clean", { freedMB: Math.round(freed / 1048576) });
