// Where every creature is on every frame, worked out once when the world is built (deterministic, seeded, so every
// render tab and chunk agrees; Remotion renders frames out of order, so nothing may carry state between frames).
// One creature follows its `path`; a group (flock, herd, swarm, school) keeps formation slots around its anchor (the
// path, or `at`) with boids steering: separation, alignment, cohesion, obstacle avoidance (walls, buildings, placed
// things) and a hard push-out so no two members and no member and solid ever pass into each other. Acts switch the
// behaviour: idle, graze/peck/eat (slow wander, head down), walk/trot/run/gallop/hop (gait forced), flee (away from a
// point), scatter (away from the group's centre), startle (a jump, then flight from `from`), sit, lie, playdead, look,
// fly/glide (flyers climb to `alt`), swim, slither. Feet are then planted by feet.ts on the same arrays.
import * as THREE from "three";
import type { Spec } from "./spec";
import { gaitFor, strideOf } from "./gait";
import { AUTO, groundAt, NODES, SOLIDS } from "../world/registry";
import { PLAN } from "../core/plan";
import { rng } from "./coat";

export type Act = { a: number; b?: number; act: string; from?: [number, number]; to?: [number, number]; at?: [number, number, number] | "camera"; speed?: number };
export type CreatureSpec = {
  id: string; species: string; count?: number; scale?: number; seed?: number; vis?: [number, number][];
  at?: [number, number]; spread?: number; path?: number[][]; acts?: Act[]; colors?: Record<string, string>; alt?: number[][];
  ink?: number; group?: "flock" | "herd" | "swarm" | "school"; avoid?: [number, number, number, number][]; yaw?: number;
};
/** channels per member per frame (Float32Array of N * CH) */
export const CH = { x: 0, y: 1, z: 2, yaw: 3, spd: 4, ph: 5, lvl: 6, gait: 7, air: 8, head: 9, crouch: 10, roll: 11, look: 12, wing: 13, vy: 14 };
export const NCH = 15;
export const GAIT_IDS = ["walk", "trot", "run", "gallop", "hop", "fly", "glide", "swim", "slither", "none"];
export type Track = { N: number; n: number; data: Float32Array[]; rad: number };

const LOCO: Record<string, string> = { walk: "walk", trot: "trot", run: "run", gallop: "gallop", hop: "hop" };
const STILL = new Set(["sit", "lie", "playdead", "sleep"]);
export const actAt = (C: CreatureSpec, f: number): Act => {
  let cur: Act = { a: 0, act: C.path ? "walk" : "idle" };
  for (const A of C.acts ?? []) if (A.a <= f && (A.b === undefined || f < A.b)) cur = A;
  return cur;
};
/** Catmull-Rom through [f, x, z] rows; returns [x, z] */
export const pathAt = (rows: number[][], f: number): [number, number] => {
  if (f <= rows[0][0]) return [rows[0][1], rows[0][2]];
  const L = rows.length - 1; if (f >= rows[L][0]) return [rows[L][1], rows[L][2]];
  let i = 0; while (rows[i + 1][0] < f) i++;
  const A = rows[Math.max(0, i - 1)], B = rows[i], Cc = rows[i + 1], D = rows[Math.min(L, i + 2)], u = (f - B[0]) / (Cc[0] - B[0]), u2 = u * u, u3 = u2 * u;
  const cr = (k: number) => 0.5 * (2 * B[k] + (-A[k] + Cc[k]) * u + (2 * A[k] - 5 * B[k] + 4 * Cc[k] - D[k]) * u2 + (-A[k] + 3 * B[k] - 3 * Cc[k] + D[k]) * u3);
  return [cr(1), cr(2)];
};
const keyAt = (rows: number[][] | undefined, f: number, d: number) => {
  if (!rows?.length) return d; if (f <= rows[0][0]) return rows[0][1]; const L = rows[rows.length - 1]; if (f >= L[0]) return L[1];
  let i = 0; while (rows[i + 1][0] < f) i++; const u = (f - rows[i][0]) / (rows[i + 1][0] - rows[i][0]), e = u * u * (3 - 2 * u);
  return rows[i][1] + (rows[i + 1][1] - rows[i][1]) * e;
};

/** obstacle boxes on the ground plane [x0, x1, z0, z1]: walls, buildings, placed things, the plan's `avoid` */
const obstacles = (C: CreatureSpec): [number, number, number, number][] => {
  const out: [number, number, number, number][] = [...(C.avoid ?? [])];
  for (const b of SOLIDS) out.push([b.min.x, b.max.x, b.min.z, b.max.z]);
  for (const [id, n] of NODES) {
    if (n.dyn || n.box.isEmpty() || id.includes(":") || AUTO[id] || PLAN?.anim?.[id]) continue; // movers are not walls
    const b = n.box.clone().applyMatrix4(n.obj.matrixWorld), s = b.getSize(new THREE.Vector3());
    if (s.y < 0.25 || Math.max(s.x, s.z) > 60) continue; // ground-level slabs and whole sets are not obstacles
    out.push([b.min.x, b.max.x, b.min.z, b.max.z]);
  }
  return out;
};

export const buildTrack = (C: CreatureSpec, S: Spec, N: number, fps: number, camAt: (f: number) => THREE.Vector3): Track => {
  const n = Math.max(1, C.count ?? 1), k = C.scale ?? 1, R = rng(C.seed ?? 7), dt = 1 / fps;
  const flyer = !!S.wings?.fly, swim = S.swim, len = Math.max(S.body.len, S.arch === "swimmer" || S.arch === "serpent" ? S.size * 0.25 : 0);
  const rad = Math.max(S.body.len, S.body.w, S.upright ? S.body.w * 1.6 : 0) * 0.5 * k * (S.arch === "serpent" ? 0.15 : 1) + 0.02 * S.size;
  const spread = C.spread ?? Math.sqrt(n) * rad * 2.6, data = Array.from({ length: n }, () => new Float32Array(N * NCH));
  const home = C.at ?? (C.path ? [C.path[0][1], C.path[0][2]] : [0, 0]);
  // formation slots: a sunflower disc, shuffled; a wander target per member that changes every few seconds
  const slot = Array.from({ length: n }, (_, i) => { const r = spread * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + R() * 0.3; return [r * Math.cos(a), r * Math.sin(a)]; });
  const rnd = Array.from({ length: n }, () => [R(), R(), R(), R()]);
  const P = slot.map((s) => [home[0] + s[0], home[1] + s[1]]), V = slot.map(() => [0, 0]);
  const yaw = slot.map(() => C.yaw ?? (C.path && C.path.length > 1 ? Math.atan2(-(C.path[1][2] - C.path[0][2]), C.path[1][1] - C.path[0][1]) : R() * Math.PI * 2));
  const ph = slot.map((_, i) => rnd[i][0]), air = slot.map(() => (flyer && actAt(C, 0).act === "fly" ? keyAt(C.alt, 0, 3) : 0));
  const ch = slot.map(() => [0, 0, 0, 0, 0]); // head, crouch, roll, look, wing (smoothed)
  const obs = obstacles(C), maxTurn = S.turn * dt;
  let center0: [number, number] | null = null;
  for (let f = 0; f < N; f++) {
    const A = actAt(C, f), act = A.act, anchor = C.path ? pathAt(C.path, f) : home, prev = C.path ? pathAt(C.path, f - 1) : home;
    const pathV = Math.hypot(anchor[0] - prev[0], anchor[1] - prev[1]) * fps;
    if ((act === "scatter" || act === "flee") && !center0) { center0 = [0, 0]; for (const p of P) { center0[0] += p[0] / n; center0[1] += p[1] / n; } }
    const sp = S.speed, run = sp.run ?? sp.gallop ?? sp.walk ?? 1, walk = sp.walk ?? sp.swim ?? sp.slither ?? run * 0.3;
    for (let i = 0; i < n; i++) {
      const p = P[i], v = V[i], r = rnd[i];
      let dx = 0, dz = 0, vmax = walk;
      if (act === "flee" || act === "scatter" || act === "startle") {
        const from = A.from ?? center0!, ax = p[0] - from[0], az = p[1] - from[1], d = Math.hypot(ax, az) || 1;
        const cx = p[0] - center0![0], cz = p[1] - center0![1], dc = Math.hypot(cx, cz) || 1, w = act === "scatter" ? 0.7 : 0.25;
        dx = (ax / d) * (1 - w) + (cx / dc) * w + (r[1] - 0.5) * 0.5; dz = (az / d) * (1 - w) + (cz / dc) * w + (r[2] - 0.5) * 0.5;
        vmax = (A.speed ?? run) * (0.85 + 0.25 * r[3]) * (act === "startle" ? Math.min(1, (f - A.a) / (0.6 * fps)) : 1);
      } else if (!STILL.has(act)) {
        const grazing = /graze|peck|eat|idle|look/.test(act), t = Math.floor((f / fps + r[0] * 7) / (4 + 3 * r[1]));
        const wr = grazing ? spread * 0.35 + rad : rad * 0.5, wa = t * 2.1 + r[2] * 6.28;
        const tx = anchor[0] + slot[i][0] + Math.cos(wa) * wr * r[3], tz = anchor[1] + slot[i][1] + Math.sin(wa) * wr * r[3];
        const ex = tx - p[0], ez = tz - p[1], d = Math.hypot(ex, ez);
        const cruise = LOCO[act] ? (A.speed ?? sp[act] ?? (act === "hop" ? sp.run : walk)) : grazing ? walk * 0.35 : walk;
        vmax = Math.max(pathV * 1.15, Math.min(cruise * 1.3, pathV + d * 0.8));
        if (grazing && ((f / fps + r[1] * 5) % 5) < 2.4 && pathV < 0.05) vmax = 0; // pauses between steps
        const arrive = Math.min(1, d / Math.max(0.3, rad * 1.5));
        dx = (ex / (d || 1)) * arrive; dz = (ez / (d || 1)) * arrive;
        if (d < rad * 0.25 && pathV < 0.05) dx = dz = 0;
      }
      // separation from neighbours (boids); alignment only while fleeing
      for (let j = 0; j < n; j++) if (j !== i) {
        const ox = p[0] - P[j][0], oz = p[1] - P[j][1], d2 = ox * ox + oz * oz, R2 = (3 * rad) ** 2;
        if (d2 < R2 && d2 > 1e-8) { const d = Math.sqrt(d2), w = (3 * rad - d) / (3 * rad); dx += (ox / d) * w * 1.5; dz += (oz / d) * w * 1.5; if (act === "flee") { dx += V[j][0] * 0.02; dz += V[j][1] * 0.02; } }
      }
      for (const [x0, x1, z0, z1] of obs) { // steer round obstacles ahead
        const cx = Math.max(x0, Math.min(x1, p[0])), cz = Math.max(z0, Math.min(z1, p[1])), ox = p[0] - cx, oz = p[1] - cz, d = Math.hypot(ox, oz);
        if (d < rad * 4 && d > 1e-6) { const w = (rad * 4 - d) / (rad * 4); dx += (ox / d) * w * 2; dz += (oz / d) * w * 2; }
      }
      const dl = Math.hypot(dx, dz), want = dl > 1e-4 ? [(dx / dl) * vmax * Math.min(1, dl), (dz / dl) * vmax * Math.min(1, dl)] : [0, 0];
      const acc = (act === "startle" ? 3 : 1) * Math.max(2, run * 1.2) * dt, ax = want[0] - v[0], az = want[1] - v[1], al = Math.hypot(ax, az);
      v[0] += al > acc ? (ax / al) * acc : ax; v[1] += al > acc ? (az / al) * acc : az;
      p[0] += v[0] * dt; p[1] += v[1] * dt;
    }
    // hard constraints: members never inside each other or a solid
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const ox = P[i][0] - P[j][0], oz = P[i][1] - P[j][1], d = Math.hypot(ox, oz), m = 2 * rad;
        if (d < m) { const e = (m - d) / 2 / (d || 1), ux = d ? ox : 1, uz = d ? oz : 0; P[i][0] += ux * e; P[i][1] += uz * e; P[j][0] -= ux * e; P[j][1] -= uz * e; }
      }
      for (const p of P) for (const [x0, x1, z0, z1] of obs) {
        if (p[0] < x0 - rad || p[0] > x1 + rad || p[1] < z0 - rad || p[1] > z1 + rad) continue;
        const m = [p[0] - (x0 - rad), x1 + rad - p[0], p[1] - (z0 - rad), z1 + rad - p[1]], k2 = m.indexOf(Math.min(...m));
        if (k2 === 0) p[0] = x0 - rad; else if (k2 === 1) p[0] = x1 + rad; else if (k2 === 2) p[1] = z0 - rad; else p[1] = z1 + rad;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = P[i], v = V[i], D = data[i], o = f * NCH, q0 = f ? [D[o - NCH + CH.x], D[o - NCH + CH.z]] : p;
      // the speed the legs see is the body's real travel (steering plus the push-outs that keep members apart)
      const s = f ? Math.max(Math.hypot(v[0], v[1]), Math.hypot(p[0] - q0[0], p[1] - q0[1]) * fps) : Math.hypot(v[0], v[1]);
      if (s > 0.05 * Math.max(0.2, S.size)) { // turn toward the move at the species' turn rate (crabs walk sideways)
        let want = Math.atan2(-v[1], v[0]) + (S.sideways ? Math.PI / 2 : 0), dy = want - yaw[i];
        dy = Math.atan2(Math.sin(dy), Math.cos(dy)); want = yaw[i] + Math.max(-maxTurn * 2, Math.min(maxTurn * 2, dy)); yaw[i] = want;
      } else if (A.at && act === "look") { const t = A.at === "camera" ? camAt(f) : new THREE.Vector3(...A.at); const dy = Math.atan2(-(t.z - p[1]), t.x - p[0]) - yaw[i]; yaw[i] += Math.max(-maxTurn, Math.min(maxTurn, Math.atan2(Math.sin(dy), Math.cos(dy)) * 0.15)); }
      const fly = flyer && /fly|glide/.test(act), gi = fly ? { g: act === "glide" ? "glide" : "fly", level: 1 } : swim ? { g: "swim", level: Math.min(1, s / (S.speed.run ?? 2)) } : S.arch === "serpent" ? { g: "slither", level: Math.min(1, s / (S.speed.run ?? 1)) } : gaitFor(S, s, LOCO[act]);
      if (S.legs.length && !fly) ph[i] += (s / strideOf(S, gi.g, Math.max(s, 0.05))) * dt;
      else ph[i] += dt * (fly ? 7 * Math.sqrt(0.3 / Math.max(0.05, S.size)) : S.wave.rate);
      const altT = fly ? keyAt(C.alt, f, 3) * (0.85 + 0.3 * rnd[i][2]) : swim ? keyAt(C.alt, f, S.size * 2) + (rnd[i][1] - 0.5) * spread * 0.3 : 0;
      air[i] += Math.max(-1.5 * dt * Math.max(1, altT), Math.min(2.5 * dt * Math.max(1, altT), altT - air[i]));
      const tgt = [/graze|peck|eat/.test(act) ? 1 : act === "sleep" ? 0.6 : 0, act === "sit" ? 0.7 : act === "lie" || act === "sleep" ? 1 : act === "playdead" ? 1 : 0, act === "playdead" ? 1 : 0, act === "look" ? 1 : 0, fly ? (act === "glide" ? 0.5 : 1) : 0];
      for (let c = 0; c < 5; c++) ch[i][c] += (tgt[c] - ch[i][c]) * Math.min(1, dt * (c === 1 ? 2.5 : 5));
      const gy = groundAt(p[0], p[1]);
      D[o + CH.x] = p[0]; D[o + CH.z] = p[1]; D[o + CH.y] = gy + air[i]; D[o + CH.yaw] = yaw[i]; D[o + CH.spd] = s; D[o + CH.ph] = ph[i]; D[o + CH.lvl] = gi.level;
      D[o + CH.gait] = Math.max(0, GAIT_IDS.indexOf(gi.g)); D[o + CH.air] = air[i]; D[o + CH.vy] = gy;
      D[o + CH.head] = ch[i][0]; D[o + CH.crouch] = ch[i][1]; D[o + CH.roll] = ch[i][2]; D[o + CH.look] = ch[i][3]; D[o + CH.wing] = ch[i][4];
    }
  }
  return { N, n, data, rad };
};
/** a member's channel at frame f, interpolated between frames (angles the short way round) */
export const chan = (T: Track, i: number, c: number, f: number) => {
  const D = T.data[i], f0 = Math.max(0, Math.min(T.N - 1, Math.floor(f))), f1 = Math.min(T.N - 1, f0 + 1), u = Math.max(0, Math.min(1, f - f0));
  const a = D[f0 * NCH + c], b = D[f1 * NCH + c];
  if (c === CH.yaw) { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * u; }
  return a + (b - a) * u;
};
