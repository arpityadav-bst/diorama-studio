// The plan: everything one video needs, as data (videos/<slug>/plan.json, schema in engine/plan.schema.json).
// The engine never holds video content: shots, moods, set, props, cast, animal, effects and text all come from here.
// Every lookup is a pure function of the frame. Keys are [frame, ...values] rows sorted by frame.
import { continueRender, delayRender, staticFile } from "remotion";

export type Key = number[];
export type Span = [number, number];
export type V3 = [number, number, number];
export type CamKey = Key; // [f, px, py, pz, qx, qy, qz, qw, fovDeg]
export type Tweak = { back?: number; up?: number; tilt?: number; fov?: number; side?: number };
/** camera of one shot: keyed framing (keys), or computed framing on the actors (frame); fit = dolly back until the
 *  union of every actor in the beat sits inside the safe frame (LESSONS 12, default on) */
export type CamSpec = {
  /** look-at keys [f, eyeX, eyeY, eyeZ, targetX, targetY, targetZ, fov], eased by `ease` (default inout) */
  look?: number[][]; ease?: "inout" | "linear" | "smooth" | "in" | "out";
  keys?: CamKey[]; tweak?: Tweak; fit?: boolean | { margin?: number; max?: number };
  frame?: { on?: string[]; yaw: number; pitch: number; fov?: number; fill?: number; lift?: number; drift?: number };
  /** put a named node at a screen spot [x, y] (0..1, y down) at `size` of the frame height, from yaw/pitch */
  place?: { on: string; at?: [number, number]; size?: number; yaw: number; pitch: number; fov?: number; drift?: number };
  /** "first": reuse the first shot's camera (the echo shot: every loop shows the anchor again) */
  match?: "first";
};
export type ShotSpec = { id: string; a: number; b: number; mood: string; place?: string; cam?: CamSpec; trans?: "glide" | "whip" | "cut" | "push" | "match"; h?: number };
export type MoodSpec = { preset: string; sunEl?: number; sunAz?: number; [k: string]: unknown };
export type MatSpec = [kind: "scan" | "plain", idOrColor: string, tintOrOpts?: string | Record<string, unknown>, opts?: Record<string, unknown>];
export type PropsSpec = {
  file: string; hide?: string; mats?: Record<string, MatSpec>; tracks?: Record<string, Key[]>;
  hold?: string[]; boxes?: Record<string, string[]>; lamp?: V3; noShadow?: string;
};
/** keys: the full landmark rows; walk: [f, x, y, z] rows (the walking helper fills the landmarks); hold: a node the hands reach */
export type ActorSpec = { id: string; outfit: Record<string, string | number>; keys?: Key[]; walk?: Key[]; vis: Span[]; seed?: number; hold?: string; hand?: "left" | "right"; face?: [number, number, string][]; sit?: Span[] }; // sit: spans where the hips and head drop (seated, dozing) // face: [from, to, expression] (cast/face.ts Expr), e.g. smile_closed to doze
/** animal beats. curl = lie down if needed, then curl into a ball (side 1 or -1); getUp = the authored rise; calm = closed
 *  mouth until the next beat (lying beats in cold moods are calm by default) */
export type BeatSpec = { at: number; act: "loco" | "lieDown" | "getUp" | "lie" | "curl" | "clip" | "stop" | "look"; rate?: number; clip?: string; c0?: number; c1?: number; fade?: number; loop?: boolean; side?: number; calm?: boolean };
export type AnimalSpec = {
  kind: string; file: string; scale: number; tint?: string; ink?: number;
  path: Key[]; vis: Span[]; beats: BeatSpec[];
  curls?: [a: number, b: number, out: number, side: number][]; chin?: Span[]; head?: Key[]; calm?: Span[];
};
export type FxSpec = { kind: string; [k: string]: unknown };
export type TextSpec = { kind: "title" | "callout" | "chip" | "endcard"; a: number; b: number; small?: string; big?: string; text?: string; lines?: string[]; at?: V3; keys?: Key[]; off?: [number, number]; name?: string; claims?: string[]; inworld?: boolean; zone?: "top" | "bottom" };
export type SetSpec = { kind: string; [k: string]: unknown };
export type Plan = {
  version: 1; slug: string; fps: number; width: number; height: number; frames: number; look: "diorama" | "sculpted";
  audio?: string; words?: string; captions?: { style: "word" | "phrase"; top?: number; size?: number };
  moods: Record<string, MoodSpec>; shots: ShotSpec[]; trans?: { glideH?: number; whipH?: number; long?: string[] };
  set?: SetSpec; props?: PropsSpec; cast?: ActorSpec[]; animal?: AnimalSpec; fx?: FxSpec[]; text?: TextSpec[];
  focus?: "animal" | string; background?: string;
  /** film grain strength multiplier (default 0.45, 0 = off); the grain pattern is static */
  grain?: number;
  /** code-built solid props (sculpted look): GLBs built by looks/sculpted/build.mjs */
  solids?: SolidSpec[];
  /** any named node (world vehicles, buildings, models, prop glTF nodes) moved by keys, a path, follow, float or snap
   *  (world/registry.ts AnimSpec; ENGINE.md "Prop animation") */
  anim?: Record<string, Record<string, unknown>>;
  /** hero nodes the scene probe keeps whole in frame and at a readable size (share of the frame, max of w and h) */
  subjects?: SubjectSpec[];
  decals?: DecalSpec[]; attach?: AttachSpec[];
  /** brand identity from brand-integration (engine/brand.mjs) */
  brand?: { name?: string; primary?: string; accent?: string; text?: string; headline?: string; body?: string; lockup?: { file: string; on: string }; mark?: { file: string; on: string } };
};
/** at/size/hold: the brand shot note (screen spot, share of the frame height, seconds); label: a readable label
 *  (min defaults to 0.15 of the height); words: the shots are the ones under these spoken words */
export type SubjectSpec = { pass?: boolean; id: string; min?: number; max?: number; shots?: string[]; at?: [number, number]; size?: number; hold?: number; label?: boolean; words?: string[] };
export type SolidSpec = { glb: string; part?: string; at: V3; yaw?: number; scale?: number; color?: string; id?: string; pivot?: V3; seat?: boolean };
/** a decal (logo or label, SVG or PNG) on any node: offset and size in that node's own units, facing +z unless yaw/pitch */
export type DecalSpec = { id: string; file: string; on: string; at?: V3; size: [number, number]; yaw?: number; pitch?: number; glow?: number; crop?: number[]; cover?: number[][] };
/** a prop attached to the animal (a bone), a cast member or a node: kind harness | lead, or a glTF file */
export type AttachSpec = { id: string; to: string; bone?: string; kind?: string; file?: string; at?: V3; yaw?: number; scale?: number; color?: string; from?: string };
export type Word = { w: string; s: number; e: number; g?: number };

export let PLAN: Plan | null = null;
export let WORDS: Word[] = [];
let loading: Promise<Plan> | null = null;
/** video folder is served at public/v (render.mjs links it); plan path relative to public */
export const vfile = (rel: string) => staticFile(rel.startsWith("user/") || rel.startsWith("assets/") ? rel : "v/" + rel);
export const fetchPlan = (path = "v/plan.json"): Promise<Plan> => fetch(staticFile(path)).then((r) => r.json());
export const loadPlan = (path = "v/plan.json") => {
  if (loading) return loading;
  const h = delayRender("plan", { timeoutInMilliseconds: 170000 });
  loading = fetchPlan(path).then(async (p) => {
    if (p.words) { const j = await fetch(vfile(p.words)).then((r) => r.json()); WORDS = Array.isArray(j) ? j : j.words; }
    PLAN = p; continueRender(h); return p;
  });
  return loading;
};

// ---------------- key helpers ----------------
/** index of the last key at or before f (binary search); -1 before the first */
export const keyIndex = (keys: Key[], f: number) => {
  if (!keys.length || f < keys[0][0]) return -1;
  let lo = 0, hi = keys.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (keys[m][0] <= f) lo = m; else hi = m - 1; }
  return lo;
};
/** step lookup: the row in force at frame f (first row before the start) */
export const stepKey = (keys: Key[] | undefined, f: number): Key | null => {
  if (!keys || !keys.length) return null;
  return keys[Math.max(0, keyIndex(keys, f))];
};
/** linear lookup into out (values after the frame column); holds the ends */
export const lerpKey = (keys: Key[], f: number, out: number[] = []): number[] => {
  const i = keyIndex(keys, f), n = keys[0].length - 1;
  if (i < 0) { for (let k = 0; k < n; k++) out[k] = keys[0][k + 1]; return out; }
  const A = keys[i], B = keys[i + 1];
  const t = B ? (f - A[0]) / Math.max(1e-6, B[0] - A[0]) : 0;
  for (let k = 0; k < n; k++) out[k] = B ? A[k + 1] + (B[k + 1] - A[k + 1]) * t : A[k + 1];
  return out;
};
export const inSpans = (spans: Span[] | undefined, f: number) => !!spans && spans.some(([a, b]) => f >= a && f < b);

// ---------------- easing ----------------
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
export const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
export const ramp = (f: number, a: number, b: number) => smooth((f - a) / Math.max(1, b - a));
