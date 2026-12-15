// Shared text style and the one text layout (9:16 only since 2026-12-15). Sizes scale by the frame's SHORT side
// (k = min(W, H) / 1080), positions are shares of the frame. checks/probe_rules.mjs and checks/render_qa.mjs read the same numbers from layout.json.
// Brand identity (plan.brand, written by engine/brand.mjs from brand-integration's brief): primary colour on title
// plates and the end card, accent on the caption keyword and callouts, text colour on brand surfaces, the headline
// font on titles and the end card, the body font on captions. Missing pieces fall back to the diorama defaults.
import LAYOUT from "./layout.json";
import { PLAN } from "../core/plan";

export const DEF = { heavy: "'DS Heavy', 'DS Deva', 'Arial Black', sans-serif", lead: "'DS Heavy', 'DS Deva', 'Segoe UI', sans-serif" };
export const FONT = { ...DEF };
export const NAVY = "#14203a", YEL = "#f7e37f", CAP_OUTLINE = "#3a2a1e";

export type Lay = { W: number; H: number; k: number; capTop: number; capSize: number; titleTop: number; chipX: number; chipY: number; safe: { x0: number; x1: number; y0: number; y1: number } };
/** the layout for a W x H frame: k scales type, the rest are pixels in that frame */
export const lay = (W: number, H: number): Lay => {
  const L = LAYOUT, k = Math.min(W, H) / 1080;
  return { W, H, k, capTop: L.capTop * H, capSize: L.capSize, titleTop: L.titleTop * H, chipX: L.chipX * W, chipY: L.chipY * H, safe: L.safe };
};
/** a plan caption top: a share of the height (0 to 1) or, for older plans, pixels on a 1080-wide frame */
export const capTopOf = (top: number | undefined, l: Lay) => (top === undefined ? l.capTop : top <= 1 ? top * l.H : top * l.k);

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export type Brand = { name?: string; primary?: string; accent?: string; text?: string; headline?: string; body?: string; lockup?: { file: string; on: string }; mark?: { file: string; on: string } };
/** brand colours with the diorama defaults behind them. The keyword colour is the accent, as documented, when it reads
 *  against both the white caption text and the dark outline and night frames (luminance 0.2 to 0.9); else the primary
 *  by the same test, else the diorama yellow (DRYRUN-4 row 18: a dark blue keyword vanished on a night scene) */
export const keyReadable = (hex?: string) => !!hex && lum(hex) >= 0.2 && lum(hex) <= 0.9;
export const brandStyle = () => {
  const B = (PLAN as unknown as { brand?: Brand } | null)?.brand ?? {};
  const key = keyReadable(B.accent) ? B.accent! : keyReadable(B.primary) ? B.primary! : YEL;
  return { B, plate: B.primary ?? NAVY, key, ink: B.text ?? "#ffffff", headline: B.headline ? `'Brand Headline', ${DEF.heavy}` : DEF.heavy, body: B.body ? `'Brand Body', ${DEF.heavy}` : DEF.heavy, lum };
};
