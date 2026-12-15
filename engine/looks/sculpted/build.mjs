// Build the sculpted look's code-made props.
//   node engine/looks/sculpted/build.mjs <videoDir> [name ...]   the video's own sources: <videoDir>/sculta/<name>.sculta
//        become <videoDir>/props/sculpted/<name>.glb (solids glb "props/sculpted/<name>.glb"); per-video files never go
//        into the shared engine folder (DRYRUN-3 row 6), and an assets.json row ("own work") is written for each
//   node engine/looks/sculpted/build.mjs [name ...]              the shared library in looks/sculpted/sculta/ to
//        ~/.diorama-studio/assets/sculpted/<name>.glb (solids glb "<name>")
//   --sculta <path to sculta.mjs> overrides the tool
// sculta-3d (GPL-3.0-or-later) is a tool we run, never copied into the skill (SHR-06); the GLBs it writes are ours.
// Found as: --sculta, else the engine's own copy (engine/node_modules/sculta-3d, pinned 0.4.6 in engine/package.json,
// installed by npm ci). Builds are cached: a source older than its GLB is skipped.
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), i = args.indexOf("--sculta");
const video = args[0] && !args[0].startsWith("--") && fs.existsSync(path.join(path.resolve(args[0]), "sculta")) ? path.resolve(args.shift()) : null;
const SRC = video ? path.join(video, "sculta") : path.join(HERE, "sculta");
const bin = (i >= 0 ? args[i + 1] : null) ?? path.join(HERE, "..", "..", "node_modules", "sculta-3d", "bin", "sculta.mjs");
if (!fs.existsSync(bin)) {
  console.log(`FAIL sculta-3d is not installed (looked at ${bin})\n     fix: cd engine && npm ci (sculta-3d 0.4.6 is in engine/package.json)`);
  process.exit(1);
}
const out = video ? path.join(video, "props", "sculpted") : path.join(os.homedir(), ".diorama-studio", "assets", "sculpted");
fs.mkdirSync(out, { recursive: true });
const names = args.filter((a, k) => !a.startsWith("--") && args[k - 1] !== "--sculta");
const list = names.length ? names : fs.readdirSync(SRC).filter((f) => f.endsWith(".sculta")).map((f) => f.slice(0, -7));
let bad = 0;
for (const n of list) {
  const src = path.join(SRC, `${n}.sculta`), glb = path.join(out, `${n}.glb`);
  if (!fs.existsSync(src)) { console.log(`FAIL no source ${n}.sculta\n     fix: write ${path.relative(process.cwd(), SRC)}/${n}.sculta`); bad++; continue; }
  if (fs.existsSync(glb) && fs.statSync(glb).mtimeMs > fs.statSync(src).mtimeMs) { console.log(`${n}: kept`); continue; }
  const r = spawnSync(process.execPath, [bin, "eval", "--scene", "--no-strict", "--out", glb, src], { encoding: "utf8" });
  if (r.status !== 0) { console.log(`FAIL ${n}: ${(r.stderr || r.stdout).trim().split("\n").slice(-3).join(" | ")}\n     fix: correct the sculta source (sculta lint ${n}.sculta)`); bad++; continue; }
  console.log(`${n}: ${(fs.statSync(glb).size / 1024).toFixed(0)} KB`);
}
if (video) { // the assets.json rows, so asset_check needs nothing by hand
  const af = path.join(video, "assets.json"), rows = fs.existsSync(af) ? JSON.parse(fs.readFileSync(af, "utf8")) : [];
  for (const n of list) { const file = `props/sculpted/${n}.glb`; if (!rows.some((r) => r.file === file)) rows.push({ file, source: `sculta/${n}.sculta, built with sculta-3d`, url: "", licence: "own work" }); }
  fs.writeFileSync(af, JSON.stringify(rows, null, 1));
}
process.exit(bad ? 1 : 0);
