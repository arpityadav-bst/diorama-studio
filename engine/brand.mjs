// The brand handoff with brand-integration (SKILL.md "Brand"). File arguments resolve against the working folder,
// then the video folder (DRYRUN-5 row 6). The lean path is `identity` and `take` with no integration plan; `story`,
// `retime` and a `take <integration-plan.json>` are for a colleague who runs brand-integration's full plan.
//   node engine/brand.mjs <videoDir> story                 the brief's story (written WITHOUT the brand) as
//        <videoDir>/bi/story-in.md in brand-integration's format: the format line, a seconds table, "Brand: none yet",
//        the hook and the payoff promise marked. Seconds come from words.json when the voice exists, else from the
//        word budget.
//   node engine/brand.mjs <videoDir> identity <brief.json>  the brief's `identity` block into plan.brand (colours by
//        role, fonts, logos), logos and fonts copied into <videoDir>/brand/ with their assets.json rows. An empty or
//        missing block leaves the diorama look alone.
//   node engine/brand.mjs <videoDir> take    with no file: the end card from bi/brief.json (name, its first 2
//        provable claims word for word) after the last caption, held to the end.
//   node engine/brand.mjs <videoDir> take <integration-plan.json>   the integrated beats back: brand-beats.json (every
//        beat with its seconds as frames, its shot note and the plan fields it maps to), and, once plan.json exists,
//        the end card (brand name, lockup, claims word for word) and the echo shot's match: "first".
import fs from "fs";
import path from "path";
import { sections, table, readJSON, LENGTH } from "../checks/lib.mjs";
import { addAsset, stage } from "./runstate.mjs";

const [dirArg, cmd, fileArg] = process.argv.slice(2), dir = path.resolve(dirArg ?? "");
const file = fileArg && [path.resolve(fileArg), path.join(dir, fileArg)].find((p) => fs.existsSync(p)) || (fileArg && path.resolve(fileArg));
const fail = (m, fix) => { console.log(`FAIL ${m}\n     fix: ${fix}`); process.exit(1); };
if (!dirArg || !["story", "identity", "take", "retime", "review", "verdict"].includes(cmd)) { console.log("usage: node engine/brand.mjs <videoDir> story | identity <brief.json> | take <integration-plan.json> | retime <integration-plan.json> | review | verdict"); process.exit(2); }
if (["retime", "review", "verdict"].includes(cmd)) { (await import("./brand2.mjs")).run(dir, cmd, file); process.exit(0); }
const A = (p) => path.join(dir, p), planP = A("plan.json");
const fps = fs.existsSync(planP) ? readJSON(planP).fps : 30;

if (cmd === "story") {
  if (!fs.existsSync(A("brief.md"))) fail("no brief.md", "write the brief first (SKILL.md step 2)");
  const S = sections(fs.readFileSync(A("brief.md"), "utf8")), card = Object.fromEntries(table(S._top).map((r) => [r.field, r.value])), rows = table(S.script);
  const W = fs.existsSync(A("words.json")) ? readJSON(A("words.json")) : null, len = Number(card.length) || 60;
  let t = LENGTH.head, k = 0;
  const per = (len - LENGTH.head - LENGTH.tail) / Math.max(1, rows.reduce((a, r) => a + r.say.split(/\s+/).length, 0));
  const lines = rows.map((r, i) => {
    const n = r.say.split(/\s+/).filter(Boolean).length, a = W ? W[k]?.s ?? t : t, b = W ? W[Math.min(W.length - 1, k + n - 1)]?.e ?? a + n * per : a + n * per;
    k += n; t = b;
    const mark = i === 0 ? "Hook: " : i === rows.length - 1 ? "Payoff: " : "";
    return `| ${(i === 0 ? 0 : a).toFixed(1)} to ${(i === rows.length - 1 ? len : b).toFixed(1)} | ${mark}${r.say} (picture: ${(r.picture ?? "").replace(/\|/g, "/")}) |`;
  });
  const out = [`# Story before integration (diorama-studio, ${card.topic ?? ""})`, "",
    `Format: ${card.look ?? "diorama"} look, ${len} s, ${card.aspect ?? "9:16"}, narrated by ${card.voice ?? "a stock voice"} (${card.language ?? "en"}).`,
    "Brand: none yet", "", `Hook: "${rows[0]?.say ?? ""}" Payoff promise: ${card.angle ?? ""}`, "", "| Seconds | Beat |", "|---|---|", ...lines, ""].join("\n");
  fs.mkdirSync(A("bi"), { recursive: true });
  fs.writeFileSync(A("bi/story-in.md"), out); // brand-integration's work folder (DRYRUN-5 row 8)
  stage(dir, "brand.story");
  console.log(`bi/story-in.md: ${rows.length} beats, ${len} s; hand it to brand-integration (its SKILL.md step 2), then run: node engine/brand.mjs ${dirArg} take <integration-plan.json>`);
}

if (cmd === "identity") {
  if (!file || !fs.existsSync(file)) fail("no brand brief", "node engine/brand.mjs <videoDir> identity <path to brand-integration brief.json>");
  const B = readJSON(file), I = B.identity ?? {}, base = path.dirname(path.resolve(file));
  if (!fs.existsSync(planP)) fail("no plan.json yet", "write the plan (step 6), then apply the identity");
  const plan = readJSON(planP), role = (r) => (I.colours ?? []).find((c) => c.role === r)?.hex;
  const copy = (rel) => { const src = path.join(base, rel), dst = `brand/${path.basename(rel)}`; if (!fs.existsSync(src)) return null; fs.mkdirSync(A("brand"), { recursive: true }); fs.copyFileSync(src, A(dst)); addAsset(dir, { file: dst, source: `${B.brand ?? "the brand"}'s own file, supplied for this campaign (${rel})`, url: "", licence: `brand asset, supplied by ${B.brand ?? "the brand"} for this campaign` }); return dst; };
  const logo = (r) => { const L = (I.logos ?? []).find((l) => l.role === r); const f = L && copy(L.path); return f ? { file: f, on: L.on ?? "light" } : undefined; };
  const font = (r) => { const F = (I.fonts ?? []).find((x) => x.role === r && x.file); return F ? copy(F.file) ?? undefined : undefined; };
  const brand = { name: B.brand, primary: role("primary"), accent: role("accent"), text: role("text"), headline: font("headline"), body: font("body"), lockup: logo("lockup"), mark: logo("mark") };
  for (const k of Object.keys(brand)) if (brand[k] === undefined) delete brand[k];
  if (Object.keys(brand).length <= 1) { delete plan.brand; console.log("identity: empty, the diorama look stays"); }
  else { plan.brand = brand; console.log(`identity -> plan.brand: ${Object.entries(brand).map(([k, v]) => `${k} ${typeof v === "object" ? v.file : v}`).join(", ")}`); }
  fs.writeFileSync(planP, JSON.stringify(plan, null, 1));
}

if (cmd === "take" && !file) { // the lean path: the end card from the brand brief alone
  const BB = fs.existsSync(A("bi/brief.json")) ? readJSON(A("bi/brief.json")) : null;
  if (!BB) fail("no bi/brief.json", "write the brand brief (brand-integration step 1) into <videoDir>/bi/brief.json");
  if (!fs.existsSync(planP)) fail("no plan.json yet", "write the plan first, then run take");
  const plan = readJSON(planP), Wd = fs.existsSync(A("words.json")) ? readJSON(A("words.json")) : [];
  const a = Wd.length ? Math.ceil((Wd[Wd.length - 1].e + 0.65) * fps) : plan.frames - Math.ceil(2.5 * fps);
  if (plan.frames - a < 2.5 * fps) console.log(`FAIL the end card would hold ${((plan.frames - a) / fps).toFixed(2)} s\n     fix: pad the mix to the card's length or end the voice earlier, so the card holds 2.5 s`);
  plan.text = [...(plan.text ?? []).filter((t) => t.kind !== "endcard"), { kind: "endcard", a, b: plan.frames, name: BB.brand, claims: (BB.provable_claims ?? []).slice(0, 2), inworld: true }];
  fs.writeFileSync(planP, JSON.stringify(plan, null, 1));
  stage(dir, "brand.take", { beats: 0 });
  console.log(`end card from frame ${a}: ${BB.brand}${BB.provable_claims?.length ? ", claims: " + BB.provable_claims.slice(0, 2).join(" / ") : ""}`);
}
if (cmd === "take" && file) {
  if (!fs.existsSync(file)) fail("no integration plan", "node engine/brand.mjs <videoDir> take <path to integration-plan.json>, after its check_plan.py printed RESULT: PASS");
  const IP = readJSON(file), F = (s) => Math.round(s * fps);
  // a negated mention ("no label, no text on the screen") is not a label close-up (DRYRUN-4 row 15)
  const said = (s) => String(s ?? "").replace(/\b(no|not|never|without)\b[^.,;]*/gi, "");
  const map = (b) => [b.brand && "a subject for the brand node in these frames (subjects at/size/hold from the note)", /close-up|\blabel\b|\bscreen\b/i.test(said(b.shot_note)) && "cam.place on the label or decal, subjects label", /\b(opens?|switch(es)?|lights? up|slides?|flips?|lifts?|spins?)\b/i.test(b.shot_note + " " + b.story) && "anim keys on the product", /\b(sound|scratch|music|ticks?|pops?|buzz(es)?)\b/i.test(b.shot_note) && "an sfx cue in the brief's Sound"].filter(Boolean);
  const beats = IP.beats.map((b) => ({ a: F(b.start_s), b: F(b.end_s), story: b.story, brand: b.brand, focus: b.brand_focus, spoken: b.spoken, note: b.shot_note, maps: map(b) }));
  const out = { brand: IP.brand, anchor: { ...IP.anchor, f: F(IP.anchor.first_seen_s) }, turn: { ...IP.turn, f: F(IP.turn.at_s) }, first_named: { ...IP.first_named, f: F(IP.first_named.at_s) },
    payoff: { ...IP.payoff, f: F(IP.payoff.at_s) }, echo: { ...IP.echo, f: F(IP.echo.at_s) }, end_card: IP.end_card, claims: IP.claims ?? [], beats };
  fs.writeFileSync(A("brand-beats.json"), JSON.stringify(out, null, 1));
  console.log(`brand-beats.json: ${beats.length} beats; anchor ${out.anchor.f}, turn ${out.turn.f}, named ${out.first_named.f}, payoff ${out.payoff.f}, echo ${out.echo.f}`);
  for (const b of beats.filter((x) => x.note)) console.log(`  ${b.a}-${b.b}: ${b.note}\n     -> ${b.maps.join("; ") || "camera and set as written"}`);
  if (fs.existsSync(planP)) {
    const plan = readJSON(planP), last = plan.shots[plan.shots.length - 1];
    if (out.echo.f >= last.a) { last.cam = { ...(last.cam ?? {}), match: "first" }; console.log(`echo: the last shot ${last.id} reuses the first shot's camera (match: first)`); }
    plan.text = (plan.text ?? []).filter((t) => t.kind !== "endcard");
    // the end card starts after the last caption has cleared and holds at least 2.5 s, with at most 2 claim lines
    const Wd = fs.existsSync(A("words.json")) ? readJSON(A("words.json")) : [], clear = Wd.length ? Math.ceil((Wd[Wd.length - 1].e + 0.65) * fps) : 0;
    if (IP.end_card?.at_s !== null && IP.end_card?.at_s !== undefined) { const a = Math.max(F(IP.end_card.at_s), clear); if (plan.frames - a < 2.5 * fps) console.log(`FAIL the end card would hold ${((plan.frames - a) / fps).toFixed(2)} s\n     fix: pad the mix to the card's length (engine/mix.mjs) or end the voice earlier, so the card holds 2.5 s`); plan.text.push({ kind: "endcard", a, b: plan.frames, name: IP.brand, claims: out.claims.slice(0, 2), inworld: IP.end_card.in_world !== false }); console.log(`end card from frame ${F(IP.end_card.at_s)}: ${IP.brand}${out.claims.length ? ", claims: " + out.claims.join(" / ") : ""}`); }
    fs.writeFileSync(planP, JSON.stringify(plan, null, 1));
  }
  stage(dir, "brand.take", { beats: beats.length });
}
