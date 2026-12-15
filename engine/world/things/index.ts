// set.things: one resolver from a noun to a code-built thing (ENGINE.md "Things"). A kind (or an alias from
// config/families.json) picks a family builder: vehicles, buildings, plants, furniture, food, tools, electronics,
// misc; the older helpers are reached by alias (car, truck, boat, ship, train from world/vehicles.ts; desk, chair, pc,
// monitor, laptop, lamp, bed from world/furniture.ts; phone from world/product.ts). Every thing is registered by id
// (plan.anim, cam.frame.on, subjects reach it), seated and overlap-checked (world/seat.ts), and given a flat pad.
// Motion made here: `drive` legs (like set.vehicles), wheels that roll with the distance driven, a body that rocks
// on a rough ride (`bounce` 0..1), propellers and windmill wheels at their rpm. All pure functions of the frame.
import * as THREE from "three";
import FAM from "../../../config/families.json";
import { Builder, ThingSpec } from "./kit";
import { VEHICLES } from "./vehicles2";
import { BUILDINGS } from "./buildings2";
import { PLANTS } from "./plants";
import { SMALL } from "./small";
import { vehicle } from "../vehicles";
import { furniture, RoomItem } from "../furniture";
import { buildProducts } from "../product";
import { register, AUTO, groundAt, poseAt, NODES } from "../registry";
import { placeable } from "../seat";
import { PLAN } from "../../core/plan";
import type { Ease, XZ } from "../keys";

export type { ThingSpec };
const BUILDERS: Record<string, Builder> = { ...VEHICLES, ...BUILDINGS, ...PLANTS, ...SMALL };
const OLD_VEH = new Set(["car", "truck", "boat", "ship", "tug", "loco", "train"]), OLD_FURN = new Set(["desk", "chair", "pc", "monitor", "laptop", "lamp", "bed"]);
const norm = (k: string) => k.toLowerCase().replace(/[_-]+/g, " ").trim();
/** a noun to its kind (alias table, then plural, then the bare word), or null when no family builds it */
export const kindOf = (noun: string): string | null => {
  const A = FAM.aliases as Record<string, string>, n = norm(noun), flat = n.replace(/ /g, "");
  for (const k of [n, flat, n.replace(/s$/, ""), flat.replace(/s$/, "")]) {
    const a = A[k] ?? k;
    if (BUILDERS[a] || OLD_VEH.has(a) || OLD_FURN.has(a) || a === "phone") return a;
  }
  return null;
};
/** the flat pad a thing needs under it (metres, radius) */
export const thingPad = (S: ThingSpec) => {
  const k = kindOf(S.kind) ?? "", s = S.scale ?? 1;
  if (k === "fence") return 0;
  if ((FAM.families.buildings as string[]).includes(k)) return (Array.isArray(S.size) ? Math.max(S.size[0] as number, S.size[1] as number) * 0.75 : 7) * s;
  if ((FAM.families.vehicles as string[]).includes(k)) return 3.5 * s;
  if ((FAM.families.plants as string[]).includes(k)) return 1.2 * s;
  return 0.6 * s;
};

type Live = { id: string; obj: THREE.Object3D; spin: THREE.Object3D[]; rpm: THREE.Object3D[]; body: THREE.Object3D[]; dist: number[] | null };
/** forward distance driven by frame f (signed, along the node's own +x), from the node's pose; built once per page */
const distTable = (id: string, frames: number) => {
  const out = [0];
  let prev = poseAt(id, 0).p.clone();
  for (let f = 1; f <= frames; f++) {
    const q = poseAt(id, f), yaw = q.yaw ?? 0, d = q.p.clone().sub(prev);
    out.push(out[f - 1] + d.x * Math.cos(yaw) - d.z * Math.sin(yaw)); prev = q.p.clone();
  }
  return out;
};

/** build every set.things entry under root; returns the per-frame update */
export const buildThings = (root: THREE.Object3D, list: ThingSpec[], fps: number) => {
  const live: Live[] = [];
  for (const S of list) {
    const kind = kindOf(S.kind), [x, y, z] = S.path?.length ? [S.path[0][0], S.at?.[1] ?? 0, S.path[0][1]] : S.at;
    if (!kind) { console.error(`thing ${S.id}: no procedural kind for "${S.kind}" (engine/resolve.mjs finds a free model or a fal prop)`); continue; }
    const yaw = ((S.yaw ?? 0) * Math.PI) / 180;
    let obj: THREE.Object3D;
    if (OLD_VEH.has(kind)) obj = vehicle(root, { id: S.id, kind, at: [x, y, z], yaw: S.yaw, colors: S.colors, length: S.length as number | undefined, drive: S.drive as never });
    else if (kind === "phone") { buildProducts(root, [{ id: S.id, kind: "phone", at: [x, y, z], yaw: S.yaw, colors: S.colors, ground: S.ground !== false }]); obj = NODES.get(S.id)?.obj ?? new THREE.Group(); }
    else {
      const B = OLD_FURN.has(kind) ? { obj: furniture({ kind, at: [0, 0], color: S.colors?.body } as RoomItem, S.id, fps).obj } : BUILDERS[kind]({ ...S, kind });
      obj = B.obj; obj.name = S.id;
      obj.position.set(x, S.ground === false ? y : groundAt(x, z) + y, z); obj.rotation.y = kind === "fence" ? 0 : yaw; obj.scale.setScalar(S.scale ?? 1);
      root.add(obj); register(S.id, obj);
    }
    const drive = S.drive as { from: XZ; to: XZ; a: number; b: number; ease?: Ease }[] | undefined;
    if (drive?.length && !OLD_VEH.has(kind)) {
      const rows: number[][] = [];
      for (const d of drive) rows.push([d.a, d.from[0], d.from[1]], [d.b, d.to[0], d.to[1]]);
      rows.sort((p, q) => p[0] - q[0]);
      AUTO[S.id] = { keys: rows, axes: "xz", ease: drive[0].ease ?? "linear", face: true, snap: y };
    }
    placeable(obj, S.id, obj.position.y, S.id, S.seat ?? kind !== "fence");
    const L: Live = { id: S.id, obj, spin: [], rpm: [], body: [], dist: null };
    obj.traverse((o) => { if (o.userData.spin) L.spin.push(o); if (o.userData.rpm) L.rpm.push(o); if (o.userData.bounce) L.body.push(o); });
    if (S.spin !== undefined) L.rpm.forEach((o) => (o.userData.rpm = Number(S.spin)));
    if (L.spin.length || L.rpm.length || L.body.length) live.push(L);
  }
  const frames = PLAN?.frames ?? 900;
  return (f: number, rate: number) => {
    for (const L of live) {
      const moves = !!(PLAN?.anim?.[L.id] || AUTO[L.id]);
      if (moves && !L.dist) L.dist = distTable(L.id, frames);
      const i = Math.max(0, Math.min(frames, Math.round(f))), d = L.dist ? L.dist[i] : 0, v = L.dist ? Math.abs(d - L.dist[Math.max(0, i - 1)]) * rate : 0;
      for (const w of L.spin) w.rotation.z = -d / w.userData.spin;
      for (const o of L.rpm) o.rotation.x = (f / rate) * (o.userData.rpm / 60) * Math.PI * 2;
      for (const b of L.body) {
        // a rough ride: smooth noise over the distance driven, scaled by speed (none when parked)
        const k = b.userData.bounce * Math.min(1, v / 6), n = (s: number) => Math.sin(d * s) * 0.6 + Math.sin(d * s * 2.3 + 1.7) * 0.4;
        b.position.y = k * 0.05 * (0.5 + 0.5 * n(1.9)); b.rotation.z = k * 0.025 * n(1.3); b.rotation.x = k * 0.03 * n(1.7);
      }
    }
  };
};
