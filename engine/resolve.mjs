// One resolver for any noun in a plan (ENGINE.md "Things"): procedural first, then the free catalogue, then fal.
//   node engine/resolve.mjs <videoDir> [noun ...] [--fal]
// With no nouns it reads plan.json: set.things[].kind, set.models (ids whose file is not on disk yet) and
// creatures[].species. Each noun is resolved in order:
//   1. procedural: a kind or alias in config/families.json (code-built things, crops, effects) or a species preset or
//      alias in config/species.json (creatures); the licence row is "own work" (written to assets.json)
//   2. free catalogue: config/catalogue.json by name, alias or its "what" text; fetched by engine/fetch.mjs, which
//      writes the licence row (a page: entry has no direct file: the line says where to get it by hand)
//   3. fal hero prop: prints the exact command and its price from FAL.md; it spends only with --fal (cost cap 5 USD)
// One line per noun: the route and the result.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const J = (p, d = null) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : d);
const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith("--"))), pos = args.filter((a) => !a.startsWith("--"));
const [dirArg, ...nounsArg] = pos;
if (!dirArg) { console.log("usage: node engine/resolve.mjs <videoDir> [noun ...] [--fal]"); process.exit(2); }
const dir = path.resolve(dirArg), plan = J(path.join(dir, "plan.json"), {});
const FAM = J(path.join(ROOT, "config", "families.json"), { families: {}, aliases: {} }), CAT = J(path.join(ROOT, "config", "catalogue.json"), { models: {} });
const SP = J(path.join(ROOT, "config", "species.json"), { presets: {}, aliases: {} });

const norm = (s) => String(s).toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const forms = (n) => { const a = norm(n), b = a.replace(/ /g, ""); return [...new Set([a, b, a.replace(/ies$/, "y"), a.replace(/s$/, ""), a.replace(/es$/, ""), b.replace(/s$/, ""), b.replace(/es$/, "")])]; };

const procedural = (noun) => {
  for (const f of forms(noun)) {
    const k = FAM.aliases?.[f] ?? f;
    for (const [fam, kinds] of Object.entries(FAM.families ?? {})) if (kinds.includes(k)) return { family: fam, kind: k };
    const s = SP.aliases?.[f] ?? f;
    if (SP.presets?.[s]) return { family: "creatures", kind: s };
  }
  return null;
};
const catalogue = (noun) => {
  const M = CAT.models ?? {}, F = forms(noun);
  for (const f of F) for (const key of [f, f.replace(/ /g, "_")]) if (M[key]) return key;
  for (const f of F) { const hit = Object.entries(M).find(([k, v]) => norm(k).split(" ").includes(f) || norm(v.what ?? "").split(" ").includes(f)); if (hit) return hit[0]; }
  return null;
};
const falPrice = () => {
  const t = fs.existsSync(path.join(ROOT, "FAL.md")) ? fs.readFileSync(path.join(ROOT, "FAL.md"), "utf8") : "";
  const line = t.split("\n").find((l) => /hero prop/i.test(l));
  return line ? (line.match(/\$\s?[\d.]+(?!.*\$)/)?.[0] ?? "about $0.55").replace(/\s/g, "") : "about $0.55";
};
const ledger = (row) => {
  const af = path.join(dir, "assets.json"), list = J(af, []);
  const i = list.findIndex((r) => r.file === row.file);
  if (i >= 0) list[i] = { ...list[i], ...row }; else list.push(row);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(af, JSON.stringify(list, null, 1));
};

// the nouns: given, or read from the plan
let nouns = nounsArg;
if (!nouns.length) {
  const S = plan.set ?? {};
  nouns = [...(S.things ?? []).map((t) => t.kind), ...(S.crops ?? []).map((c) => c.kind ?? "wheat"), ...(plan.creatures ?? []).map((c) => c.species ?? c.kind).filter(Boolean),
    ...(S.models ?? []).filter((m) => m.file && !fs.existsSync(path.join(dir, m.file))).map((m) => m.id), ...(plan.fx ?? []).map((f) => f.kind).filter((k) => ["dust", "smoke", "fire", "splash"].includes(k))];
}
nouns = [...new Set(nouns)];
if (!nouns.length) { console.log("resolve: no nouns (give some, or add set.things, creatures or set.models to plan.json)"); process.exit(0); }
let bad = 0;
for (const noun of nouns) {
  const P = procedural(noun);
  if (P) {
    ledger({ file: `procedural:${P.family}/${P.kind}`, source: "diorama-studio engine (procedural, code-built)", url: "", licence: "own work" });
    console.log(`${noun}: procedural ${P.family}/${P.kind} (own work, row in assets.json)`); continue;
  }
  const key = catalogue(noun);
  if (key) {
    const e = CAT.models[key];
    if (String(e.src).startsWith("page:")) { console.log(`${noun}: catalogue ${key} (${e.what}) has no direct file: get it from ${e.src.slice(5)} by hand, then node engine/fetch.mjs ${dirArg} url:<file url> --licence "${CAT.sources?.[e.source ?? "polypizza"]?.licence ?? "its licence"}"`); continue; }
    const r = spawnSync(process.execPath, [path.join(ROOT, "engine", "fetch.mjs"), dir, key], { encoding: "utf8" });
    const out = (r.stdout + r.stderr).trim().split("\n").pop();
    if (r.status === 0) console.log(`${noun}: catalogue ${key}: ${out} (place it in set.models)`);
    else { bad++; console.log(`${noun}: catalogue ${key} failed: ${out}`); }
    continue;
  }
  const cmd = `node providers/run.mjs ${dirArg} hero ${norm(noun).replace(/ /g, "_")} "${noun}"`;
  if (!flags.has("--fal")) { console.log(`${noun}: fal hero prop, ${falPrice()} (not spent): ${cmd}   (rerun with --fal to make it)`); continue; }
  const r = spawnSync(process.execPath, [path.join(ROOT, "providers", "run.mjs"), dir, "hero", norm(noun).replace(/ /g, "_"), noun], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const out = (r.stdout + r.stderr).trim().split("\n").pop();
  if (r.status === 0) console.log(`${noun}: fal hero prop made: ${out}`); else { bad++; console.log(`${noun}: fal hero prop failed: ${out}`); }
}
process.exit(bad ? 1 : 0);
