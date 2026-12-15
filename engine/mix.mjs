// The audio mix to spec (DRYRUN-1 row 6): voice on top after a short head, music about 18 dB under the voice and
// ducked under speech, sound effects on their cues, a tail for the music to close, then a two-pass loudnorm to
// -14 LUFS with true peak at most -1.5 dBTP (the second pass aims at -2.0, since linear loudnorm overshoots a little).
//   node engine/mix.mjs <videoDir> [--music audio/music.mp3] [--under 18]
// Reads audio/vo.mp3 + audio/words.json (the voice step), the music (audio/music.mp3 or .wav) and the sfx cues in
// the brief's ## Sound section:  - sfx <name>: <text or synth:kind>; <seconds> s; at: <word or 12.5s>[, ...]; gain: -8
// Writes audio/mix.wav and words.json (the voice timings moved by the head) at the video root, where vo_check and
// the plan read them, and a "mix" stage in run.json. Head and tail come from the length contract (checks/lib.mjs).
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { stage, addAsset } from "./runstate.mjs";
import { LENGTH, sections, table } from "../checks/lib.mjs";
import { applyShow } from "./text/groups.mjs";

const args = process.argv.slice(2), dir = path.resolve(args[0] ?? ""), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const A = (p) => path.join(dir, p), has = (p) => fs.existsSync(A(p));
if (!has("audio/vo.mp3") || !has("audio/words.json")) { console.log(`FAIL no voice in ${dir}/audio\n     fix: node providers/run.mjs ${args[0] ?? "<videoDir>"} voice`); process.exit(1); }
const ff = (a) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...a], { encoding: "utf8", maxBuffer: 1 << 26 }); if (r.status !== 0) { console.log(`FAIL ffmpeg: ${r.stderr.split("\n").slice(-4).join(" | ")}`); process.exit(1); } return r.stderr; };
const dur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;
const loud = (f, filter = "") => { const e = ff(["-i", f, "-af", `${filter ? filter + "," : ""}loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"]); return JSON.parse(e.slice(e.lastIndexOf("{"), e.lastIndexOf("}") + 1)); };

const raw = JSON.parse(fs.readFileSync(A("audio/words.json"), "utf8")), W = Array.isArray(raw) ? raw : raw.words;
// a short read is padded to the card's length with a planned hold and music, never re-voiced (DRYRUN-4 row 4); a
// branded video (bi/brief.json) keeps the end card's caption clearance and 2.5 s hold after the last word
const cardLen = Number(Object.fromEntries(table((has("brief.md") ? sections(fs.readFileSync(A("brief.md"), "utf8")) : {})._top ?? []).map((r) => [r.field, r.value])).length) || 0;
const head = LENGTH.head, voEnd = Math.min(dur(A("audio/vo.mp3")), W[W.length - 1].e + 0.25), after = has("bi/brief.json") ? LENGTH.endcard : LENGTH.tail;
// the end card's 3.1 s count from the last WORD's end (the voice file can end before it: DRYRUN-4 fix run), plus a frame
const spoken = has("bi/brief.json") ? head + W[W.length - 1].e + after + 0.1 : head + voEnd + after;
const total = Math.max(spoken, cardLen), pad = total - spoken;
const music = opt("--music") ?? ["audio/music.mp3", "audio/music.wav"].find(has), under = Number(opt("--under", "18"));

// sfx cues from the brief
const cues = [];
const S = has("brief.md") ? sections(fs.readFileSync(A("brief.md"), "utf8")) : {};
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
for (const l of S.sound ?? []) {
  const m = /^-\s*sfx\s+([\w-]+)\s*:(.*)$/i.exec(l.trim());
  if (!m) continue;
  const name = m[1], parts = Object.fromEntries(m[2].split(";").map((p) => p.split(":").map((x) => x.trim())).filter((p) => p.length > 1).map(([k, ...v]) => [k.toLowerCase(), v.join(":")]));
  const file = ["mp3", "wav"].map((e) => `audio/sfx/${name}.${e}`).find(has);
  if (!file) { console.log(`FAIL sfx ${name}: no audio/sfx/${name}.mp3 or .wav\n     fix: node providers/run.mjs ${args[0]} sfx`); process.exit(1); }
  for (const at of (parts.at ?? "0s").split(",").map((x) => x.trim())) {
    let t = /^[\d.]+s$/.test(at) ? Number(at.slice(0, -1)) : null;
    if (t === null) { const w = W.find((x) => norm(x.w) === norm(at)); if (!w) { console.log(`FAIL sfx ${name}: cue word "${at}" is not in the voice\n     fix: use a spoken word or seconds like 12.5s`); process.exit(1); } t = w.s + head; }
    cues.push({ file, t, gain: Number(parts.gain ?? -8) });
  }
}

// music level: the voice's loudness minus `under` dB, measured
const voL = Number(loud(A("audio/vo.mp3")).input_i), inputs = ["-i", A("audio/vo.mp3")], fc = [];
fc.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(head * 1000)}:all=1,apad,atrim=0:${total.toFixed(3)},asplit=2[vo][sc]`);
let mixIn = "[vo]", n = 1;
if (music) {
  const mL = Number(loud(A(music)).input_i), g = voL - under - mL;
  inputs.push("-i", A(music));
  fc.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${g.toFixed(2)}dB,apad,atrim=0:${total.toFixed(3)},afade=t=out:st=${(total - 1.6).toFixed(2)}:d=1.6[mu]`);
  fc.push(`[mu][sc]sidechaincompress=threshold=0.04:ratio=5:attack=25:release=450:makeup=1[duck]`);
  mixIn += "[duck]"; n++;
} else fc.push("[sc]anullsink");
cues.forEach((c, i) => {
  inputs.push("-i", A(c.file));
  fc.push(`[${inputs.length / 2 - 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${c.gain}dB,adelay=${Math.round(c.t * 1000)}:all=1,apad,atrim=0:${total.toFixed(3)}[s${i}]`);
  mixIn += `[s${i}]`; n++;
});
fc.push(`${mixIn}amix=inputs=${n}:normalize=0:duration=first[pre]`);
const pre = A("work/premix.wav");
fs.mkdirSync(A("work"), { recursive: true });
ff(["-y", ...inputs, "-filter_complex", fc.join(";"), "-map", "[pre]", "-c:a", "pcm_s16le", pre]);
// two-pass loudnorm to the spec
const m1 = loud(pre);
ff(["-y", "-i", pre, "-af", `loudnorm=I=-14:TP=-2.0:LRA=11:measured_I=${m1.input_i}:measured_TP=${m1.input_tp}:measured_LRA=${m1.input_lra}:measured_thresh=${m1.input_thresh}:offset=${m1.target_offset}:linear=true,aresample=48000`, "-c:a", "pcm_s16le", A("audio/mix.wav")]);
fs.rmSync(pre, { force: true });
const m2 = loud(A("audio/mix.wav"));
// the brief's `show` column becomes the caption form (28,800 on screen for the spoken number: DRYRUN-3 row 19)
const shown = applyShow(W, table(S.script ?? []));
fs.writeFileSync(A("words.json"), JSON.stringify(shown.map((w) => ({ ...w, s: +(w.s + head).toFixed(3), e: +(w.e + head).toFixed(3) })), null, 1));
addAsset(dir, { file: "audio/mix.wav", source: "engine/mix.mjs: the video's own voice, music and sfx", url: "", licence: "own work" });
addAsset(dir, { file: "words.json", source: "voice timings (providers/run.mjs voice)", url: "", licence: "own work" });
stage(dir, "mix", { mix: "audio/mix.wav", seconds: +total.toFixed(2), lufs: Number(m2.input_i), tp: Number(m2.input_tp), cues: cues.length });
console.log(`mix -> audio/mix.wav ${total.toFixed(2)} s (head ${head} s, voice ${voEnd.toFixed(2)} s, ${after === LENGTH.tail ? "tail" : "end card"} ${after} s${pad > 0.05 ? `, padded ${pad.toFixed(2)} s with music to the card's ${cardLen} s` : ""}), ${m2.input_i} LUFS, ${m2.input_tp} dBTP, music ${music ?? "none"} ${under} dB under, ${cues.length} sfx cues; words.json moved by the head`);
