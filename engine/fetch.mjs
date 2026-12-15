// Fetch a free 3D model into a video's own cache, with its licence row in assets.json (ENGINE.md "Free models").
//   node engine/fetch.mjs <videoDir> <name | polyhaven:<id> | kenney:<pack>/<model> | quaternius:<zip url>/<model> | url:<url>> [--licence "<text>"] [--res 1k]
// Prints the path to use in plan.set.models[].file (relative to the video folder). Already fetched = no download.
// Licences come from config/catalogue.json (Poly Haven and Kenney CC0; Quaternius QAL v1.0: renders allowed, the raw
// files are never shared, so they live only in the video's cache). Downloads are data: nothing fetched is run.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "catalogue.json"), "utf8"));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [dirArg, nameArg] = args;
if (!dirArg || !nameArg) { console.log("usage: node engine/fetch.mjs <videoDir> <name | polyhaven:<id> | kenney:<pack>/<model> | url:<url>> [--licence <text>]"); process.exit(2); }
const dir = path.resolve(dirArg), src = CAT.models[nameArg]?.src ?? nameArg, UA = { "User-Agent": "diorama-studio asset fetch" };
const get = async (url, file, referer) => {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const r = await fetch(url, { headers: referer ? { ...UA, Referer: referer } : UA, redirect: "follow" });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
};
const unzip = (zip, out) => {
  if (fs.existsSync(out)) return;
  fs.mkdirSync(out, { recursive: true });
  // Windows' own bsdtar reads zip files (GNU tar from Git Bash would read "N:" as a remote host)
  const win = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : null;
  const r = spawnSync(win && fs.existsSync(win) ? win : "tar", ["-xf", zip, "-C", out], { encoding: "utf8" });
  if (r.status !== 0) { fs.rmSync(out, { recursive: true, force: true }); throw new Error(`could not unpack ${path.basename(zip)}: ${r.stderr}`); }
};
const find = (d, model) => {
  const all = [];
  const walk = (p) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); if (e.isDirectory()) walk(q); else all.push(q); } };
  walk(d);
  const want = model.toLowerCase();
  const hits = all.filter((f) => /\.(glb|gltf)$/i.test(f) && path.basename(f).toLowerCase().replace(/\.(glb|gltf)$/, "") === want);
  return hits.sort((a, b) => (/\.glb$/i.test(a) ? -1 : 1) - (/\.glb$/i.test(b) ? -1 : 1))[0]
    ?? (() => { throw new Error(`no model "${model}" in the pack; some names: ${all.filter((f) => /\.glb$/i.test(f)).slice(0, 12).map((f) => path.basename(f, ".glb")).join(", ")}`); })();
};

const cache = path.join(dir, "cache", "assets");
let file, row;
try {
  const [kind, ...rest] = src.split(":"), ref = rest.join(":");
  if (kind === "polyhaven") {
    const res = opt("--res", "1k"), j = await (await fetch(`https://api.polyhaven.com/files/${ref}`, { headers: UA })).json(), g = j?.gltf?.[res]?.gltf;
    if (!g) throw new Error(`Poly Haven has no ${res} glTF for "${ref}" (see https://polyhaven.com/models)`);
    const out = path.join(cache, "polyhaven", ref);
    file = await get(g.url, path.join(out, path.basename(new URL(g.url).pathname)));
    for (const [rel, inc] of Object.entries(g.include ?? {})) await get(inc.url, path.join(out, rel));
    row = { source: `Poly Haven ${ref}`, url: `https://polyhaven.com/a/${ref}`, licence: CAT.sources.polyhaven.licence };
  } else if (kind === "kenney") {
    const [pack, model] = [ref.split("/")[0], ref.split("/").slice(1).join("/")], zip = path.join(cache, "kenney", `${pack}.zip`);
    if (!fs.existsSync(zip)) {
      // the site's own signed-link endpoint (never a page's download button)
      const id = Buffer.from(`assets/${pack}`).toString("hex"), j = await (await fetch(`https://kenney.nl/download-link/${id}`, { headers: { ...UA, Accept: "application/json", Referer: `https://kenney.nl/assets/${pack}` } })).json();
      if (!j?.url) throw new Error(`Kenney gave no download for "${pack}" (check the pack name at https://kenney.nl/assets/${pack})`);
      await get(j.url, zip, `https://kenney.nl/assets/${pack}`);
    }
    unzip(zip, path.join(cache, "kenney", pack));
    file = find(path.join(cache, "kenney", pack), model);
    row = { source: `Kenney ${pack} / ${model}`, url: `https://kenney.nl/assets/${pack}`, licence: CAT.sources.kenney.licence };
  } else if (kind === "quaternius" || kind === "url") {
    const m = /^(.*\.zip)(?:\/(.+))?$/i.exec(ref), name = path.basename(new URL(m ? m[1] : ref).pathname), base = path.join(cache, kind, name.replace(/\.[^.]+$/, ""));
    const licence = kind === "quaternius" ? CAT.sources.quaternius.licence : opt("--licence");
    if (!licence) throw new Error("url: sources need --licence \"<the licence text>\" (only free licences: CC0, CC-BY 4.0 credited, or one allowing videos)");
    if (m) { const zip = await get(m[1], path.join(base, name)); unzip(zip, path.join(base, "files")); file = find(path.join(base, "files"), m[2] ?? ""); }
    else file = await get(ref, path.join(base, name));
    row = { source: kind === "quaternius" ? `Quaternius ${name}` : name, url: m ? m[1] : ref, licence };
  } else throw new Error(`unknown source "${src}": use a name from config/catalogue.json, polyhaven:, kenney:, quaternius: or url:`);
} catch (e) { console.log(`FAIL fetch ${nameArg}: ${e.message}`); process.exit(1); }

const rel = path.relative(dir, file).replace(/\\/g, "/"), af = path.join(dir, "assets.json");
const list = fs.existsSync(af) ? JSON.parse(fs.readFileSync(af, "utf8")) : [];
if (!list.some((a) => a.file === rel)) { list.push({ file: rel, ...row }); fs.writeFileSync(af, JSON.stringify(list, null, 1)); }
console.log(`${nameArg}: ${rel} (${row.licence})`);
