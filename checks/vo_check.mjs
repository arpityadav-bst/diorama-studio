// vo_check: the voice-over before anything is built on it (AUD-02, AUD-03, AUD-04).
//   node checks/vo_check.mjs <videoDir> [--audio audio/vo.mp3] [--transcript work/transcript.json]
// words.json is valid (an array of {w, s, e} in seconds, rising, inside the audio), the audio length is within 10% of
// the brief's length, and the words heard match the script: the transcript (a speech-to-text pass, e.g. fal whisper,
// as [{w}] or {text}) or, without one, words.json itself is diffed against the brief's `say` column.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { reporter, sections, table, readJSON, LENGTH } from "./lib.mjs";

const args = process.argv.slice(2), dir = path.resolve(args[0] ?? "");
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!args[0] || !fs.existsSync(dir)) { console.log("usage: node checks/vo_check.mjs <videoDir>"); process.exit(2); }
if (!fs.existsSync(path.join(dir, "plan.json")) && !fs.existsSync(path.join(dir, "words.json"))) {
  console.log(`FAIL words.json: no words.json in ${dir}\n     fix: run the mix (node engine/mix.mjs <videoDir>); it writes words.json at the video root from audio/words.json`);
  console.log("vo_check: FAIL (1)"); process.exit(1);
}
const R = reporter("vo_check", dir);
const plan = fs.existsSync(path.join(dir, "plan.json")) ? readJSON(path.join(dir, "plan.json")) : {};
const wfile = path.join(dir, plan.words ?? "words.json"), afile = path.join(dir, opt("--audio", plan.audio ?? "audio/mix.wav"));

// ---- words.json ----
let W = [];
try { const j = readJSON(wfile); W = Array.isArray(j) ? j : j.words; } catch (e) { R.fail("words.json", `cannot read ${path.basename(wfile)}: ${e.message}`, "rerun the voice step; the adapter writes [{w, s, e}]"); R.end(); }
const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", afile], { encoding: "utf8" }).stdout) || 0;
if (!dur) R.fail("audio", `no audio at ${path.relative(dir, afile)}`, "rerun the voice step, or pass --audio <file>");
let bad = 0;
W.forEach((w, i) => {
  const ok = typeof w.w === "string" && w.w.trim() && Number.isFinite(w.s) && Number.isFinite(w.e) && w.e >= w.s;
  if (!ok) { if (bad++ < 5) R.fail(`word${i}`, `word ${i} is malformed: ${JSON.stringify(w)}`, "the adapter must normalise timestamps to {w, s, e} (providers/words.mjs)"); return; }
  if (i && w.s < W[i - 1].s - 1e-3) R.fail(`order${i}`, `word ${i} "${w.w}" starts at ${w.s} before word ${i - 1} (${W[i - 1].s})`, "times must rise: re-run alignment (fal forced-alignment)");
  if (dur && w.e > dur + 0.05) R.fail(`end${i}`, `word ${i} "${w.w}" ends at ${w.e.toFixed(2)} s, after the audio (${dur.toFixed(2)} s)`, "the words belong to another take: rerun the voice step");
});
const gaps = W.slice(1).map((w, i) => w.s - W[i].e).filter((g) => g > 2.5);
if (gaps.length) R.warn("gaps", `${gaps.length} silences over 2.5 s inside the VO`);

// ---- length (AUD-04) ----
const S = fs.existsSync(path.join(dir, "brief.md")) ? sections(fs.readFileSync(path.join(dir, "brief.md"), "utf8")) : null;
const card = S ? Object.fromEntries(table(S._top).map((r) => [r.field, r.value])) : {}, target = Number(card.length);
if (target && dur && Math.abs(dur - target) / target > LENGTH.tol) // the same contract and tolerance as brief_check
  R.fail("length", `audio is ${dur.toFixed(1)} s for a ${target} s brief (${(((dur - target) / target) * 100).toFixed(0)}%, at most ${LENGTH.tol * 100}%)`, dur > target ? "trim words in the script (brief_check prints the budget) and rerun voice and mix (never speed the voice past 1.1x)" : "add words or lengthen the tail");

// ---- what was said vs the script (AUD-03) ----
if (S) {
  // contractions and their expansions are the same words ("you are" said as "you're": DRYRUN-4 row 5)
  const expand = (s) => s.toLowerCase().replace(/[\u2019]/g, "'").replace(/\bcan't\b|\bcannot\b/g, "can not").replace(/\bwon't\b/g, "will not").replace(/n't\b/g, " not")
    .replace(/'re\b/g, " are").replace(/\bi'm\b/g, "i am").replace(/'ve\b/g, " have").replace(/'ll\b/g, " will").replace(/'d\b/g, " would").replace(/\b(it|that|there|here|what|he|she|who)'s\b/g, "$1 is")
    .replace(/\b(in|on) to\b/g, "$1to"); // a transcript joins "in to" / "on to" as one word: the same sound, not a mis-said word
  // a number word equals its digits: the transcriber writes "fourteen" as 14 (DRYRUN-5 row 7)
  const NUM = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ").map((w, i) => [w, i]).concat("twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((w, i) => [w, 20 + 10 * i])));
  const digits = (T) => T.reduce((o, t) => { const v = NUM[t], p = o[o.length - 1]; if (v !== undefined && v < 10 && /^[2-9]0$/.test(p ?? "") && o._tens) { o[o.length - 1] = String(Number(p) + v); o._tens = false; } else { const M = { hundred: 100, thousand: 1000, million: 1e6 }[t]; // "twenty thousand" is 20000, as the transcriber writes it
    if (M && /^\d+$/.test(p ?? "")) { o[o.length - 1] = String(Number(p) * M); o._tens = false; } else { o.push(v !== undefined ? String(v) : t); o._tens = v >= 20; } } return o; }, []);
  // British and American spellings are one word: the transcriber writes "neighbor" for "neighbour" (fernleaf-v2)
  const us = (t) => t.replace(/^(\w{3,})our(s|ed|ing)?$/, "$1or$2").replace(/^(\w{3,})tre(s)?$/, "$1ter$2").replace(/^(\w{3,})is(e|es|ed|ing)$/, "$1iz$2");
  const norm = (s) => digits(expand(s).replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/'/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean)).map(us);
  const script = norm(table(S.script).map((r) => r.say).join(" "));
  const tp = opt("--transcript") ?? (fs.existsSync(path.join(dir, "work", "transcript.json")) ? "work/transcript.json" : null), tj = tp ? readJSON(path.join(dir, tp)) : null;
  if (!tj) R.warn("listen", "no transcript: the script was diffed against the voice's own timestamps only; run node providers/run.mjs <videoDir> listen to diff what is heard");
  else R.note(`diffed against what is heard (${tp})`);
  const heard = norm(tj ? (tj.text ?? (tj.words ?? tj.chunks ?? tj).map((x) => x.w ?? x.text ?? x.word).join(" ")) : W.map((w) => w.w).join(" "));
  // LCS diff on words
  const n = script.length, m = heard.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = script[i] === heard[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const diffs = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && script[i] === heard[j]) { i++; j++; continue; }
    const miss = [], extra = [];
    while (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1]) && !(j < m && script[i] === heard[j])) miss.push(script[i++]);
    while (j < m && (i >= n || L[i][j + 1] > L[i + 1][j]) && !(i < n && script[i] === heard[j])) extra.push(heard[j++]);
    // "flock split" heard as "flocks split": a final s run into the next word's s is how the ear joins them, not a misread
    const liaison = miss.length === 1 && extra.length === 1 && extra[0] === miss[0] + "s" && /^s/.test(script[i] ?? "");
    if ((miss.length || extra.length) && !liaison) diffs.push({ at: i, miss: miss.join(" "), extra: extra.join(" ") });
  }
  const off = diffs.reduce((a, d) => a + Math.max(d.miss.split(" ").filter(Boolean).length, d.extra.split(" ").filter(Boolean).length), 0);
  for (const d of diffs.slice(0, 12)) R.fail(`said@${d.at}`, `script "${d.miss || "-"}" heard "${d.extra || "-"}" (near "${script.slice(Math.max(0, d.at - 3), d.at).join(" ")}")`, "regenerate that line once with the pronunciation in the table (IPA in slashes), or fix the script");
  R.note(`script ${n} words, ${tj ? "transcript" : "words.json"} ${m} words, ${off} differ`);
}
R.end(`${W.length} words, audio ${dur.toFixed(1)} s${target ? ` (brief ${target} s)` : ""}`);
