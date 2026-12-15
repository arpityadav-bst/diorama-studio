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
let started = false;
export const loadFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const h = delayRender("fonts");
  Promise.all(FONT_FILES.map(([family, file, weight]) => new FontFace(family, `url(${staticFile(file)})`, { weight }).load().then((f) => { (document.fonts as unknown as { add: (x: FontFace) => void }).add(f); })))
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
