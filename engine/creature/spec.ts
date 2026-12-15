// Creature specs: a species name resolves to one archetype (biped, bird, quadruped, swimmer, crawler, serpent) plus
// the preset's overrides from config/species.json, scaled from shares of `size` to metres. An unknown name falls back
// through the aliases, then keywords to the nearest archetype (asset resolver step 1; fal is engine/resolve.mjs's job).
import SPECIES from "../../config/species.json";

export type Arch = "biped" | "bird" | "quadruped" | "swimmer" | "crawler" | "serpent";
export type V3 = [number, number, number];
export type LegSpec = { at: V3; bones: V3; bend: "fwd" | "back" | "up"; fix: "first" | "last"; foot: string; w: number; spread?: number; fwd?: number };
export type Spec = {
  name: string; arch: Arch; size: number; real: [number, number]; upright: boolean; sideways: boolean; swim: boolean; pitch: number;
  body: { len: number; h: number; w: number; y: number; taper: number; segs: number };
  neck: { len: number; w: number; segs: number; base: [number, number]; rest: [number, number] } | null;
  head: { size: number; snout: string; snoutLen: number; ears: string; earLen: number; horns: string; crest?: string; hat?: string; mane?: boolean; beard?: boolean; hood?: boolean; antennae?: number };
  legs: LegSpec[];
  arms: { at: V3; bones: [number, number]; w: number; swing: number; claw?: boolean } | null;
  tail: { len: number; w: number; segs: number; kind: string; lift: number } | null;
  wings: { span: number; chord: number; kind: string; fly: boolean } | null;
  fins: { tail: number; dorsal: number; pectoral: number; flukes: boolean } | null;
  abdomen: { len: number; w: number; h: number } | null;
  wave: { amp: number; len: number; rate: number }; undulate: "side" | "up";
  coat: { kind: string; base: string; belly: string; tip: string; mark: string; markColor: string; len: number; skin?: string; hair?: string; shoes?: string; hat?: string };
  skin: string; eye: { size: number; color: string };
  speed: Record<string, number>; gaits: string[]; turn: number;
  /** leg reach and the standing hip height, metres (from the legs) */
  hipY: number; reach: number;
};

type Json = Record<string, unknown>;
const S = SPECIES as unknown as { archetypes: Record<string, Json>; presets: Record<string, Json>; aliases: Record<string, string>; keywords: Record<string, string[]> };
const isObj = (x: unknown): x is Json => !!x && typeof x === "object" && !Array.isArray(x);
/** deep merge: objects by key, arrays of objects element by element (a preset's legs override the archetype's) */
const merge = (a: unknown, b: unknown): unknown => {
  if (b === undefined) return a;
  if (isObj(a) && isObj(b)) { const o: Json = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o; }
  if (Array.isArray(a) && Array.isArray(b) && b.every(isObj)) return b.map((x, i) => merge(a[i] ?? a[a.length - 1], x));
  return b;
};
const norm = (n: string) => n.toLowerCase().trim().replace(/[_\s]+/g, " ");

/** the preset a name points to: the name, an alias, a plural, or null */
export const presetName = (name: string): string | null => {
  const n = norm(name);
  for (const k of [n, n.replace(/s$/, ""), n.replace(/es$/, "")]) { if (S.presets[k]) return k; if (S.aliases[k]) return S.aliases[k]; }
  return null;
};
/** the archetype a name falls back to when no preset matches (keywords), or null (then fal) */
export const nearestArch = (name: string): Arch | null => {
  const n = norm(name);
  for (const [arch, words] of Object.entries(S.keywords)) if (words.some((w) => n === w || n.includes(w))) return arch as Arch;
  return null;
};
export const SPECIES_NAMES = Object.keys(S.presets);

const sc = (v: number[], k: number) => v.map((x) => x * k);
/** a full spec in metres for a species name (plus the plan's colour overrides) */
export const specOf = (name: string, over: Json = {}): Spec => {
  const pn = presetName(name), arch = (pn ? (S.presets[pn].archetype as string) : nearestArch(name) ?? "quadruped") as Arch;
  const raw = merge(merge(S.archetypes[arch], pn ? S.presets[pn] : { size: 1 }), over) as Json;
  const k = (raw.size as number) ?? 1, g = <T,>(x: unknown, d: T) => (x === undefined ? d : (x as T));
  const body = raw.body as Json, neck = raw.neck as Json | undefined, head = raw.head as Json;
  const legs = ((raw.legs as Json[]) ?? []).map((L) => ({
    at: sc(L.at as number[], k) as V3, bones: sc(L.bones as number[], k) as V3, bend: L.bend as LegSpec["bend"], fix: L.fix as LegSpec["fix"],
    foot: L.foot as string, w: (L.w as number) * k, spread: g(L.spread, 0) * k, fwd: g(L.fwd, 0) * k,
  }));
  let bodyY = (body.y as number) * k;
  // a four-legged mammal stands on near-straight legs with the upper leg inside the body: the hip sits high enough
  // that the elbow or stifle meets the belly line, and the body rides at 94% of the leg's reach (a bent-legged crouch
  // splays the feet into an A). Hand-set heights in a preset are kept for every other archetype.
  if (arch === "quadruped" && legs.length && legs.every((L) => L.fix === "last")) {
    const hb = ((body.h as number) * k) / 2;
    for (const L of legs) L.at[1] = Math.max(L.at[1], L.bones[0] * 0.8 - hb);
    bodyY = legs.reduce((a, L) => a + (0.95 * L.bones[2] + 0.94 * (L.bones[0] + L.bones[1]) - L.at[1]), 0) / legs.length;
  }
  // standing hip height: the body centre plus the leg's y offset; reach: the bones the IK can use (fixed bones excluded)
  const hipY = legs.length ? bodyY + Math.min(...legs.map((L) => L.at[1])) : bodyY;
  const reach = legs.length ? Math.min(...legs.map((L) => L.bones[0] + L.bones[1] + L.bones[2])) : 0;
  const arms = raw.arms as Json | undefined, tail = raw.tail as Json | undefined, wings = raw.wings as Json | undefined, fins = raw.fins as Json | undefined, ab = raw.abdomen as Json | undefined;
  const real = (raw.real as [number, number] | undefined) ?? [k * 0.8, k * 1.25];
  // an archetype's speeds are sizes per second; a preset's (and the plan's) are metres per second
  const base = Object.fromEntries(Object.entries((S.archetypes[arch].speed as Record<string, number>) ?? {}).map(([a, v]) => [a, v * k]));
  const spd = { ...base, ...((pn ? S.presets[pn].speed : {}) as Record<string, number>), ...((over.speed ?? {}) as Record<string, number>) };
  const coat = raw.coat as Spec["coat"];
  return {
    name: pn ?? norm(name), arch, size: k, real, upright: !!raw.upright, sideways: !!raw.sideways, swim: !!raw.swim || arch === "swimmer", pitch: g(raw.pitch, 0),
    body: { len: (body.len as number) * k, h: (body.h as number) * k, w: (body.w as number) * k, y: bodyY, taper: g(body.taper, 0.1), segs: g(body.segs, 1) },
    neck: neck && (neck.len as number) > 0 ? { len: (neck.len as number) * k, w: (neck.w as number) * k, segs: neck.segs as number, base: sc(neck.base as number[], k) as [number, number], rest: sc(neck.rest as number[], k) as [number, number] } : null,
    head: { ...(head as Spec["head"]), size: (head.size as number) * k, snoutLen: g(head.snoutLen, 0), earLen: g(head.earLen, 0), antennae: g(head.antennae, 0) },
    legs,
    arms: arms ? { at: sc(arms.at as number[], k) as V3, bones: sc(arms.bones as number[], k) as [number, number], w: (arms.w as number) * k, swing: g(arms.swing, 0.3), claw: !!arms.claw } : null,
    tail: tail && (tail.len as number) > 0 ? { len: (tail.len as number) * k, w: (tail.w as number) * k, segs: tail.segs as number, kind: tail.kind as string, lift: g(tail.lift, 0) } : null,
    wings: wings ? { span: (wings.span as number) * k, chord: (wings.chord as number) * k, kind: wings.kind as string, fly: !!wings.fly } : null,
    fins: fins ? { tail: (fins.tail as number) * k, dorsal: (fins.dorsal as number) * k, pectoral: (fins.pectoral as number) * k, flukes: !!fins.flukes } : null,
    abdomen: ab && (ab.len as number) > 0 ? { len: (ab.len as number) * k, w: (ab.w as number) * k, h: (ab.h as number) * k } : null,
    wave: { ...(raw.wave as Spec["wave"] ?? { amp: 0.05, len: 1, rate: 1 }) }, undulate: g(raw.undulate, "side"),
    coat: { ...coat, len: (coat.len ?? 0) * k }, skin: g(raw.skin, coat.base), eye: { size: ((raw.eye as Json).size as number) * k, color: (raw.eye as Json).color as string },
    speed: spd, gaits: g(raw.gaits, ["walk"]), turn: g(raw.turn, 3), hipY, reach,
  };
};

/** the creature's own height in metres: head top (land) or body length (swimmer, serpent, crawler) */
export const measureOf = (s: Spec) => s.size;
