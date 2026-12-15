// release_check: run before shipping the skill, not per video (SET-09, KEY-02, SHR-04).
//   node checks/release_check.mjs [--strict]
// Only allowlisted files (config/release.json; internal docs and test videos are listed and skipped), no absolute
// paths, no keys or .env files, no per-user or licensed files (Fab models, the public/v and public/user links), no em
// dashes, and every code file under 300 lines. --strict also fails on internal files present in the folder.
import fs from "fs";
import path from "path";
import { reporter, ROOT, readJSON, EM } from "./lib.mjs";

const R = reporter("release_check"), C = readJSON(path.join(ROOT, "config", "release.json"));
const glob = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*") + "$");
const INC = C.include.map(glob), INT = C.internal.map(glob);
const files = [];
const walk = (d, rel = "") => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r = rel + e.name;
    if (e.isSymbolicLink() || (e.isDirectory() && fs.lstatSync(path.join(d, e.name)).isSymbolicLink())) { R.fail(`link.${r}`, `${r} is a link (it points at user files: copying the folder would copy them)`, "delete the link; render.mjs makes it again at render time"); continue; }
    if (e.isDirectory()) { if (!C.skipDirs.includes(e.name)) walk(path.join(d, e.name), r + "/"); else if (args.strict && e.name !== "node_modules") R.fail(`internal.${r}`, `${r}/ is internal`, "leave it out of the package"); continue; }
    files.push(r);
  }
};
const args = { strict: process.argv.includes("--strict") };
walk(ROOT);
const TEXT = /\.(md|mjs|js|ts|tsx|json|txt|sculta|css|html)$/i, CODE = /\.(mjs|js|ts|tsx)$/i;
const ABS = /(?<![\w/])[A-Za-z]:[\\/](?![\\/])|\/Users\/[A-Za-z]|\/home\/[a-z]|\\Users\\/;
const KEYS = [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{32}/i, /\bsk[-_][A-Za-z0-9]{24,}/, /FAL_KEY\s*=\s*['"]?[A-Za-z0-9]{8,}/, /xi-api-key['"]?\s*[:=]\s*['"][A-Za-z0-9]{16,}/i, /AKIA[0-9A-Z]{16}/];
let shipped = 0;
for (const f of files) {
  if (INT.some((re) => re.test(f))) { if (args.strict) R.fail(`internal.${f}`, `${f} is internal`, "leave it out of the package"); continue; }
  if (!INC.some((re) => re.test(f))) { R.fail(`file.${f}`, `${f} is not on the allowlist`, "delete it, or add its pattern to config/release.json if it belongs in the skill"); continue; }
  shipped++;
  if (/(^|\/)\.env/.test(f) || /labrador|feralmotion/i.test(path.basename(f)) && /\.(glb|gltf|fbx|blend)$/i.test(f)) R.fail(`licensed.${f}`, `${f} is a key file or a per-user licensed model`, "remove it; users fetch licensed models themselves (config/animals.json)");
  if (!TEXT.test(f)) continue;
  const lines = fs.readFileSync(path.join(ROOT, f), "utf8").split(/\r?\n/);
  if (f.endsWith("release_check.mjs")) continue; // holds the patterns themselves
  lines.forEach((l, i) => {
    if (ABS.test(l)) R.fail(`abs.${f}:${i + 1}`, `${f}:${i + 1} has an absolute path: ${l.trim().slice(0, 80)}`, "use a path relative to the skill root, the video folder or ~/.diorama-studio");
    if (KEYS.some((re) => re.test(l))) R.fail(`key.${f}:${i + 1}`, `${f}:${i + 1} looks like a key`, "remove it now and rotate the key; keys live only in the environment (FAL_KEY)");
    if (l.includes(EM)) R.fail(`dash.${f}:${i + 1}`, `${f}:${i + 1} has an em dash`, "use a comma, a colon, a full stop or brackets");
  });
  if (CODE.test(f) && lines.length > 300) R.fail(`lines.${f}`, `${f} has ${lines.length} lines`, "split it under 300 lines");
}
R.end(`${shipped} files to ship, ${files.length - shipped} skipped or flagged`);
