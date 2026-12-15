// Word timings: normalise a TTS timestamps list (character-level or word-level, shape unconfirmed on fal) into
// [{w,s,e}] in seconds, and validate it against the script and the audio length.

/** The script's spoken words: audio tags like [excited] dropped, tokens with no letter or digit dropped. */
export function scriptWords(text) {
  return String(text).replace(/\[[^\]]*\]/g, " ").split(/\s+/).filter(isWord);
}
const isWord = (t) => /[\p{L}\p{N}]/u.test(t || "");

const num = (...vals) => {
  for (const v of vals) if (v != null && Number.isFinite(Number(v))) return Number(v);
  return NaN;
};
const textOf = (t) => t.text ?? t.word ?? t.character ?? t.char ?? t.token ?? "";
const startOf = (t) => num(t.start, t.start_time, t.start_s, t.s, t.timestamp?.[0]);
const endOf = (t) => num(t.end, t.end_time, t.end_s, t.e, t.timestamp?.[1]);

/** Flattens the ElevenLabs alignment shape {characters, character_start_times_seconds, ...} into char entries. */
function flattenAlignment(list) {
  const outList = [];
  for (const item of list) {
    if (item && Array.isArray(item.characters)) {
      const st = item.character_start_times_seconds || item.start_times || [];
      const en = item.character_end_times_seconds || item.end_times || [];
      item.characters.forEach((c, i) => outList.push({ character: c, start: st[i], end: en[i] }));
    } else outList.push(item);
  }
  return outList;
}

/**
 * @param {any} raw  the timestamps value from the provider (a list, or an object holding one)
 * @returns {{words: {w:string,s:number,e:number}[], level: "char"|"word"}}
 */
export function normaliseTimestamps(raw) {
  let list = raw;
  if (list && !Array.isArray(list)) list = list.words ?? list.characters_list ?? list.alignment ?? [list];
  if (!Array.isArray(list) || !list.length) throw new Error("voice: the provider returned no timestamps");
  list = flattenAlignment(list);
  const explicitChar = list.some((t) => t && ("character" in t || "char" in t));
  const explicitWord = list.some((t) => t && "word" in t);
  const allSingle = list.every((t) => String(textOf(t)).length <= 1);
  const level = explicitChar || (!explicitWord && allSingle) ? "char" : "word";

  const words = [];
  if (level === "word") {
    for (const t of list) {
      const w = String(textOf(t)).trim();
      if (isWord(w)) words.push({ w, s: startOf(t), e: endOf(t) });
    }
  } else {
    let cur = null;
    const flush = () => { if (cur && isWord(cur.w)) words.push(cur); cur = null; };
    for (const t of list) {
      const c = String(textOf(t));
      if (!c || /\s/.test(c)) { flush(); continue; }
      if (!cur) cur = { w: "", s: startOf(t), e: endOf(t) };
      cur.w += c;
      cur.e = endOf(t);
    }
    flush();
  }
  // Drop audio tags spoken as text, e.g. "[excited]", the same way scriptWords does.
  const clean = words.filter((x) => !/^\[.*\]$/.test(x.w));
  return { words: clean.map((x) => ({ w: x.w, s: round(x.s), e: round(x.e) })), level };
}
const round = (v) => Math.round(v * 1000) / 1000;

/**
 * Throws with the reason when the words do not fit the script or the audio.
 * @param {{w:string,s:number,e:number}[]} words
 * @param {string} script
 * @param {number|null} duration  audio seconds; the coverage test is skipped when null
 */
export function validateWords(words, script, duration) {
  const expected = scriptWords(script).length;
  if (words.length !== expected) {
    throw new Error(`voice: timestamps give ${words.length} words, the script has ${expected}`);
  }
  let prevS = -Infinity;
  for (const [i, x] of words.entries()) {
    if (!Number.isFinite(x.s) || !Number.isFinite(x.e)) throw new Error(`voice: word ${i + 1} "${x.w}" has no time`);
    if (x.e < x.s) throw new Error(`voice: word ${i + 1} "${x.w}" ends before it starts`);
    if (x.s + 1e-6 < prevS) throw new Error(`voice: times go backwards at word ${i + 1} "${x.w}"`);
    prevS = x.s;
  }
  if (duration != null && words.length) {
    const first = words[0].s;
    const last = words[words.length - 1].e;
    if (first > 1.5) throw new Error(`voice: the first word starts at ${first}s, so the timings miss the start of the audio`);
    if (last < duration - 1.5) throw new Error(`voice: the last word ends at ${last}s but the audio is ${duration.toFixed(2)}s`);
    if (last > duration + 0.5) throw new Error(`voice: the last word ends at ${last}s, after the audio ends (${duration.toFixed(2)}s)`);
  }
  return true;
}
