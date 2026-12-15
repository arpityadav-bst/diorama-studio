// Tighten the voice (LESSONS 74, config/pace.json gap): every pause longer than gap[1] between two words is cut to
// just under it, from its middle, so lines follow each other with no dead air. The words shift with the cuts.
// Rewrites audio/vo.mp3 and audio/words.json in place; the untouched take stays in the provider cache.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { PACE } from "../checks/lib.mjs";

export const tightenVoice = (audio) => {
  const wp = path.join(audio, "words.json"), raw = JSON.parse(fs.readFileSync(wp, "utf8")), W = Array.isArray(raw) ? raw : raw.words;
  const keep = PACE.gap[1] - 0.02, cuts = [];
  for (let i = 1; i < W.length; i++) { const g = W[i].s - W[i - 1].e; if (g > PACE.gap[1]) cuts.push([W[i - 1].e + keep / 2, W[i].s - keep / 2]); }
  if (!cuts.length) return 0;
  const sel = cuts.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join("+");
  const src = path.join(audio, "vo.mp3"), tmp = path.join(audio, "vo.tight.mp3");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-af", `aselect='not(${sel})',asetpts=N/SR/TB`, "-c:a", "libmp3lame", "-q:a", "2", tmp], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`tighten: ffmpeg failed: ${r.stderr}`);
  fs.renameSync(tmp, src);
  const shift = (t) => t - cuts.filter(([a, b]) => b <= t).reduce((q, [a, b]) => q + (b - a), 0);
  for (const w of W) { w.s = +shift(w.s).toFixed(3); w.e = +shift(w.e).toFixed(3); }
  fs.writeFileSync(wp, JSON.stringify(raw, null, 1));
  return cuts.reduce((q, [a, b]) => q + (b - a), 0);
};
