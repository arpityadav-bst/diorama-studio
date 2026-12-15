// Pace (LESSONS 74, config/pace.json): a slow plan fails before any render. Words per second of the voice, dead air
// between words, the average shot length, the longest stretch with no new information (no new word, shot or text),
// a cut on every line start, and a hook that moves from the first frame. Shot starts on the score's beats are
// reported (engine/retime.mjs snaps them where it can).
import { PACE } from "./lib.mjs";

export const paceRules = ({ plan, words, info, endcard, fps, R }) => {
  const sec = (f) => (f / fps).toFixed(1), held = info.filter((x) => x.len > 0);
  // the voice: delivered rate and dead air
  if (words.length > 5) {
    const span = words[words.length - 1].e - words[0].s, wps = words.length / span;
    if (wps < PACE.wps[0]) R.fail("pace.wps", `the voice reads ${wps.toFixed(2)} words a second (at least ${PACE.wps[0]})`, "re-voice: providers/run.mjs voice reads a slow voice faster (config/pace.json), then node engine/retime.mjs <videoDir>");
    else if (wps > PACE.wps[1] + 0.3) R.warn("pace.wps.fast", `the voice reads ${wps.toFixed(2)} words a second: check it is still clear`);
    const gaps = words.slice(1).map((w, i) => [w.s - words[i].e, words[i].w]).filter((g) => g[0] > PACE.deadAir);
    if (gaps.length) R.fail("pace.deadair", `${gaps.length} pause${gaps.length > 1 ? "s" : ""} over ${PACE.deadAir} s in the voice (longest ${Math.max(...gaps.map((g) => g[0])).toFixed(2)} s after "${gaps.sort((a, b) => b[0] - a[0])[0][1]}")`, `lines follow each other ${PACE.gap[0]} to ${PACE.gap[1]} s apart: re-voice, or cut the gap in the take`);
  }
  if (plan.shots[0]?.a !== 0 || plan.shots.some((s, i) => i && s.a !== plan.shots[i - 1].b)) R.fail("shots.tile", "the shots do not run back to back from frame 0", "start the first shot at 0 and each shot where the one before ends");
  // the edit: average shot length
  const avg = held.reduce((a, x) => a + x.len, 0) / Math.max(1, held.length);
  if (avg > PACE.shot[1]) R.fail("pace.avg", `the average shot holds ${avg.toFixed(2)} s (at most ${PACE.shot[1]} s; aim for ${PACE.shot[0]} to ${PACE.shot[1]})`, "cut long beats into two framings; a shot per line or half line");
  // the longest stretch with no new information: a word, a shot or a text starting
  const card = endcard ? endcard.a : plan.frames;
  const ev = [0, ...words.map((w) => Math.round(w.s * fps)), ...plan.shots.map((s) => s.a), ...(plan.text ?? []).map((t) => t.a), card].filter((f) => f <= card).sort((a, b) => a - b);
  let gap = [0, 0];
  for (let i = 1; i < ev.length; i++) if (ev[i] - ev[i - 1] > gap[1] - gap[0]) gap = [ev[i - 1], ev[i]];
  if ((gap[1] - gap[0]) / fps > PACE.quiet) R.fail("pace.quiet", `nothing new for ${((gap[1] - gap[0]) / fps).toFixed(1)} s (${sec(gap[0])} to ${sec(gap[1])} s; at most ${PACE.quiet} s)`, "cut to a new framing, start the next line sooner, or end the video there");
  // a cut on line starts: the first word of every sentence has a shot start within 0.4 s
  const tol = Math.round(0.4 * fps), starts = words.filter((w, i) => i === 0 || /[.!?]$/.test(words[i - 1].w)).map((w) => Math.round(w.s * fps));
  const off = starts.filter((f) => !plan.shots.some((s) => Math.abs(s.a - f) <= tol));
  if (off.length > Math.floor(starts.length / 3)) R.fail("pace.lines", `${off.length} of ${starts.length} line starts have no cut within 0.4 s (at ${off.map(sec).join(", ")} s)`, "start a shot on each line (engine/retime.mjs maps shots to a new take's lines)");
  // the hook moves from the first frame
  if (info[0] && !info[0].moves) R.fail("pace.hook", `the first shot does not move in its first ${PACE.hookMove} s`, "open on a push, a drift or a subject in motion");
  // beats: shot starts on the score's beats (reported)
  const beat = (60 / PACE.bpm) * fps, on = plan.shots.slice(1).filter((s) => { const r = s.a % beat; return Math.min(r, beat - r) <= 2; }).length;
  R.note(`pace: average shot ${avg.toFixed(2)} s, longest quiet ${((gap[1] - gap[0]) / fps).toFixed(1)} s, ${words.length > 5 ? (words.length / (words[words.length - 1].e - words[0].s)).toFixed(2) : "-"} words/s, ${on} of ${plan.shots.length - 1} cuts on a ${PACE.bpm} bpm beat`);
  return avg;
};
