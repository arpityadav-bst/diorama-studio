// Buildings family (set.things): house, farmhouse (weatherboard with a veranda), barn, shed (lean-to), silo, hut,
// tent, water tank on a timber stand, windmill (lattice tower of angle iron, an 18-blade wheel that turns, a tail
// vane) and fence (a line along `path`, posts and wires or rails). Real sizes in metres, the door side faces +x.
// `size` [w, d, h] overrides the footprint and wall height where it makes sense.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Builder, ThingSpec, MAT, box, rod, ball, lathe, mesh, place, col, V3 } from "./kit";
import { groundAt } from "../registry";

const sizeOf = (S: ThingSpec, d: V3): V3 => (Array.isArray(S.size) && S.size.length === 3 ? (S.size as V3) : d);
/** gable ends (triangles) and two roof panels over a w x d box of wall height h, ridge along z, pitch in radians */
const gable = (g: THREE.Object3D, id: string, w: number, d: number, h: number, pitch: number, wall: THREE.Material, roof: THREE.Material, over = 0.35) => {
  const rise = (w / 2) * Math.tan(pitch), s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, rise); s.lineTo(-w / 2, 0);
  for (const z of [d / 2 - 0.08, -d / 2]) mesh(g, `${id}_gable`, place(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }), [0, h, z]), wall);
  const L = Math.hypot(w / 2 + over, (w / 2 + over) * Math.tan(pitch));
  for (const sd of [1, -1]) box(g, `${id}_roof`, [L, 0.07, d + 2 * over * 0.6], [sd * (w / 4 + over / 2), h + rise / 2 - over * Math.tan(pitch) / 2 + 0.05, 0], roof, 0.02, [0, 0, -sd * pitch]);
  box(g, `${id}_ridge`, [0.14, 0.1, d + 0.5], [0, h + rise + 0.04, 0], roof, 0.03);
  return rise;
};
/** a window (frame, glass, sill) on the wall whose outward normal is +x (side 1) or -x (-1), or +z / -z (axis z) */
const win = (g: THREE.Object3D, id: string, p: V3, ww: number, wh: number, axis: "x" | "z", sgn: number, frame: THREE.Material) => {
  const t: V3 = axis === "x" ? [0.06, wh, ww] : [ww, wh, 0.06], o = (v: V3, k: number): V3 => axis === "x" ? [v[0] + sgn * k, v[1], v[2]] : [v[0], v[1], v[2] + sgn * k];
  box(g, `${id}_glass`, axis === "x" ? [0.03, wh - 0.06, ww - 0.06] : [ww - 0.06, wh - 0.06, 0.03], o(p, 0.02), MAT.glass(), 0);
  for (const dy of [-1, 1]) box(g, `${id}_frame`, axis === "x" ? [0.08, 0.06, ww] : [ww, 0.06, 0.08], o([p[0], p[1] + (dy * wh) / 2, p[2]], 0.03), frame, 0.01);
  for (const dx of [-1, 0, 1]) box(g, `${id}_frame`, axis === "x" ? [0.08, wh, 0.05] : [0.05, wh, 0.08], o(axis === "x" ? [p[0], p[1], p[2] + (dx * ww) / 2] : [p[0] + (dx * ww) / 2, p[1], p[2]], 0.03), frame, 0.01);
  box(g, `${id}_sill`, axis === "x" ? [0.14, 0.05, ww + 0.12] : [ww + 0.12, 0.05, 0.14], o([p[0], p[1] - wh / 2 - 0.04, p[2]], 0.05), frame, 0.01);
};
const walls = (g: THREE.Object3D, id: string, w: number, d: number, h: number, m: THREE.Material) => box(g, `${id}_walls`, [w, h, d], [0, h / 2, 0], m, 0.03);

const house = (farm: boolean): Builder => (S) => {
  const g = new THREE.Group(), id = S.id, [w, d, h] = sizeOf(S, farm ? [8, 11, 3.0] : [7, 9, 2.8]);
  const wall = farm ? MAT.wood(col(S, "walls", "#d9cdb0")) : MAT.plaster(col(S, "walls", "#e3d6bd")), trim = MAT.paint(col(S, "trim", farm ? "#56664a" : "#f2ede2"));
  const roof = farm ? MAT.corr() : MAT.roof(col(S, "roof", "#8a5546"));
  box(g, `${id}_stumps`, [w + 0.1, 0.4, d + 0.1], [0, 0.2, 0], MAT.stone(), 0.02);
  box(g, `${id}_walls`, [w, h, d], [0, 0.4 + h / 2, 0], wall, 0.03);
  if (farm) for (let k = 1; k < 12; k++) for (const sd of [1, -1]) box(g, `${id}_board`, [0.02, 0.03, d], [sd * (w / 2 + 0.01), 0.4 + (k * (h - 0.4)) / 12, 0], wall, 0.005);
  gable(g, id, w, d, h + 0.4, farm ? 0.42 : 0.6, wall, roof);
  box(g, `${id}_door`, [0.08, 2.05, 0.95], [w / 2 + 0.02, 1.43, 0], MAT.paint(col(S, "door", farm ? "#4f5e44" : "#6b3a2a")), 0.02);
  ball(g, `${id}_knob`, 0.035, [w / 2 + 0.08, 1.4, 0.35], MAT.steel());
  for (const z of [-d / 3, d / 3]) win(g, id, [w / 2, 1.9, z], 1.1, 1.2, "x", 1, trim);
  for (const x of [-w / 4, w / 4]) for (const sz of [1, -1]) win(g, id, [x, 1.9, sz * d / 2], 1.0, 1.15, "z", sz, trim);
  box(g, `${id}_chimney`, [0.7, 2.2, 0.7], [-w / 4, h + 0.9, -d / 3], MAT.stone(), 0.03);
  if (farm) { // veranda along the door side: deck, posts, lean-to roof, balusters
    const vd = 2.4;
    box(g, `${id}_deck`, [vd, 0.12, d], [w / 2 + vd / 2, 0.4, 0], MAT.wood("#9a8a74"), 0.01);
    for (let k = 0; k <= 5; k++) { const z = -d / 2 + 0.15 + (k * (d - 0.3)) / 5; rod(g, `${id}_post`, [w / 2 + vd - 0.12, 0.46, z], [w / 2 + vd - 0.12, h + 0.15, z], 0.06, trim, 0.06, 8); }
    box(g, `${id}_veranda_roof`, [vd + 0.4, 0.06, d + 0.4], [w / 2 + vd / 2 + 0.1, h + 0.25, 0], MAT.corr(), 0.01, [0, 0, -0.18]);
    box(g, `${id}_rail`, [0.08, 0.06, d - 0.3], [w / 2 + vd - 0.12, 1.25, 0], trim, 0.01);
    for (let k = 0; k < 28; k++) { const z = -d / 2 + 0.3 + (k * (d - 0.6)) / 27; if (Math.abs(z) < 0.7) continue; rod(g, `${id}_baluster`, [w / 2 + vd - 0.12, 0.46, z], [w / 2 + vd - 0.12, 1.22, z], 0.018, trim, 0.018, 6); }
    box(g, `${id}_steps`, [0.9, 0.2, 1.2], [w / 2 + vd + 0.4, 0.1, 0], MAT.wood("#8c7a62"), 0.01);
  }
  return { obj: g };
};

const barn: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, [w, d, h] = sizeOf(S, [10, 14, 4.5]), wall = MAT.wood(col(S, "walls", "#9a3b2c")), trim = MAT.paint(col(S, "trim", "#ece4d2"));
  walls(g, id, w, d, h, wall);
  for (let k = -12; k <= 12; k++) for (const sd of [1, -1]) box(g, `${id}_batten`, [0.04, h, 0.05], [sd * (w / 2 + 0.02), h / 2, (k * d) / 26], wall, 0.01);
  gable(g, id, w, d, h, 0.62, wall, MAT.corr());
  for (const sz of [1, -1]) {
    box(g, `${id}_bigdoor`, [3.4, 3.6, 0.08], [0, 1.8, sz * (d / 2 + 0.04)], wall, 0.02);
    rod(g, `${id}_brace`, [-1.6, 0.1, sz * (d / 2 + 0.1)], [1.6, 3.5, sz * (d / 2 + 0.1)], 0.05, trim, 0.05, 6);
    rod(g, `${id}_brace`, [1.6, 0.1, sz * (d / 2 + 0.1)], [-1.6, 3.5, sz * (d / 2 + 0.1)], 0.05, trim, 0.05, 6);
    box(g, `${id}_loft`, [1.4, 1.2, 0.08], [0, h + 1.0, sz * (d / 2 + 0.04)], trim, 0.02);
  }
  return { obj: g };
};

const shed: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, [w, d, h] = sizeOf(S, [5, 8, 3]), iron = MAT.corr(), wood = MAT.wood("#7e6a52");
  box(g, `${id}_back`, [0.06, h * 0.75, d], [-w / 2, (h * 0.75) / 2, 0], iron, 0.01);
  for (const sz of [1, -1]) box(g, `${id}_end`, [w, h * 0.75, 0.06], [0, (h * 0.75) / 2, sz * d / 2], iron, 0.01);
  for (const z of [-d / 2, 0, d / 2]) rod(g, `${id}_post`, [w / 2, 0, z], [w / 2, h, z], 0.07, wood, 0.07, 8);
  box(g, `${id}_roof`, [Math.hypot(w + 0.6, h * 0.25), 0.06, d + 0.5], [0.05, h * 0.875, 0], iron, 0.01, [0, 0, Math.atan2(h * 0.25, w)]);
  return { obj: g };
};

const silo: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, r = Number(S.radius ?? 3), h = Number(S.height ?? 12);
  mesh(g, `${id}_body`, place(new THREE.CylinderGeometry(r, r, h, 40, 1), [0, h / 2, 0]), MAT.corr());
  for (let k = 1; k < 6; k++) mesh(g, `${id}_hoop`, place(new THREE.TorusGeometry(r + 0.02, 0.04, 6, 40), [0, (k * h) / 6, 0], [Math.PI / 2, 0, 0]), MAT.galv());
  mesh(g, `${id}_cap`, place(new THREE.ConeGeometry(r * 1.05, r * 0.7, 40), [0, h + r * 0.35, 0]), MAT.galv());
  for (let k = 0; k < 24; k++) rod(g, `${id}_ladder`, [r + 0.12, 0.3 + k * 0.45, -0.22], [r + 0.12, 0.3 + k * 0.45, 0.22], 0.015, MAT.steel());
  return { obj: g };
};

const hut: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, r = Number(S.radius ?? 2.2);
  mesh(g, `${id}_wall`, place(new THREE.CylinderGeometry(r, r * 1.04, 2.0, 28), [0, 1.0, 0]), MAT.plaster(col(S, "walls", "#b99a72")));
  mesh(g, `${id}_thatch`, place(new THREE.ConeGeometry(r * 1.35, 2.1, 28, 3), [0, 3.0, 0]), MAT.fabric(col(S, "roof", "#b8a36a")));
  box(g, `${id}_door`, [0.1, 1.6, 0.85], [r - 0.02, 0.8, 0], MAT.wood("#5e4630"), 0.02);
  return { obj: g };
};

const tent: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, [w, d, h] = sizeOf(S, [2.4, 3.2, 1.8]), cloth = MAT.fabric(col(S, "cloth", "#a89a6c"));
  const a = Math.atan2(h, w / 2), L = Math.hypot(w / 2, h);
  for (const sd of [1, -1]) box(g, `${id}_cloth`, [L, 0.03, d], [(sd * w) / 4, h / 2, 0], cloth, 0.01, [0, 0, sd > 0 ? -a : a]);
  for (const z of [-d / 2, d / 2]) rod(g, `${id}_pole`, [0, 0, z], [0, h + 0.15, z], 0.025, MAT.wood("#6a5038"));
  return { obj: g };
};

const tank: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, r = Number(S.radius ?? 1.6), th = Number(S.height ?? 2.4), stand = Number(S.stand ?? 2.6), wood = MAT.wood("#7e6a52");
  for (const [x, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) rod(g, `${id}_leg`, [x * r * 0.8, 0, z * r * 0.8], [x * r * 0.7, stand, z * r * 0.7], 0.11, wood, 0.11, 8);
  for (const [a, b] of [[[1, 1], [-1, -1]], [[1, -1], [-1, 1]]]) rod(g, `${id}_brace`, [a[0] * r * 0.78, 0.3, a[1] * r * 0.78], [b[0] * r * 0.72, stand - 0.3, b[1] * r * 0.72], 0.05, wood, 0.05, 6);
  box(g, `${id}_platform`, [2.2 * r, 0.16, 2.2 * r], [0, stand + 0.08, 0], wood, 0.02);
  mesh(g, `${id}_body`, place(new THREE.CylinderGeometry(r, r, th, 40), [0, stand + 0.16 + th / 2, 0]), MAT.corr());
  mesh(g, `${id}_lid`, place(new THREE.ConeGeometry(r * 1.03, 0.45, 40), [0, stand + 0.16 + th + 0.22, 0]), MAT.galv());
  rod(g, `${id}_tap`, [r, stand + 0.4, 0], [r + 0.25, stand + 0.3, 0], 0.03, MAT.steel());
  return { obj: g };
};

/** the windmill: a lattice tower (merged angle-iron bars), the head, an 18-blade wheel on +x that turns, a tail vane */
const windmill: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, H = Number(S.height ?? 9), b0 = 1.25, t0 = 0.24, bars: THREE.BufferGeometry[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { const dv = b.clone().sub(a); bars.push(new THREE.BoxGeometry(w, dv.length(), w).applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize()), new THREE.Vector3(1, 1, 1)))); };
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]], R = (y: number) => b0 + (t0 - b0) * (y / H);
  for (const [sx, sz] of C) bar(new THREE.Vector3(sx * b0, -0.2, sz * b0), new THREE.Vector3(sx * t0, H, sz * t0), 0.07);
  const lv = [0.4, 1.9, 3.5, 5.0, 6.4, 7.7, 8.9].map((y) => (y * H) / 9);
  lv.forEach((y, i) => C.forEach(([ax, az], k) => {
    const [bx, bz] = C[(k + 1) % 4], r = R(y);
    bar(new THREE.Vector3(ax * r, y, az * r), new THREE.Vector3(bx * r, y, bz * r), 0.045);
    if (i < lv.length - 1) { const y2 = lv[i + 1], r2 = R(y2); bar(new THREE.Vector3(ax * r, y, az * r), new THREE.Vector3(bx * r2, y2, bz * r2), 0.03); bar(new THREE.Vector3(bx * r, y, bz * r), new THREE.Vector3(ax * r2, y2, az * r2), 0.03); }
  }));
  mesh(g, `${id}_tower`, mergeGeometries(bars.map((x) => x.toNonIndexed()))!, MAT.galv());
  box(g, `${id}_head`, [0.9, 0.45, 0.4], [0.15, H + 0.3, 0], MAT.galv(), 0.06);
  rod(g, `${id}_tailboom`, [-0.2, H + 0.35, 0], [-2.4, H + 0.45, 0], 0.035, MAT.galv());
  box(g, `${id}_vane`, [1.3, 0.9, 0.03], [-2.4, H + 0.55, 0], MAT.paint(col(S, "vane", "#a3402c")), 0.01);
  const wheelG = new THREE.Group(); wheelG.name = `${id}_fan`; wheelG.userData.rpm = Number(S.spin ?? 18); wheelG.position.set(0.72, H + 0.3, 0);
  const bladeM = MAT.galv();
  for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; box(wheelG, `${id}_blade`, [0.02, 1.4, 0.26], [0, 1.15, 0], bladeM, 0.005, [0.5, 0, 0]).geometry.rotateX(a); }
  for (const rr of [0.5, 1.85]) mesh(wheelG, `${id}_ring`, place(new THREE.TorusGeometry(rr, 0.025, 6, 48), [0, 0, 0], [0, Math.PI / 2, 0]), MAT.galv());
  ball(wheelG, `${id}_hub`, 0.14, [0.05, 0, 0], MAT.steel());
  g.add(wheelG);
  return { obj: g, parts: [wheelG] };
};

/** a fence along S.path (world [x, z]), posts every `step` m, wires (default) or rails (style "rail") */
const fence: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, P = S.path ?? [[S.at[0], S.at[2]], [S.at[0] + 10, S.at[2]]], step = Number(S.step ?? 2.6), rail = S.style === "rail";
  const [x0, z0] = P[0], y0 = groundAt(x0, z0), wood = MAT.wood(col(S, "posts", "#6f5a44")), wire = MAT.steel();
  const pts: V3[] = [];
  for (let i = 1; i < P.length; i++) {
    const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; pts.push([x - x0, groundAt(x, z) - y0, z - z0]); }
  }
  for (const [x, y, z] of pts) rod(g, `${id}_post`, [x, y - 0.1, z], [x, y + 1.2, z], rail ? 0.06 : 0.045, wood, rail ? 0.06 : 0.04, 7);
  for (let i = 1; i < pts.length; i++) for (const h of rail ? [0.45, 0.95] : [0.35, 0.65, 0.95]) {
    const A = pts[i - 1], B = pts[i];
    rod(g, `${id}_${rail ? "rail" : "wire"}`, [A[0], A[1] + h, A[2]], [B[0], B[1] + h - (rail ? 0 : 0.03), B[2]], rail ? 0.035 : 0.004, rail ? wood : wire, undefined, rail ? 6 : 4);
  }
  return { obj: g };
};

/** a shop (cafe, bakery, store): flat-roofed two storeys, a glazed shopfront with a door, a striped awning, a fascia
 *  sign board (colours.sign; decal text goes on the `<id>_sign` node), upstairs windows and a parapet */
const shop: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, [w, d, h] = sizeOf(S, [6, 9, 6.4]), wall = MAT.plaster(col(S, "walls", "#e8d2b0")), trim = MAT.paint(col(S, "trim", "#2f4a3e"));
  walls(g, id, w, d, h, wall);
  box(g, `${id}_parapet`, [w + 0.2, 0.5, d + 0.2], [0, h + 0.25, 0], MAT.paint(col(S, "trim", "#2f4a3e")), 0.03);
  box(g, `${id}_plinth`, [0.1, 0.45, d - 0.6], [w / 2 + 0.04, 0.22, 0], trim, 0.02);
  box(g, `${id}_front_glass`, [0.04, 2.1, d - 2.6], [w / 2 + 0.03, 1.5, -0.9], MAT.glass(), 0);
  for (const z of [-d / 2 + 0.3, -0.9 - (d - 2.6) / 2, -0.9 + (d - 2.6) / 2, d / 2 - 0.3]) box(g, `${id}_mullion`, [0.12, 2.6, 0.14], [w / 2 + 0.06, 1.75, z], trim, 0.02);
  box(g, `${id}_transom`, [0.12, 0.12, d - 0.4], [w / 2 + 0.06, 2.6, 0], trim, 0.02);
  box(g, `${id}_door`, [0.08, 2.2, 1.0], [w / 2 + 0.04, 1.1, d / 2 - 1.05], MAT.paint(col(S, "door", "#2f4a3e")), 0.02);
  box(g, `${id}_door_glass`, [0.03, 1.2, 0.6], [w / 2 + 0.09, 1.45, d / 2 - 1.05], MAT.glass(), 0);
  box(g, `${id}_sign`, [0.12, 0.7, d - 0.4], [w / 2 + 0.08, 3.15, 0], MAT.paint(col(S, "sign", "#c8a24a")), 0.03);
  const stripes = 9, aw = d - 0.4, aL = 1.4; // the awning: alternating stripes sloping out over the pavement
  for (let k = 0; k < stripes; k++) box(g, `${id}_awning`, [aL, 0.04, aw / stripes], [w / 2 + aL / 2 + 0.05, 2.85, -aw / 2 + (k + 0.5) * (aw / stripes)], MAT.paint(k % 2 ? "#f1eadc" : col(S, "awning", "#b8463a")), 0.005, [0, 0, -0.32]);
  for (let k = 0; k < stripes; k++) box(g, `${id}_valance`, [0.03, 0.22, aw / stripes - 0.01], [w / 2 + aL * 0.95 + 0.05, 2.47, -aw / 2 + (k + 0.5) * (aw / stripes)], MAT.paint(k % 2 ? "#f1eadc" : col(S, "awning", "#b8463a")), 0.005);
  for (const z of [-d / 3, 0, d / 3]) win(g, id, [w / 2, 4.6, z], 1.0, 1.3, "x", 1, trim);
  return { obj: g };
};

export const BUILDINGS: Record<string, Builder> = { house: house(false), farmhouse: house(true), homestead: house(true), barn, shed, silo, hut, tent, tank, watertank: tank, windmill, fence, shop, cafe: shop, store: shop, bakery: shop };
