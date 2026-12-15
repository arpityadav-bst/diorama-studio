// Text jitter (LESSONS 63): held text never moves. Captions, titles, chips, callouts at a fixed spot and the end card
// may pop in, but once settled they stay still to the pixel. For every held span (a caption phrase after its pop, a
// text beat after its first 12 frames) this decodes the rendered file at full size, takes the pixels of the text's own
// fill colours (white, the keyword colour, the brand's) next to its dark outline inside the text's box (the probe's
// DOM boxes in work/scan.jsonl, else the caption band) at the start of the span, and checks every later frame keeps
// them: a shift of up to 2 px matching better (a move) or a tenth of them gone (a size or shape wobble) is jitter.
// Centroids and edges were tried first and read a bright window or wall behind the words as text. The spoken-word
// highlight only swaps one fill colour for another, so it does not count.
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { groupWords } from "../engine/text/groups.mjs";

export const JITTER = { moved: 0.03, lost: 0.1, tol: 40, settle: 6, textSettle: 12 }; // a shift matching 3% better, or 10% of the text's pixels gone
const LAY = JSON.parse(fs.readFileSync(new URL("../engine/text/layout.json", import.meta.url), "utf8"));

/** held spans: [{ kind, a, b, box: [x0, y0, x1, y1] shares }] */
const spans = (plan, words, scan) => {
  const fps = plan.fps, out = [], zone = (z, a, b) => {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0;
    for (const s of scan) if (s.f >= a && s.f < b) for (const t of s.text ?? []) if (t[0] === z) { x0 = Math.min(x0, t[1]); y0 = Math.min(y0, t[2]); x1 = Math.max(x1, t[3]); y1 = Math.max(y1, t[4]); n++; }
    return n ? [Math.max(0, x0 - 0.01), Math.max(0, y0 - 0.01), Math.min(1, x1 + 0.01), Math.min(1, y1 + 0.01)] : null;
  };
  const endA = Math.min(...(plan.text ?? []).filter((t) => t.kind === "endcard").map((t) => t.a), plan.frames);
  if (words?.length) {
    const G = plan.captions?.style === "phrase" ? groupWords(words, 4) : words.map((_, i) => i), band = [0, LAY.capTop - 0.03, 1, Math.min(1, LAY.capTop + 0.16)];
    for (let i = 0; i < words.length;) {
      let j = i; while (j + 1 < words.length && G[j + 1] === G[i]) j++;
      const a = Math.round(words[i].s * fps) + JITTER.settle, next = words[j + 1], b = Math.min(Math.round(Math.min(next ? next.s : Infinity, words[j].e + 0.6) * fps), endA) - 1;
      // one held span per spoken word inside the phrase: the highlight swap between words is a planned recolour
      const box = zone("caption", a, b) ?? band, label = `caption "${words.slice(i, j + 1).map((w) => w.show ?? w.w).join(" ")}"`;
      for (let k = i; k <= j; k++) {
        const s0 = Math.max(a, Math.round(words[k].s * fps) + 1), s1 = Math.min(b, k < j ? Math.round(words[k + 1].s * fps) - 1 : b);
        if (s1 - s0 >= 3) out.push({ kind: label, a: s0, b: s1, box });
      }
      i = j + 1;
    }
  }
  for (const t of plan.text ?? []) {
    if (t.kind === "callout" && t.keys) continue; // a callout riding a moving spot moves by design
    const a = t.a + JITTER.textSettle, b = t.b - 1, z = t.kind === "endcard" ? "endcard" : t.kind;
    const box = zone(z, a, b) ?? (t.kind === "endcard" ? [LAY.endcard.x0, LAY.endcard.y0, LAY.endcard.x1, LAY.endcard.y1] : null);
    if (box && b - a >= 4) out.push({ kind: t.kind, a, b, box });
  }
  return out;
};

// the text's own fill colours (white, the keyword colour, the brand's colours): background rarely matches them exactly
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lum = (h) => hex(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
const fills = (plan) => { const B = plan.brand ?? {}, ok = (h) => h && /^#[0-9a-f]{6}$/i.test(h) && lum(h) >= 0.2 && lum(h) <= 0.9;
  return ["#ffffff", ok(B.accent) ? B.accent : ok(B.primary) ? B.primary : "#f7e37f"].map(hex); }; // text/style.ts brandStyle key
/** the box's fill-coloured pixels, and its text pixels: fill closed in by the text's own dark outline (a bright window
 *  or wall behind the words is not text) */
const maskOf = (g, W, H, box, F) => {
  const x0 = Math.floor(box[0] * W), y0 = Math.floor(box[1] * H), x1 = Math.ceil(box[2] * W), y1 = Math.ceil(box[3] * H), w = x1 - x0, h = y1 - y0;
  const fill = new Uint8Array(w * h), dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + y0) * W + x + x0) * 3, r = g[i], gg = g[i + 1], b = g[i + 2];
    dark[y * w + x] = r + gg + b < 150 ? 1 : 0;
    fill[y * w + x] = F.some((c) => Math.abs(c[0] - r) + Math.abs(c[1] - gg) + Math.abs(c[2] - b) < JITTER.tol) ? 1 : 0;
  }
  // inside a letter: dark outline within K px on both sides, left and right or above and below (a letter's stroke is
  // closed in by its outline; a bright wall beside one ink line is not)
  const K = 24, near = new Uint8Array(w * h), side = (n, at) => { // at(i) -> index; marks pixels with dark both ways
    const lo = new Int32Array(n), out = new Uint8Array(n); let d = 1e6;
    for (let i = 0; i < n; i++) { d = dark[at(i)] ? 0 : d + 1; lo[i] = d; }
    d = 1e6; for (let i = n - 1; i >= 0; i--) { d = dark[at(i)] ? 0 : d + 1; out[i] = lo[i] <= K && d <= K ? 1 : 0; }
    return out; };
  for (let y = 0; y < h; y++) { const o = side(w, (x) => y * w + x); for (let x = 0; x < w; x++) near[y * w + x] |= o[x]; }
  for (let x = 0; x < w; x++) { const o = side(h, (y) => y * w + x); for (let y = 0; y < h; y++) near[y * w + x] |= o[y]; }
  const text = new Uint8Array(w * h); for (let p = 0; p < w * h; p++) text[p] = fill[p] & near[p];
  return { fill, text, w, h };
};

/** decode the file once and measure every held span; returns [{ kind, a, b, f, dx, dy, grow }] for the worst frame of each */
export const textJitter = async (plan, words, vid, scanPath) => {
  const scan = scanPath && fs.existsSync(scanPath) ? fs.readFileSync(scanPath, "utf8").split("\n").filter((l) => l.startsWith("DSCAN ")).map((l) => JSON.parse(l.slice(6))) : [];
  const S = spans(plan, words, scan), W = plan.width, H = plan.height, FS = W * H * 3, worst = new Map(), F = fills(plan);
  if (!S.length) return { spans: 0, bad: [] };
  let f = 0, buf = Buffer.alloc(0);
  // the reference: text pixels in both of the span's first two frames. Each later frame keeps them in place (the share
  // still fill-coloured at no shift) unless the text moved (a shift up to 2 px matches better) or changed size or shape
  // (the share drops). Only the text's own pixels are sampled, so a moving background cannot read as jitter.
  const ref = new Map(), SH = [-2, -1, 0, 1, 2];
  const take = (g) => {
    for (const [k, s] of S.entries()) {
      if (f < s.a || f > s.b) continue;
      const m = maskOf(g, W, H, s.box, F);
      if (f === s.a) { ref.set(k, m); continue; }
      let r = ref.get(k);
      if (f === s.a + 1) { const idx = []; for (let p = 0; p < m.w * m.h; p++) if (r.text[p] && m.text[p]) idx.push(p); ref.set(k, (r = { idx, w: m.w, h: m.h })); continue; }
      if (r.idx.length < 200) continue;
      const share = (dx, dy) => { let n = 0; for (const p of r.idx) { const x = (p % r.w) + dx, y = ((p / r.w) | 0) + dy; if (x >= 0 && y >= 0 && x < r.w && y < r.h && m.fill[y * r.w + x]) n++; } return n / r.idx.length; };
      const m0 = share(0, 0); let best = [m0, 0, 0];
      if (m0 < 0.995) for (const dy of SH) for (const dx of SH) if (dx || dy) { const v = share(dx, dy); if (v > best[0]) best = [v, dx, dy]; }
      const moved = best[1] || best[2] ? best[0] - m0 : 0, lost = 1 - m0;
      const score = Math.max(moved / JITTER.moved, lost / JITTER.lost), w = worst.get(k);
      if (!w || score > w.score) worst.set(k, { ...s, f, dx: best[1], dy: best[2], grow: Math.round(lost * 1000) / 10, score });
    }
    f++;
  };
  await new Promise((res) => {
    const p = spawn("ffmpeg", ["-v", "error", "-i", vid, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    p.stdout.on("data", (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= FS) { take(buf.subarray(0, FS)); buf = buf.subarray(FS); } });
    p.on("close", res);
  });
  return { spans: S.length, bad: [...worst.values()].filter((w) => w.score >= 1) };
};

/** standalone: node checks/text_jitter.mjs <videoDir> [file] */
if (/text_jitter\.mjs$/.test(process.argv[1] ?? "")) {
  const dir = path.resolve(process.argv[2]), plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
  const wj = plan.words ? JSON.parse(fs.readFileSync(path.join(dir, plan.words), "utf8")) : [];
  const r = await textJitter(plan, Array.isArray(wj) ? wj : wj.words, path.join(dir, process.argv[3] ?? "work/raw.mp4"), path.join(dir, "work", "scan.jsonl"));
  console.log(`${r.spans} held spans, ${r.bad.length} jitter`); for (const b of r.bad) console.log(`  ${b.kind} f${b.a}-${b.b}: at ${b.f} dx ${b.dx} dy ${b.dy} lost ${b.grow}%`);
}
