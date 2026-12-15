// Word captions from words.json ([{w, s, e, g?, show?}], seconds), one caption path for the whole video (TXT-05).
//  word:   one word at a time, white heavy sans, 4-frame pop (the Ghost Army style)
//  phrase: the phrase (text/groups.mjs: split by sense) with the spoken word in the keyword colour
// `show` is the on-screen form from the brief (28,800 for "twenty-eight thousand eight hundred"); an empty show hides
// the word. Sizes scale by the short side and the band sits at the layout's caption top (text/layout.json), so
// works with no overrides. plan.captions.top is a share of the height (0 to 1); size is type at k = 1.
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { PLAN, WORDS, Word } from "../core/plan";
import { CAP_OUTLINE, lay, capTopOf, brandStyle } from "./style";
import { groupWords } from "./groups.mjs";

const clean = (w: string) => w.replace(/^["']+/, "").replace(/[,:;!?"]+$/, "");
const POP = [1.16, 1.07, 1.02, 1.0]; // the pop settles on exactly 1, then the text is still to the pixel (LESSONS 63)
let groupsFor: Word[] | null = null, GROUP: number[] = [];
const groups = (cap: number) => {
  if (groupsFor !== WORDS) { GROUP = groupWords(WORDS, cap); groupsFor = WORDS; }
  return GROUP;
};
const shown = (w: Word & { show?: string }) => (w.show !== undefined ? w.show : clean(w.w));

export const Captions: React.FC = () => {
  const f = useCurrentFrame(), P = PLAN!, t = f / P.fps, cfg = P.captions ?? { style: "word" };
  let i = -1;
  for (let k = 0; k < WORDS.length; k++) {
    const w = WORDS[k], next = WORDS[k + 1], end = Math.min(next ? next.s : Infinity, w.e + 0.6);
    if (t >= w.s && t < end) { i = k; break; }
  }
  if (i < 0) return null;
  // the end card owns its zone: no caption is drawn once it appears (DRYRUN-4 rows 14, 23); render_qa and scene_probe
  // fail a plan whose end card starts before the last caption has ended
  if ((P.text ?? []).some((x) => x.kind === "endcard" && f >= x.a && f < x.b)) return null;
  // whole pixels for every held position and size: a fractional spot re-rasterises the glyphs on their own
  const L = lay(P.width, P.height), k = L.k, S = brandStyle(), top = Math.round(capTopOf(cfg.top, L)), side = Math.round(L.W * (L.safe.x0 + 0.02)), avail = L.W - 2 * side; // inside the layout's safe area, with a margin
  if (cfg.style === "phrase") {
    const G = groups(4), ids = WORDS.map((_, j) => j).filter((j) => G[j] === G[i] && shown(WORDS[j]) !== ""), first = ids[0] ?? i;
    const head = ids.filter((j) => j <= i).pop() ?? first; // a hidden word lights its shown form
    const age = f - Math.round(WORDS[first].s * P.fps), s = age < 3 ? 1.04 - 0.04 * (age / 3) : 1;
    // a long phrase wraps to a second line before its type gets smaller, and never goes below 80% of the caption size
    // (seat C, DRYRUN-4 fix run: "the pocket line and the street line were tiny")
    const len = ids.reduce((a, j) => a + shown(WORDS[j]).length + 1, 0), full = (cfg.size ?? L.capSize) * k, one = avail / Math.max(1, len * 0.62);
    const size = Math.round(one >= full ? full : Math.max(0.8 * full, Math.min(full, (2 * avail) / Math.max(1, len * 0.62 * 1.08))));
    return (
      <AbsoluteFill>
        <div style={{ position: "absolute", top, left: side, right: side, textAlign: "center", fontFamily: S.body, fontWeight: 900, fontSize: size,
          WebkitTextStroke: `${Math.round(0.1 * size)}px ${CAP_OUTLINE}`, paintOrder: "stroke fill", textShadow: `${Math.round(2 * k)}px ${Math.round(2 * k)}px 0 rgba(0,0,0,0.6)`, transform: s === 1 ? "none" : `scale(${s})`, lineHeight: 1.1 }}>
          <span data-zone="caption">{ids.map((j) => <span key={j} style={{ color: j === head ? S.key : "#fff" }}>{shown(WORDS[j]).toUpperCase()} </span>)}</span>
        </div>
      </AbsoluteFill>
    );
  }
  const w = WORDS[i], age = f - Math.round(w.s * P.fps), sc = POP[Math.min(POP.length - 1, Math.max(0, age))];
  const text = shown(w).replace(/\.$/, "");
  if (!text) return null;
  const size = Math.round(Math.min((cfg.size ?? 96) * k, avail / Math.max(1, text.length * 0.7)));
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top, width: "100%", textAlign: "center", fontFamily: S.body, fontWeight: 900, fontSize: size, color: "#fff",
        WebkitTextStroke: `${Math.round(0.08 * size)}px #111111`, paintOrder: "stroke fill", letterSpacing: 1, textShadow: "0 6px 14px rgba(0,0,0,0.35)", transform: sc === 1 ? "none" : `scale(${sc})` }}>
        <span data-zone="caption">{text}</span>
      </div>
    </AbsoluteFill>
  );
};
