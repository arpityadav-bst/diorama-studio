// Diorama materials for the procedural world, by name, so every helper (canals, towns, vehicles, re-surfaced
// models) matches the look: muted tints with CC0 scan detail box-projected (looks/diorama/pmats triMat), painted
// metal with light wear, plaster, roof tiles, timber, asphalt. surface("concrete", "#c9c2b2") or a plain colour.
import * as THREE from "three";
import { triMat, plain } from "../looks/diorama/pmats";

const KINDS: Record<string, [scan: string, tint: string, opts: Record<string, number>]> = {
  concrete: ["plastered_stone_wall", "#c4bdae", { scale: 1.3, detail: 0.7 }],
  stone: ["stacked_stone_wall", "#b3a58f", { scale: 1.4 }],
  metal: ["PaintedMetal004", "#56625c", { scale: 1.6, detail: 0.6, rough: 0.6 }],
  rust: ["green_metal_rust", "#6b6a5a", { scale: 1.2, detail: 0.7, rough: 0.7 }],
  paint: ["PaintedMetal004", "#b8443a", { scale: 2.0, detail: 0.35, rough: 0.55 }],
  plaster: ["PaintedPlaster017", "#d3c6ad", { scale: 0.6, detail: 0.45 }],
  roof: ["rock_wall_08", "#8a5546", { scale: 1.4 }],
  wood: ["Planks037A", "#9a7a58", { scale: 1.3 }],
  rubber: ["Rubber004", "#3c3a37", { scale: 2.0 }],
  asphalt: ["brown_mud_dry", "#6d6a64", { scale: 0.8, detail: 0.4 }],
  dirt: ["brown_mud_dry", "#9c8462", { scale: 0.9, detail: 0.6 }],
  cobble: ["cobblestone_floor_08", "#b5aa96", { scale: 0.9 }],
  fabric: ["Fabric026", "#8c97a3", { scale: 2.5 }],
};
/** a world material: a kind from the table above, tinted (tint overrides the kind's own), or "plain:<colour>" */
export const surface = (kind: string, tint?: string, extra: Record<string, unknown> = {}): THREE.Material => {
  if (kind.startsWith("plain:")) return plain(kind.slice(6), extra);
  if (kind.startsWith("#")) return plain(kind, extra);
  const k = KINDS[kind] ?? KINDS.paint;
  return triMat(k[0], tint ?? k[1], { ...k[2], ...extra });
};
export const KIND_NAMES = Object.keys(KINDS);

const UP = new THREE.Vector3(0, 1, 0);
/** a box mesh: size (x along the yaw direction, y up, z across), its base centre at p, turned by yaw */
export const boxAt = (name: string, size: [number, number, number], p: [number, number, number], yaw: number, mat: THREE.Material, bevel = 0) => {
  const g = bevel > 0 ? roundedBox(size[0], size[1], size[2], bevel) : new THREE.BoxGeometry(size[0], size[1], size[2]);
  g.translate(0, size[1] / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.name = name; m.position.set(...p); m.quaternion.setFromAxisAngle(UP, yaw); m.castShadow = true; m.receiveShadow = true;
  return m;
};
/** a box with softly bevelled edges (models look made, not blocked out) */
export const roundedBox = (w: number, h: number, d: number, r: number) => {
  const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3);
  const s = new THREE.Shape(), x = w / 2 - rr, y = h / 2 - rr;
  s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -y); s.lineTo(w / 2, y); s.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  s.lineTo(-x, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, y); s.lineTo(-w / 2, -y); s.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-3, d - 2 * rr), bevelEnabled: true, bevelSize: rr, bevelOffset: -rr, bevelThickness: rr, bevelSegments: 2, curveSegments: 3 }); // bevelOffset -rr: the bevel ends at the outline, so the box is w x h x d (it used to grow by 2r)
  g.translate(0, 0, -(d - 2 * rr) / 2);
  return g;
};
