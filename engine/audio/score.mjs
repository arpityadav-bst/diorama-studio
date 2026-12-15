// The free score and sound effects (no fal call, no cost): synthesised in plain JS into 48 kHz stereo WAV.
//   node engine/audio/score.mjs score <out.wav> <seconds> [--mood curious|warm|tense] [--seed 3] [--bpm 96]
//   node engine/audio/score.mjs sfx <out.wav> <water|gate|whoosh|chime|thud|wind|tick> [seconds]
// The score: a soft pad on a four-chord loop, a plucked marimba-like arpeggio, a light low pulse, a gentle fade in
// and out; the mix script ducks it under the voice. Deterministic for a seed. Paid music (fal) stays an option
// in the brief's Sound section, for when the user wants it.
import fs from "fs";
import path from "path";

const SR = 48000;
export const writeWav = (file, L, R) => {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  let peak = 1e-9; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.89 / peak;
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * g * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * g * 32767), 46 + i * 4); }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, b);
};
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const MOODS = {
  curious: { root: 62, chords: [[0, 4, 7, 11], [-3, 0, 4, 7], [5, 9, 12, 16], [7, 11, 14, 17]] },
  warm: { root: 60, chords: [[0, 4, 7, 14], [5, 9, 12, 16], [-3, 0, 4, 9], [7, 11, 14, 19]] },
  tense: { root: 57, chords: [[0, 3, 7, 10], [-2, 2, 5, 9], [-4, 0, 3, 7], [-5, -1, 2, 7]] },
};

export const score = (file, seconds, { mood = "curious", seed = 3, bpm = 96 } = {}) => {
  const n = Math.round(seconds * SR), L = new Float32Array(n), R = new Float32Array(n), M = MOODS[mood] ?? MOODS.curious, rnd = rng(seed);
  const beat = 60 / bpm, bar = beat * 4;
  const add = (t0, dur, f, amp, kind, pan = 0) => {
    const a = Math.floor(t0 * SR), m = Math.min(n - a, Math.floor(dur * SR));
    for (let i = 0; i < m; i++) {
      const t = i / SR, env = kind === "pad" ? Math.min(1, t / 0.8) * Math.min(1, (dur - t) / 0.9) : Math.exp(-t * (kind === "pluck" ? 5.5 : 9)) * Math.min(1, t / 0.004);
      let v = kind === "pad" ? Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 1.003 * t) * 0.4 + Math.sin(4 * Math.PI * f * t) * 0.12
        : kind === "pluck" ? Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-t * 18) + 0.2 * Math.sin(2 * Math.PI * f * 10 * t) * Math.exp(-t * 40)
          : Math.sin(2 * Math.PI * f * t * (1 + 0.6 * Math.exp(-t * 30)));
      v *= env * amp;
      L[a + i] += v * (1 - pan) * 0.5 + v * 0.5; R[a + i] += v * (1 + pan) * 0.5 + v * 0.5;
    }
  };
  for (let b = 0, t = 0; t < seconds; b++, t += bar) {
    const ch = M.chords[b % 4];
    for (const s of ch) add(t, bar + 0.6, hz(M.root - 12 + s), 0.05, "pad", (rnd() - 0.5) * 0.6);
    add(t, bar, hz(M.root - 24 + ch[0]), 0.16, "pulse"); add(t + beat * 2, bar, hz(M.root - 24 + ch[0]), 0.1, "pulse");
    for (let k = 0; k < 8; k++) {
      if (b === 0 && k < 4) continue;
      const note = ch[[0, 1, 2, 3, 2, 1, 2, 3][k] ?? 0] + (k > 3 && rnd() < 0.3 ? 12 : 0);
      add(t + (k * beat) / 2 + (rnd() - 0.5) * 0.012, 1.6, hz(M.root + note), 0.12 * (k % 2 ? 0.75 : 1), "pluck", k % 2 ? 0.35 : -0.35);
    }
  }
  // a soft room: two short feedback echoes, then the fades
  for (const [d, g] of [[0.113, 0.22], [0.197, 0.16]]) { const o = Math.floor(d * SR); for (let i = o; i < n; i++) { L[i] += R[i - o] * g; R[i] += L[i - o] * g; } }
  const fi = SR * 1.2, fo = SR * 2.5;
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / fi, (n - i) / fo); L[i] *= k; R[i] *= k; }
  writeWav(file, L, R);
};

export const sfx = (file, kind, seconds = 2, seed = 9) => {
  const n = Math.round(seconds * SR), L = new Float32Array(n), R = new Float32Array(n), rnd = rng(seed);
  let lp = 0, lp2 = 0, bp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = t / seconds, w = rnd() * 2 - 1;
    let v = 0;
    if (kind === "water") { lp += (w - lp) * 0.08; lp2 += (lp - lp2) * 0.3; v = (lp - lp2 * 0.6) * (0.6 + 0.4 * Math.sin(t * 7 + Math.sin(t * 3))) * Math.min(1, t / 0.6) * Math.min(1, (seconds - t) / 0.8) * 3; }
    else if (kind === "wind") { lp += (w - lp) * 0.02; v = lp * (0.5 + 0.5 * Math.sin(t * 0.9)) * Math.min(1, t, seconds - t) * 6; }
    else if (kind === "whoosh") { const c = 0.02 + 0.25 * Math.sin(Math.PI * u); bp += (w - bp) * c; v = bp * Math.sin(Math.PI * u) ** 2 * 1.4; }
    else if (kind === "gate" || kind === "thud") { lp += (w - lp) * 0.05; v = (Math.sin(2 * Math.PI * 52 * t) * 0.9 + lp * 0.8) * Math.exp(-t * (kind === "gate" ? 3.5 : 9)) + (kind === "gate" ? Math.sin(2 * Math.PI * 180 * t) * 0.25 * Math.exp(-t * 6) : 0); }
    else if (kind === "tick") { const q = t % 0.2, e = Math.exp(-q * 900); v = (Math.sin(2 * Math.PI * 3400 * q) * 0.6 + Math.sin(2 * Math.PI * 5200 * q) * 0.3) * e * (Math.floor(t / 0.2) % 2 ? 0.75 : 1); } // a watch tick, 5 a second (DRYRUN-3 row 3)
    else if (kind === "chime") v = [0, 7, 12].reduce((a, s, k) => a + Math.sin(2 * Math.PI * hz(84 + s) * (t - k * 0.09)) * (t > k * 0.09 ? Math.exp(-(t - k * 0.09) * 3) : 0), 0) * 0.3;
    L[i] = v; R[i] = v * 0.92 + (kind === "water" || kind === "wind" ? lp2 * 0.1 : 0);
  }
  writeWav(file, L, R);
};
export const SFX_KINDS = ["water", "gate", "whoosh", "chime", "thud", "wind", "tick"];

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  const [cmd, out, a, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  if (cmd === "score" && out) score(out, Number(a ?? 60), { mood: opt("--mood", "curious"), seed: Number(opt("--seed", 3)), bpm: Number(opt("--bpm", 96)) });
  else if (cmd === "sfx" && out && SFX_KINDS.includes(a)) sfx(out, a, Number(rest[0] ?? 2));
  else { console.log("usage: node engine/audio/score.mjs score <out.wav> <seconds> [--mood curious|warm|tense] | sfx <out.wav> <" + SFX_KINDS.join("|") + "> [seconds]"); process.exit(2); }
  console.log(`${cmd} -> ${out}`);
}
