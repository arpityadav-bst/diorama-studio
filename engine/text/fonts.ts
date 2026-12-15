// Bundled OFL caption fonts (SET-10, TXT-07), served from public/fonts and loaded before the first frame draws:
//   DS Heavy = Nunito Black (latin + latin-ext), DS Deva = Baloo 2 ExtraBold (Devanagari + latin).
// The font stack falls back per glyph, so a Hindi caption picks DS Deva by itself. Licences: public/fonts/OFL-*.txt.
// checks/brief_check.mjs reads the same files to test glyph coverage of every caption character.
import { continueRender, delayRender, staticFile } from "remotion";

export const FONT_FILES: [family: string, file: string, weight: string][] = [
  ["DS Heavy", "fonts/nunito-latin-900-normal.woff", "900"],
  ["DS Heavy", "fonts/nunito-latin-ext-900-normal.woff", "900"],
  ["DS Deva", "fonts/baloo-2-devanagari-800-normal.woff", "800"],
  ["DS Deva", "fonts/baloo-2-latin-800-normal.woff", "800"],
];
// Each subset claims only its own characters, and the faces are added in this fixed order once all have loaded. Two
// faces of one family with no unicode-range were added in whatever order they finished loading, so each render tab
// picked a different face for plain Latin (the latin-ext subset has no kerning for it): captions changed width by 2%
// every other frame pair, the "vibrating words" of fernleaf-v2 (LESSONS 63).
const RANGE: Record<string, string> = {
  latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  devanagari: "U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF",
};
const rangeOf = (file: string) => (/latin-ext/.test(file) ? RANGE["latin-ext"] : /devanagari/.test(file) ? RANGE.devanagari : RANGE.latin);
let started = false;
export const loadFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const h = delayRender("fonts");
  Promise.all(FONT_FILES.map(([family, file, weight]) => new FontFace(family, `url(${staticFile(file)})`, { weight, unicodeRange: rangeOf(file) }).load()))
    .then((faces) => { for (const f of faces) (document.fonts as unknown as { add: (x: FontFace) => void }).add(f); })
    .catch((e) => console.error("font load failed", e))
    .finally(() => continueRender(h));
};
/** brand fonts from plan.brand (headline, body: font files in the video folder), loaded as 'Brand Headline' and
 *  'Brand Body'; a missing or broken file falls back to the bundled faces (text/style.ts keeps them in the stack) */
let brandStarted = false;
export const loadBrandFonts = (B: { headline?: string; body?: string } | undefined, url: (f: string) => string) => {
  if (brandStarted || !B || typeof document === "undefined") return;
  brandStarted = true;
  const list = ([["Brand Headline", B.headline], ["Brand Body", B.body]] as [string, string | undefined][]).filter(([, f]) => f);
  if (!list.length) return;
  const h = delayRender("brand fonts");
  Promise.all(list.map(([fam, file]) => new FontFace(fam, `url(${url(file!)})`).load().then((f) => { (document.fonts as unknown as { add: (x: FontFace) => void }).add(f); }).catch((e) => console.error("brand font failed, using the bundled face", file, e))))
    .finally(() => continueRender(h));
};
