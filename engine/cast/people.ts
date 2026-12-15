// The cast: bean characters (lit flat cards, drawn ink) placed from plan.cast keys (control point, facing and six
// landmarks per frame). Each stands on its key, crouches as deep as its hips drop, and its drawn hands land on the
// screen spot of the hand targets: the nearest holdable prop within reach (props.hold), else hanging.
import * as THREE from "three";
import type { Expr } from "./face";
import { Pool, Actor, Fx, SU } from "./cards";
import { fxContact, Outfit, SKINS } from "./toon";
import { posed, Arm, Body } from "./pose";
import { PLAN, hh } from "../core/plan";
import { castAt, Person } from "../core/actors";
import { NODES } from "../world/registry";

type P2 = [number, number];
/** plan outfit: colours by part, skin as an index into SKINS or a colour */
const outfitOf = (o: Record<string, string | number>): Outfit => ({ ...(o as unknown as Outfit), skin: typeof o.skin === "number" ? SKINS[o.skin] : (o.skin as string) ?? SKINS[0] });
const CROWN = 975 - 3.5 * 230;           // standing crown (design units) of posed() with a ~115-unit head
const BLOB = "#33354f";
const tier = (d: number): [number, number, number] => (d < 3.2 ? [1500, 2500, 2.5] : d < 6.5 ? [1080, 1800, 1.8] : d < 18 ? [720, 1200, 1.2] : [360, 600, 0.6]);
const blinkAt = (f: number, i: number) => { const k = (f + Math.round(37 * hh(i, 3))) % 97; return k < 2 ? 1 : k < 4 ? 0.5 : 0; };
const q = (v: number, s = 4) => Math.round(v / s) * s;

export class Cast {
  private pool = new Pool();
  private actors: Actor[] = [];
  private blobs: Fx[] = [];
  private reach: (chest: THREE.Vector3, f: number) => THREE.Vector3 | null = () => null;
  constructor(private root: THREE.Object3D) {
    for (let i = 0; i < (PLAN?.cast?.length ?? 0); i++) { this.actors.push(new Actor(root)); this.blobs.push(new Fx(root)); }
  }
  update(f: number, cam: THREE.PerspectiveCamera, light: number, reach: (chest: THREE.Vector3, f: number) => THREE.Vector3 | null) {
    this.reach = reach;
    (PLAN?.cast ?? []).forEach((c, i) => {
      const a = this.actors[i], b = this.blobs[i], p = castAt(c.id, f);
      a.mesh.visible = b.mesh.visible = !!p;
      if (!p) return;
      this.place(a, b, p, i, f, cam, light, outfitOf(c.outfit), c.seed ?? 3 + 2 * i, c.hold, c.hand, ((c.face ?? []).find(([x, y]) => f >= x && f < y)?.[2] ?? "neutral") as Expr);
    });
    this.pool.flush();
    this.actors.forEach((a) => a.bind()); this.blobs.forEach((b) => b.bind());
  }
  private place(a: Actor, b: Fx, p: Person, i: number, f: number, cam: THREE.PerspectiveCamera, light: number, o: Outfit, seed: number, hold?: string, hand?: string, expr: Expr = "neutral") {
    const base = new THREE.Vector3(p.pos[0], Math.min(p.lf[1], p.rf[1], p.pos[1] + 0.3) - 0.07, p.pos[2]);
    base.y = Math.max(base.y, p.pos[1] - 0.02);
    const yaw = Math.atan2(cam.position.x - base.x, cam.position.z - base.z);
    const n = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), R = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    // size the card so the bean's crown meets the man's head top
    const s = THREE.MathUtils.clamp((p.head[1] + 0.12 - base.y) / ((975 - CROWN) * SU) / Math.max(0.6, 1 - 0.25 * this.squat(p, base)), 0.85, 1.15);
    const toCard = (h: [number, number, number]): { pt: P2; front: boolean } => {
      const H = new THREE.Vector3(...h), d = H.clone().sub(cam.position);
      const t = base.clone().sub(cam.position).dot(n) / d.dot(n);
      const P = cam.position.clone().addScaledVector(d, t).sub(base);
      return { pt: [q(300 + P.dot(R) / (SU * s)), q(975 - P.y / (SU * s))], front: H.clone().sub(base).dot(n) > -0.05 };
    };
    // hands: on the nearest holdable thing within reach of the chest (v6's hand bones did not export cleanly), else hanging
    const chest = new THREE.Vector3(p.hips[0], p.hips[1] + 0.32, p.hips[2]);
    // a held node (plan.cast[i].hold: a harness handle, a lead) takes one hand, the near one unless `hand` says
    const held = hold ? NODES.get(hold)?.obj.getWorldPosition(new THREE.Vector3()) ?? null : null;
    const one = held && held.distanceTo(chest) < 1.1 ? held : null, tgt = hold ? null : this.reach(chest, f);
    const side = hand === "left" ? -1 : hand === "right" ? 1 : one ? Math.sign(one.clone().sub(chest).dot(R)) || 1 : 0;
    const hw = (k: number): [number, number, number] => one && k === side ? [one.x, one.y, one.z] : tgt ? [tgt.x + R.x * 0.2 * k, tgt.y, tgt.z + R.z * 0.2 * k] : [chest.x + R.x * 0.24 * k, p.hips[1] - 0.12, chest.z + R.z * 0.24 * k];
    const hands = [toCard(hw(-1)), toCard(hw(1))].sort((x, y) => x.pt[0] - y.pt[0]);
    const squat = q(this.squat(p, base), 0.1);
    const fw = p.fwd[0] * R.x + p.fwd[1] * R.z, facing = (Math.abs(fw) > 0.45 ? Math.sign(fw) : 0) as -1 | 0 | 1;
    const lid = blinkAt(f, i);
    const arms = (bd: Body): Arm[] => hands.map((h, k) => {
      const side = k ? 1 : -1, S = bd.sh(side), H = h.pt;
      const E: P2 = [(S[0] + H[0]) / 2 + side * 0.18 * bd.W, (S[1] + H[1]) / 2 + 0.16 * bd.HH];
      return { pts: [S, E, H] as [P2, P2, P2], front: h.front };
    });
    const key = `civ|${i}|${expr}|${squat}|${facing}|${lid}|${light}|${hands.map((h) => h.pt.join(",") + (h.front ? "f" : "b")).join("|")}`;
    const d = cam.position.distanceTo(base) / s, [tw, th, k] = tier(d);
    a.r = this.pool.req(key, tw, th, k, (pen) => posed(pen, o, { expr, blink: lid, light, seed, facing, squat, arms }));
    a.mesh.visible = true; a.mesh.position.copy(base); a.mesh.rotation.set(0, yaw, 0); a.mesh.scale.setScalar(s);
    b.r = this.pool.req(`blob|contact|${BLOB}`, 128, 128, 1, (pen) => fxContact(pen, BLOB));
    b.use(false); b.mesh.position.set(base.x, base.y + 0.02, base.z); b.mesh.rotation.set(-Math.PI / 2, 0, 0); b.mesh.scale.set(0.75, 0.55, 1);
  }
  /** 0 standing .. 1 deep crouch, from how far the hips dropped below a standing man's (~0.98 m) */
  private squat(p: Person, base: THREE.Vector3) { return THREE.MathUtils.clamp((0.98 - (p.hips[1] - base.y)) / 0.4, 0, 1); }
}
