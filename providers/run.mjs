// The provider steps as one command each (DRYRUN-1 row 5): no script to write in the video folder.
//   node providers/run.mjs <videoDir> voice            the brief's Script `say` column, in the card's voice and language
//   node providers/run.mjs <videoDir> music            the brief's Sound "music:" line: "score" (free, default) or "fal: <prompt>"
//   node providers/run.mjs <videoDir> sfx              every "- sfx <name>: <text or synth:<kind>>; <n> s; at: ..." line
//   node providers/run.mjs <videoDir> audio            voice, music and sfx in one go (then run engine/mix.mjs)
//   node providers/run.mjs <videoDir> hero <name> "<prompt>" [--cheap] [--photo <file>]   one fal image-to-3D prop:
//        props/<name>.glb; --photo skips the image step and builds from a product photo (a brand's own product)
//   node providers/run.mjs <videoDir> listen       transcribe audio/vo.mp3 (fal whisper) to work/transcript.json for vo_check
// Outputs: audio/vo.mp3, audio/words.json, audio/music.(wav|mp3), audio/sfx/<name>.(wav|mp3). Paid calls are cached by
// their inputs (a rerun costs nothing) and logged to cost.csv under the cap (providers/contract.mjs). The voice step
// measures the voice's words per second into ~/.diorama-studio/config.json (the length contract, checks/lib.mjs).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createProvider } from "./fal.mjs";
import { sections, table, LENGTH, voiceRate, PACE } from "../checks/lib.mjs";
import { stage } from "../engine/runstate.mjs";
import { tightenVoice } from "./tighten.mjs";
import { score, sfx as synth, SFX_KINDS } from "../engine/audio/score.mjs";

const args = process.argv.slice(2), [dirArg, job] = args, dir = path.resolve(dirArg ?? "");
const JOBS = ["voice", "music", "sfx", "audio", "hero", "listen", "rate"];
if (!dirArg || !JOBS.includes(job)) { console.log(`usage: node providers/run.mjs <videoDir> ${JOBS.join("|")}`); process.exit(2); }
if (!fs.existsSync(path.join(dir, "brief.md"))) { console.log(`FAIL no brief.md in ${dir}\n     fix: copy templates/brief.md there and fill it (step 2)`); process.exit(1); }
const S = sections(fs.readFileSync(path.join(dir, "brief.md"), "utf8"));
const card = Object.fromEntries(table(S._top).map((r) => [r.field, r.value]));
const lang = (card.language ?? "en").toLowerCase(), voiceName = card.voice || "Chris", len = Number(card.length) || 60;
const sound = (S.sound ?? []).map((l) => l.trim()).filter((l) => l.startsWith("-"));
const P = createProvider({ videoDir: dir }), audio = path.join(dir, "audio");
fs.mkdirSync(audio, { recursive: true });
const say = (r) => `${r.usd ? `$${r.usd.toFixed(3)}` : "$0"}${r.cached ? " (cached)" : ""}`;
const fail = (msg, fix) => { console.log(`FAIL ${msg}\n     fix: ${fix}`); process.exit(1); };

// the voice's real words per second, measured ONCE per voice id and cached in ~/.diorama-studio/config.json voices
// (DRYRUN-4 row 4): `rate` reads a fixed natural paragraph; the first script take also measures it when none is cached
const SAMPLE = "On a quiet street the bakery opens before sunrise. The baker sets out trays of bread, wipes the counter and turns the sign around. A cyclist stops for coffee, a dog waits by the door, and the first bus of the day rolls past the window. By eight the shelves are half empty, and nobody is in a hurry.";
const VR = voiceRate(voiceName, lang); // the speed the script is read at (config/pace.json)
const saveRate = (W, force, speed = 1) => {
  const span = W[W.length - 1].e - W[0].s, wps = W.length / span, key = `${voiceName}|${lang}${speed !== 1 ? `@${speed}` : ""}`;
  const cfgP = path.join(os.homedir(), ".diorama-studio", "config.json"), cfg = fs.existsSync(cfgP) ? JSON.parse(fs.readFileSync(cfgP, "utf8")) : {};
  // every later take refines the cached rate (all words over all seconds): one voice read 2.89, 2.68 and 2.60 words/s
  // on three takes (DRYRUN-4 fix run), so a single sample can be 10% off
  const o = force ? null : cfg.voices?.[key], words = W.length + (o?.words ?? 0), secs = span + (o?.seconds ?? 0);
  cfg.voices = { ...(cfg.voices ?? {}), [key]: { wps: +(words / secs).toFixed(3), words, seconds: +secs.toFixed(2), takes: (o?.takes ?? 1) + (o ? 1 : 0) } };
  fs.mkdirSync(path.dirname(cfgP), { recursive: true }); fs.writeFileSync(cfgP, JSON.stringify(cfg, null, 2));
  return { span, wps };
};
const rate = async () => {
  const out = path.join(dir, "work", "rate"); fs.mkdirSync(out, { recursive: true });
  const r = await P.voice({ text: SAMPLE, voice: voiceName, language: lang, outDir: out });
  const { wps, span } = saveRate(JSON.parse(fs.readFileSync(r.files.words, "utf8")), true);
  console.log(`rate ${say(r)}: ${voiceName} reads ${wps.toFixed(2)} words/s (${span.toFixed(1)} s sample), cached for this PC; rerun brief_check for the budget`);
};
const voice = async () => {
  const text = table(S.script).map((r) => r.say).join(" ").replace(/\s+/g, " ").trim();
  if (!text) fail("the brief has no Script lines", "fill the ## Script table");
  const r = await P.voice({ text, voice: voiceName, language: lang, outDir: audio, ...(VR.speed !== 1 ? { speed: VR.speed } : {}) });
  if (!r.cached) saveRate(JSON.parse(fs.readFileSync(r.files.words, "utf8")), false, VR.speed); // a new take's own rate fits the speed
  const cut = tightenVoice(audio); // no pause over config/pace.json gap[1]
  const W = JSON.parse(fs.readFileSync(r.files.words, "utf8")), span = W[W.length - 1].e - W[0].s, wps = W.length / span;
  const total = LENGTH.head + span + 0.25 + (fs.existsSync(path.join(audio, "..", "bi", "brief.json")) ? LENGTH.endcard : LENGTH.tail); // a brand video keeps the end card hold
  stage(dir, "voice", { vo: "audio/vo.mp3", words: W.length, seconds: +span.toFixed(2), wps: +wps.toFixed(3) });
  console.log(`voice ${say(r)}: ${W.length} words in ${span.toFixed(1)} s after ${cut.toFixed(2)} s of pauses cut (${wps.toFixed(2)} words/s, saved for ${voiceName}); ${total < len ? `the mix pads it to ${len} s (a planned hold and music)` : `the mix runs ${total.toFixed(1)} s for a ${len} s brief`}`);
};
const music = async () => {
  const line = sound.find((l) => /^-\s*music\s*:/i.test(l)) ?? "- music: score", v = line.replace(/^-\s*music\s*:\s*/i, "");
  if (/^fal\s*:/i.test(v)) {
    const r = await P.music({ prompt: v.replace(/^fal\s*:\s*/i, ""), seconds: len + 5, outDir: audio });
    console.log(`music (fal) ${say(r)}`);
  } else {
    const mood = /tense/i.test(v) ? "tense" : /warm/i.test(v) ? "warm" : "curious";
    for (const f of ["music.mp3"]) fs.rmSync(path.join(audio, f), { force: true }); // one music file: the mix takes the first it finds
    score(path.join(audio, "music.wav"), len + 4, { mood, bpm: PACE.bpm }); // the pace's tempo: shot starts snap to its beats
    console.log(`music: free score (${mood}, ${PACE.bpm} bpm), $0`);
  }
  stage(dir, "music", { bpm: PACE.bpm });
};
const effects = async () => {
  let n = 0;
  for (const l of sound) {
    const m = /^-\s*sfx\s+([\w-]+)\s*:\s*([^;]+);\s*([\d.]+)\s*s/i.exec(l);
    if (!m) continue;
    const [, name, text, secs] = m;
    if (/^synth:/i.test(text.trim())) {
      const kind = text.trim().slice(6).trim();
      if (!SFX_KINDS.includes(kind)) fail(`sfx ${name}: no free synth "${kind}"`, `use one of ${SFX_KINDS.join(", ")} or a text prompt (fal)`);
      fs.mkdirSync(path.join(audio, "sfx"), { recursive: true }); synth(path.join(audio, "sfx", `${name}.wav`), kind, Number(secs));
      console.log(`sfx ${name}: free synth ${kind}, $0`);
    } else { const r = await P.sfx({ text: text.trim(), seconds: Number(secs), name, outDir: audio }); console.log(`sfx ${name} ${say(r)}`); }
    n++;
  }
  stage(dir, "sfx", { count: n });
};
const hero = async () => {
  const [name, prompt] = args.slice(2).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--photo");
  if (!name || !prompt) fail("hero needs a name and a prompt", `node providers/run.mjs ${dirArg} hero <name> "<one object, plain light background, full view>" [--cheap]`);
  const photo = args.includes("--photo") ? path.resolve(args[args.indexOf("--photo") + 1]) : null;
  const img = photo ? { files: { image: photo }, usd: 0, cached: false } : await P.image({ prompt: `${prompt}, a single object, whole and centred, plain light grey background, soft even light, no text`, aspect: "1:1", cheap: true, outDir: path.join(dir, "work", "hero", name) });
  const r = await P.imageTo3d({ imagePath: img.files.image, cheap: args.includes("--cheap"), outDir: path.join(dir, "work", "hero", name) });
  const out = path.join(dir, "props", `${name}.glb`);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.copyFileSync(r.files.model, out);
  const af = path.join(dir, "assets.json"), list = fs.existsSync(af) ? JSON.parse(fs.readFileSync(af, "utf8")) : [];
  if (!list.some((a) => a.file === `props/${name}.glb`)) { list.push({ file: `props/${name}.glb`, source: photo ? `fal image-to-3D from the product photo ${path.basename(photo)}` : `fal image-to-3D from "${prompt}"`, url: "https://fal.ai", licence: "generated by the user's own fal account" }); fs.writeFileSync(af, JSON.stringify(list, null, 1)); }
  console.log(`hero ${name}: image ${say(img)}, 3D ${say(r)} -> props/${name}.glb (place it in set.models with a surface to re-skin it in diorama materials)`);
};

try {
  if (job === "rate") await rate();
  if (job === "voice" || job === "audio") await voice();
  if (job === "music" || job === "audio") await music();
  if (job === "sfx" || job === "audio") await effects();
  if (job === "hero") await hero();
  if (job === "listen" || job === "audio") { const r = await P.transcribe({ audioPath: path.join(audio, "vo.mp3"), language: lang, outDir: path.join(dir, "work") }); console.log(`listen ${say(r)}: work/transcript.json (vo_check diffs it against the script)`); }
  if (job === "audio") console.log(`next: node engine/mix.mjs ${dirArg}`);
} catch (e) { fail(e.message, /FAL_KEY/.test(e.message) ? "run node doctor.mjs and follow its fix line" : "read the message; finished steps are cached, so rerun the same command"); }
