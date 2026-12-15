// brief_check: the brief card before any paid call (BRF-02/03/06/08, FCT-01/03/05/07, TXT-07).
//   node checks/brief_check.mjs <videoDir>        (reads <videoDir>/brief.md, template: templates/brief.md)
// Word budget vs length (per-language rate, within 10%), every beat mapped to a picture the kit or a planned build
// can make, the scene budget (4 sets and 6 new props per 60 s), every number or name cited to a fact with a source,
// numbers backed by 2 sources or marked single, quote marks only around verbatim source text, no em dashes,
// no banned phrases, and every character covered by the caption fonts.
import fs from "fs";
import path from "path";
import { reporter, sections, table, captionGlyphs, words, EM, ROOT, ENGINE, readJSON, LENGTH, voiceRate, wordsFor, userConfig } from "./lib.mjs";
import { brandBrief, claimLines, stakesRules } from "./story_rules.mjs";

const dir = path.resolve(process.argv[2] ?? "");
const file = path.join(dir, "brief.md");
if (!fs.existsSync(file)) { console.log(`usage: node checks/brief_check.mjs <videoDir> (no brief.md in ${dir}; copy templates/brief.md)`); process.exit(2); }
const R = reporter("brief_check", dir), md = fs.readFileSync(file, "utf8"), S = sections(md);
const card = Object.fromEntries(table(S._top).map((r) => [r.field, r.value]));
const rows = table(S.script), facts = table(S.facts);
const list = (k) => (S[k] ?? []).map((l) => /^-\s+(.*)$/.exec(l.trim())?.[1]).filter(Boolean);
const buildLines = list("builds").map((l) => [l.split(":")[0].trim().toLowerCase(), l.slice(l.indexOf(":") + 1).trim()]);
const builds = buildLines.map((b) => b[0]), titles = list("titles");

// ---- card fields ----
for (const k of ["topic", "kind", "angle", "hook", "look", "language", "length", "voice", "cost", "render time", "total time"])
  if (!card[k] || card[k].startsWith("<") || /^(tbd|todo|tba|\?+|n\/a|-)$/i.test(card[k].trim())) R.fail(`card.${k}`, `the brief card has no ${k}${card[k] ? ` ("${card[k]}" is a placeholder)` : ""}`, `fill the ${k} row of the card (templates/brief.md; brief_check prints the cost and times to copy)`);
if (card.aspect && !/^9\s*:\s*16$/.test(card.aspect.trim())) R.fail("card.aspect", `the card says ${card.aspect}; the skill makes 9:16 only`, "drop the aspect row or write 9:16");
if (!rows.length) R.fail("script", "no Script table", "add the ## Script table from templates/brief.md");
const len = Number(card.length), lang = (card.language ?? "en").toLowerCase(), kind = (card.kind ?? "").toLowerCase();
const VR = voiceRate(card.voice, lang), rate = Number(card.rate) || VR.wps;

// ---- word budget (BRF-02): the length contract shared with vo_check (checks/lib.mjs LENGTH) ----
const say = rows.map((r) => r.say).join(" "), n = /^(ja|zh|ko)/.test(lang) ? say.replace(/\s/g, "").length : words(say).length;
const BB = brandBrief(dir), want = wordsFor(len, rate, !!BB), off = (n - want) / want;
R.note(`length contract: ${len} s = ${LENGTH.head} s head + ${Math.round(want)} words at ${rate} words/s (${VR.from}) + ${BB ? `${LENGTH.endcard} s for the end card (caption clear and a 2.5 s hold)` : `${LENGTH.tail} s tail`}, within ${LENGTH.tol * 100}%`);
if (!VR.from.startsWith("measured")) R.warn("rate", `the voice ${card.voice} has no measured rate on this PC; the budget uses ${VR.from}. Run node providers/run.mjs <videoDir> rate once (about 0.01 USD, cached per voice) for an exact budget`);
// a short read is padded by the mix with a planned hold and music, never a paid retake (DRYRUN-4 row 4): up to 15% under
if (len && off < -LENGTH.tol && off >= -0.15) R.note(`${n} words is ${(-off * 100).toFixed(0)}% under: the mix pads the gap with a planned hold and music`);
else if (len && Math.abs(off) > LENGTH.tol) {
  const cut = Math.round(n - want);
  R.fail("length", `${n} words for ${len} s at ${rate} words/s is ${(off * 100).toFixed(0)}% ${off > 0 ? "over" : "under"} (${Math.round(want)} wanted)`,
    off > 0 ? `cut about ${cut} words; the longest beats are ${rows.map((r) => [r["#"], words(r.say).length]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i, w]) => `#${i} (${w})`).join(", ")}` : `add about ${-cut} words or shorten the length`);
}

// ---- picture mapping and scene budget (BRF-03, BRF-06) ----
const kitModels = fs.readdirSync(path.join(ENGINE, "public", "assets", "models")).map((x) => x.toLowerCase());
const scultaDir = path.join(ENGINE, "looks", "sculpted", "sculta");
const sculta = [scultaDir, path.join(dir, "sculta")].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith(".sculta")).flatMap((f) => [f.slice(0, -7), ...[...fs.readFileSync(path.join(d, f), "utf8").matchAll(/^([a-z][a-z0-9_]*)\s*=/gm)].map((m) => m[1])]));
const animals = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, "config", "animals.json"), "utf8")).kinds);
const ROOM_ITEMS = ["desk", "chair", "pc", "monitor", "laptop", "lamp", "bed", "window"]; // world/furniture.ts: a room build brings them
const roomBuild = buildLines.some(([, how]) => /^world\s*:\s*rooms?\b/i.test(how));
const KNOWN = { set: new Set(["garden", ...builds]), props: new Set([...kitModels, ...sculta, ...builds, ...(roomBuild ? ROOM_ITEMS : [])]) };
const sets = new Set(), newProps = new Set();
for (const r of rows) {
  const id = `#${r["#"]}`, pic = Object.fromEntries((r.picture ?? "").split(";").map((p) => p.split(":")).filter((p) => p.length > 1).map(([k, v]) => [k.trim().toLowerCase(), v.trim()]));
  if (!pic.action) { R.fail(`picture${id}`, `beat ${id} has no action in its picture`, "write `action: <what happens on screen>` in the picture column"); continue; }
  if (!pic.set) R.fail(`picture${id}.set`, `beat ${id} names no set`, `add \`set: <name>\`; kit sets: ${[...KNOWN.set].join(", ")}`);
  else if (!KNOWN.set.has(pic.set.toLowerCase())) R.fail(`picture${id}.set`, `beat ${id}: set "${pic.set}" is not in the kit or the Builds list`, `use one of ${[...KNOWN.set].join(", ")}, or add it under ## Builds`);
  else sets.add(pic.set.toLowerCase());
  for (const p of (pic.props ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    if (!KNOWN.props.has(p)) R.fail(`picture${id}.props.${p}`, `beat ${id}: prop "${p}" is not in the kit or the Builds list`, `add it under ## Builds with how it is made, or pick a kit prop (engine/public/assets/models, looks/sculpted/sculta)`);
    else if (builds.includes(p)) { // a build is one piece of work: every part of one sculta file counts once, and
      // world helpers (a car, a product) are drawn by the engine for free (DRYRUN-5 row 3)
      const how = buildLines.find(([n]) => n === p)[1];
      if (!/^(world|creature|thing)\s*:/i.test(how)) newProps.add(/^sculta\s*:/i.test(how) ? how.toLowerCase().replace(/\s+/g, "") : p);
    }
  }
  if (pic.animal && !animals.includes(pic.animal.toLowerCase())) R.fail(`picture${id}.animal`, `beat ${id}: animal "${pic.animal}" has no rig`, `use one of ${animals.join(", ")}`);
}
const maxSets = Math.ceil((4 * len) / 60), maxProps = Math.ceil((6 * len) / 60);
if (sets.size > maxSets) R.fail("budget.sets", `${sets.size} sets for ${len} s (at most ${maxSets})`, "merge places: show two beats in one set from different angles");
if (newProps.size > maxProps) R.fail("budget.props", `${newProps.size} new props for ${len} s (at most ${maxProps})`, `merge or drop builds; kit props cost nothing (${[...newProps].join(", ")})`);

// ---- every build names a route the engine has (DRYRUN-1 row 2): world helper, kit, free fetch, fal hero, sculta ----
const HELPERS = ["things", "crops", "wheat", "terrain", "water", "canal", "river", "road", "building", "town", "forest", "ship", "boat", "tug", "loco", "car", "truck", "train", "anim", "pavement", "kerb", "crossing", "bench", "product", "decal", "harness", "attach", "walk", "room", "rooms"];
const CAT = readJSON(path.join(ROOT, "config", "catalogue.json"));
const SPC = readJSON(path.join(ROOT, "config", "species.json")), FAM = readJSON(path.join(ROOT, "config", "families.json"));
const famKinds = new Set([...Object.values(FAM.families).flat(), ...Object.keys(FAM.aliases ?? {})].map((k) => String(k).toLowerCase()));
const isCreature = (w) => { const n = w.toLowerCase().split(/[,(]/)[0].trim(); return !!SPC.presets[n] || !!SPC.aliases[n] || !!SPC.presets[n.replace(/s$/, "")] || Object.values(SPC.keywords).flat().some((k) => n.includes(k)); };
const ROUTES = `creature: <species (config/species.json)>, thing: <kind (config/families.json)>, world: <${HELPERS.join(" | ")}>, kit: <model>, fetch: <catalogue name | polyhaven:id | kenney:pack/model | quaternius:url/model>, fal3d: <prompt>${(card.look ?? "").includes("sculpted") ? ", sculta: <name>" : ""}`;
let heroes = 0;
for (const [name, how] of buildLines) {
  const m = /^(world|kit|fetch|fal3d|sculta|creature|thing)\s*:\s*(.*)$/i.exec(how), kind = m?.[1].toLowerCase(), what = (m?.[2] ?? "").trim();
  const ok = kind === "creature" ? isCreature(what) : kind === "thing" ? famKinds.has(what.split(/[,(]/)[0].trim().toLowerCase()) : kind === "world" ? HELPERS.includes(what.split(/[\s,]/)[0].toLowerCase()) : kind === "kit" ? kitModels.includes(what.toLowerCase())
    : kind === "fetch" ? !!CAT.models[what] || /^(polyhaven|kenney|quaternius|url):\S+/.test(what) : kind === "fal3d" ? !!what : kind === "sculta" ? (card.look ?? "").includes("sculpted") : false;
  if (!ok) R.fail(`build.${name}`, `build "${name}" has no route the engine can make ("${how}")`, `write it as one of: ${ROUTES}`);
  if (kind === "fal3d") heroes++;
}

// ---- cost and time, computed (DRYRUN-1 rows 3 and 20) ----
const M = readJSON(path.join(ROOT, "config", "models.json")).fal, sound = (S.sound ?? []).map((l) => l.trim());
const falMusic = sound.some((l) => /^-\s*music\s*:\s*fal/i.test(l)), sfxPaid = sound.filter((l) => /^-\s*sfx\s/i.test(l) && !/:\s*synth:/i.test(l));
const sfxSec = sfxPaid.reduce((a, l) => a + Number(/;\s*([\d.]+)\s*s/.exec(l)?.[1] ?? 3), 0);
const est = (say.length / 1000) * M.voice.usd + (falMusic ? Math.ceil((len + 5) / 60) * M.music.usd : 0) + sfxSec * M.sfx.usd + heroes * (M.imageCheap.usd + M.imageTo3d.usd);
const cost = Number(String(card.cost ?? "").replace(/[^\d.]/g, ""));
if (!(Math.abs(cost - est) <= Math.max(0.1, est * 0.3))) R.fail("cost", `the card says ${card.cost} USD; computed ${est.toFixed(2)} (voice${falMusic ? ", fal music" : ", free score"}, ${sfxPaid.length} paid sfx, ${heroes} fal heroes)`, `write ${est.toFixed(2)} in the cost row`);
if (est > 5) R.fail("cost.cap", `computed cost ${est.toFixed(2)} USD is over the 5 USD cap`, "use the free score and synth sfx, fewer heroes, or ask the user to raise the cap");
const spf = userConfig().secPerFrameScene ?? 0.06, rmin = Math.max(1, Math.round((len * 30 * spf * 1.2 + len * 2) / 60));
R.note(`time rule of thumb: render about ${rmin} min (${spf} s/frame plus encode), total about ${12 + rmin} min (plan, preview and checks, plus one render)`);

// ---- facts (FCT-01, FCT-03, FCT-05, FCT-07) ----
const fid = new Map(facts.map((f) => [f.id, f]));
const NUMW = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|billion|dozen)\b/i;
const topicWords = new Set(words(card.topic ?? "").map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, ""))); // the topic's own place names are not claims (row 4)
const proper = (s) => s.split(/(?<=[.!?:])\s+/).flatMap((sen) => sen.split(/\s+/).slice(1)).filter((w) => /^[A-Z][a-z]*[A-Z]|^[A-Z][a-z]{2,}/.test(w) && w !== "I" && !topicWords.has(w.toLowerCase().replace(/[^\p{L}]/gu, "")));
for (const r of rows) {
  const id = `#${r["#"]}`, text = `${r.say} ${r.show ?? ""}`, cites = (r.facts ?? "").split(/[\s,]+/).filter(Boolean);
  for (const c of cites) if (!fid.has(c)) R.fail(`fact${id}.${c}`, `beat ${id} cites ${c}, which is not in the Facts table`, `add ${c} to ## Facts or fix the id`);
  const claims = [...(/\d/.test(text) || NUMW.test(text) ? ["a number"] : []), ...(proper(text).length ? [`names (${proper(text).slice(0, 3).join(", ")})`] : [])];
  if (kind !== "story" && claims.length && !cites.length) R.fail(`fact${id}`, `beat ${id} states ${claims.join(" and ")} with no fact cited`, "cite the fact id that backs it in the facts column, or reword without the claim");
  for (const q of text.matchAll(/["“]([^"”]{3,})["”]/g))
    if (!facts.some((f) => f.quote && f.quote.includes(q[1].trim()))) R.fail(`quote${id}`, `beat ${id} quotes "${q[1].slice(0, 40)}" but no fact holds that text word for word`, "copy the exact source text into the fact's quote column, or remove the quote marks and reword");
}
for (const f of facts) {
  const urls = (f.sources ?? "").split(/\s+/).filter((u) => /^https?:\/\//.test(u));
  // a brand's own fact (its provable claim, its product description) may come from the brand brief when the brand
  // has no page to cite (DRYRUN-5 row 2): sources `bi/brief.json`, with the brief present
  const fromBrand = !!BB && /(^|\s)(bi\/brief\.json|brand:)/.test(f.sources ?? "");
  if (fromBrand) continue;
  if (!urls.length) R.fail(`source.${f.id}`, `fact ${f.id} has no source URL`, "put the page URL in the sources column (a brand's own claim may cite bi/brief.json)");
  if ((/\d/.test(f.claim) || NUMW.test(f.claim)) && urls.length < 2 && !/single/i.test(f.note ?? "")) R.fail(`source.${f.id}`, `fact ${f.id} is a number with one source`, "add a second independent source, or write `single` in its note column so the card says so");
}

// ---- claims (brand review Q96, DRYRUN-4 row 22): with a brand brief (bi/brief.json), every spoken clause that
// sounds like a claim or has the product doing something must be one of its provable_claims, word for word ----
if (BB) for (const c of claimLines(rows.map((r) => ({ id: r["#"], text: r.say })), BB))
  R.fail(`claim.${c.id}`, `beat ${c.id}: "${c.clause}" sounds like a claim (${c.why}); provable: ${JSON.stringify(BB.provable_claims ?? [])}`, "say only a provable claim word for word, or show the benefit in the picture and say what the viewer sees, without the product as the subject");

// ---- story stakes (seat C, DRYRUN-4 fix run): a want and stakes before the brand, no tag line, no closing name ----
if (BB) for (const x of stakesRules(card, rows, BB)) R.fail(x.id, x.msg, x.fix);

// ---- text rules (BRF-08, TXT-07) ----
md.split(/\r?\n/).forEach((l, i) => { if (l.includes(EM)) R.fail(`dash.L${i + 1}`, `em dash on line ${i + 1}`, "replace it with a comma, a colon, a full stop or brackets"); });
const BAN = readJSON(path.join(ROOT, "config", "banned.json")).phrases, copy = [...rows.map((r) => `${r.say} ${r.show ?? ""}`), ...titles];
for (const p of BAN) { const re = new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"); copy.forEach((t) => { if (re.test(t)) R.fail(`banned.${p}`, `banned phrase "${p}" in "${t.slice(0, 50)}"`, "reword it plainly"); }); }
const G = captionGlyphs(), missing = new Set();
for (const t of copy) for (const ch of t) { const c = ch.codePointAt(0); if (c > 32 && !G.has(c)) missing.add(ch); }
if (missing.size) R.fail("glyphs", `the caption fonts lack ${[...missing].join(" ")}`, "add an OFL font for that script to engine/public/fonts and text/fonts.ts, or rewrite those characters");

R.note(`copy into the card: cost ${est.toFixed(2)} USD, render time about ${rmin} min, total time about ${12 + rmin} min`);
R.end(`${rows.length} beats, ${n} words (${Math.round(want)} wanted), ${sets.size} sets, ${newProps.size} new props, ${facts.length} facts`);
