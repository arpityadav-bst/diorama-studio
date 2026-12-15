// Caption phrases by sense (DRYRUN-3 row 19), one rule for the video (Captions.tsx), the .srt (encode.mjs) and the
// mix step that writes words.json (mix.mjs). A phrase ends at a full stop, a comma or colon, before a clause word
// (and, but, so, because, which, then, while, when) once it has 3 words, or at the cap; it never ends on a weak word
// (the, a, of, to, ...) and never leaves a 1 or 2 word tail alone. The brief's `show` column replaces the spoken form on screen: "twenty-eight thousand eight
// hundred" is drawn as "28,800" (the first word carries the shown text, the rest are hidden, all in one phrase).
const WEAK = new Set(["the", "a", "an", "of", "to", "on", "in", "at", "its", "his", "her", "their", "our", "your", "my", "and", "or", "is", "are", "was", "with", "for", "by", "from", "into", "every", "this", "that"]);
const CLAUSE = new Set(["and", "but", "so", "because", "which", "then", "while", "when", "until", "unless", "if"]);
const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

/** phrase index per word; words that already carry g keep it */
export const groupWords = (W, cap = 4) => {
  let g = 0, n = 0;
  return W.map((w, i) => {
    if (w.g !== undefined) return w.g;
    if (w.show === "") return g; // hidden words ride with the shown form
    if (i > 0) {
      const prev = W[i - 1].w, weak = WEAK.has(bare(prev));
      const stop = /[.!?]["']?$/.test(prev), pause = /[,:;]["']?$/.test(prev) && n >= 2, clause = CLAUSE.has(bare(w.w)) && n >= 3;
      // never leave a one- or two-word tail of a sentence or clause on its own ("BLUE.", "SCREEN DARK": seat C)
      let k = 0; while (i + k < W.length && k < 3) { k++; if (/[.!?,:;]["']?$/.test(W[i + k - 1].w)) break; }
      const tail = k <= 2 && /[.!?,:;]["']?$/.test(W[i + k - 1]?.w ?? "") && n + k <= cap + 3;
      if (stop || pause || clause || (n >= cap && !weak && !tail) || n >= cap + 3) { g++; n = 0; }
    }
    n++; return g;
  });
};

const tokens = (s) => s.split(/\s+/).filter(Boolean);
/** apply the script rows' `show` forms to the voice words (in order); returns words with show set where it differs */
const NUMW = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|and|point|percent|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\d[\d,.]*)$/i;
export const applyShow = (W, rows) => {
  // the script's `show` column is aligned to the spoken words (a longest common subsequence of the words): each run
  // that differs is shown in its show form ("eight" -> 8, "Fern leaf" -> Fernleaf). A show that covers only part of
  // the line ("28,800 beats an hour") leaves the rest of the line as spoken; a numeral replaces only the spoken
  // number words in its run (DRYRUN-3 row 19).
  const out = W.map((w) => ({ ...w })), nb = (t) => bare(t).replace(/'/g, "");
  let i = 0;
  for (const r of rows) {
    const say = tokens(r.say ?? ""), start = i;
    i = Math.min(out.length, start + say.length);
    const show = tokens(r.show ?? "");
    if (!show.length) continue;
    const n = say.length, m = show.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let a = n - 1; a >= 0; a--) for (let b = m - 1; b >= 0; b--) L[a][b] = nb(say[a]) === nb(show[b]) ? L[a + 1][b + 1] + 1 : Math.max(L[a + 1][b], L[a][b + 1]);
    let a = 0, b = 0;
    const gap = (a0, a1, b0, b1) => {
      if (a1 <= a0) return;
      if (b1 <= b0) { if (a0 > 0 && a1 < n) for (let k = a0; k < a1; k++) if (out[start + k]) out[start + k].show = ""; return; } // dropped mid-line
      let s0 = a0;
      if (b1 - b0 === 1 && /\d/.test(show[b0])) { let k = a1; while (k > a0 && NUMW.test(nb(say[k - 1]))) k--; if (k < a1) s0 = k; }
      for (let k = s0; k < a1; k++) if (out[start + k]) out[start + k].show = k === s0 ? show.slice(b0, b1).join(" ") : "";
    };
    while (a < n && b < m) {
      if (nb(say[a]) === nb(show[b])) { a++; b++; continue; }
      const a0 = a, b0 = b;
      // no match left in the line: the rest of the spoken words take the rest of the show form ("Fern leaf." -> "Fernleaf.")
      if (L[a][b] === 0) { a = n; b = m; } else while (a < n && b < m && nb(say[a]) !== nb(show[b])) { if (L[a + 1][b] >= L[a][b + 1]) a++; else b++; }
      gap(a0, a, b0, b);
    }
    if (a < n && b < m) gap(a, n, b, m); else if (b < m && a > 0) { const k = start + n - 1; if (out[k]) out[k].show = [out[k].show ?? say[n - 1], ...show.slice(b)].join(" "); }
  }
  return out;
};
