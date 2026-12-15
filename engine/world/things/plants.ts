// Trees and plants family (set.things): tree (broadleaf), oak, conifer (pine, fir), palm, gum (eucalyptus: pale
// trunk, drooping olive crowns), dead tree, bush, cactus, flower, potted plant, hay bale (round or square), stump,
// crop sheaf. Crowns are lumpy noise blobs, vertex-coloured light on top and dark below, so they read in both looks.
// `height` sets the tree height in metres (each kind has a real default); `seed` varies the shape.
import * as THREE from "three";
import { Builder, ThingSpec, MAT, rod, ball, mesh, place, col, seeded, blob, lathe, box, V3 } from "./kit";

const crown = (g: THREE.Object3D, id: string, p: V3, r: number, light: string, dark: string, R: () => number, s: V3 = [1, 0.8, 1]) =>
  mesh(g, `${id}_leaves`, place(blob(r, 0.22, R() * 10, light, dark, 2), p, [0, R() * 6, 0], s), MAT.leaf("#ffffff"));
/** a trunk that leans and bends a little, as a few tapered rods; returns its top */
const trunk = (g: THREE.Object3D, id: string, H: number, r: number, m: THREE.Material, R: () => number, bend = 0.06): V3 => {
  let p: V3 = [0, -0.05, 0], rr = r;
  for (let k = 0; k < 4; k++) {
    const q: V3 = [p[0] + (R() - 0.5) * bend * H, p[1] + H / 4, p[2] + (R() - 0.5) * bend * H];
    rod(g, `${id}_trunk`, p, q, rr, m, rr * 0.8, 9); ball(g, `${id}_trunk`, rr * 0.8, q, m, [1, 1, 1], 8);
    p = q; rr *= 0.8;
  }
  return p;
};
const broad = (oak: boolean): Builder => (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id + (S.seed ?? "")), H = Number(S.height ?? (oak ? 9 : 7)), bark = MAT.wood(col(S, "bark", "#5e4a38"));
  const top = trunk(g, id, H * 0.6, H * 0.035, bark, R);
  const L = col(S, "leaves", oak ? "#7c9a4c" : "#8aa856"), D = col(S, "shade", oak ? "#3c5228" : "#46602c");
  for (let k = 0; k < (oak ? 9 : 7); k++) {
    const a = R() * Math.PI * 2, d = H * (0.12 + 0.18 * R()), y = top[1] + H * (0.02 + 0.22 * R());
    const p: V3 = [top[0] + Math.cos(a) * d, y, top[2] + Math.sin(a) * d];
    rod(g, `${id}_branch`, [top[0], top[1] - H * 0.08, top[2]], p, H * 0.012, bark, H * 0.007, 6);
    crown(g, id, p, H * (0.16 + 0.08 * R()), L, D, R);
  }
  crown(g, id, [top[0], top[1] + H * 0.25, top[2]], H * 0.24, L, D, R);
  return { obj: g };
};
const conifer: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), H = Number(S.height ?? 11), bark = MAT.wood("#4e3c2e");
  rod(g, `${id}_trunk`, [0, -0.05, 0], [0, H * 0.95, 0], H * 0.025, bark, H * 0.006, 8);
  const L = col(S, "leaves", "#5f7a4a"), D = col(S, "shade", "#26382a");
  for (let k = 0; k < 6; k++) {
    const t = k / 6, r = H * 0.26 * (1 - t * 0.85), y = H * (0.22 + 0.13 * k);
    const geo = new THREE.ConeGeometry(r, H * 0.3, 14, 3), p = geo.attributes.position, c = new Float32Array(p.count * 3), v = new THREE.Vector3(), k0 = new THREE.Color();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.12 * Math.sin(v.x * 9 + k) * Math.cos(v.z * 7 + R()); p.setXYZ(i, v.x * n, v.y - (Math.hypot(v.x, v.z) / r) * 0.15 * H * 0.3, v.z * n); k0.set(D).lerp(new THREE.Color(L), 0.35 + 0.5 * (v.y / (H * 0.3) + 0.5)); c.set([k0.r, k0.g, k0.b], i * 3); }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals();
    mesh(g, `${id}_leaves`, place(geo, [0, y, 0], [0, R() * 6, 0]), MAT.leaf("#ffffff"));
  }
  return { obj: g };
};
const palm: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), H = Number(S.height ?? 8), bark = MAT.wood("#8a765c");
  let p: V3 = [0, -0.05, 0];
  const lean = 0.18 + 0.1 * R();
  for (let k = 0; k < 10; k++) { const t = (k + 1) / 10, q: V3 = [lean * H * t * t, H * t, 0]; rod(g, `${id}_trunk`, p, q, H * 0.03 * (1.15 - 0.3 * t), bark, H * 0.028 * (1.15 - 0.3 * t), 9); p = q; }
  const leaf = MAT.leaf("#ffffff");
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + R() * 0.3, L = H * (0.32 + 0.08 * R()), pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(Math.cos(a) * L * t, 0.25 * L * t - 0.75 * L * t * t, Math.sin(a) * L * t)); }
    const curve = new THREE.CatmullRomCurve3(pts), geo = new THREE.TubeGeometry(curve, 12, 0.05, 3, false);
    geo.scale(1, 0.25, 1);
    const fr = geo.attributes.position, cc = new Float32Array(fr.count * 3).fill(0);
    for (let i = 0; i < fr.count; i++) { const k0 = new THREE.Color(col(S, "leaves", "#6f8f3c")).lerp(new THREE.Color("#33502a"), (i % 7) / 7); cc.set([k0.r, k0.g, k0.b], i * 3); }
    geo.setAttribute("color", new THREE.BufferAttribute(cc, 3));
    mesh(g, `${id}_leaves`, place(geo, p), leaf);
    for (let j = 1; j < 8; j++) { const t = j / 8, c0 = curve.getPoint(t), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)); for (const s of [1, -1]) rod(g, `${id}_leaves`, [p[0] + c0.x, p[1] + c0.y, p[2] + c0.z], [p[0] + c0.x + side.x * s * L * 0.16 * (1 - t * 0.6), p[1] + c0.y - L * 0.1, p[2] + c0.z + side.z * s * L * 0.16 * (1 - t * 0.6)], 0.03, MAT.plain("#5d7d36", 0.8), 0.008, 3); }
  }
  ball(g, `${id}_crown`, H * 0.04, p, bark);
  return { obj: g };
};
const gum: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), H = Number(S.height ?? 14), bark = MAT.paint(col(S, "bark", "#d9d2c2"));
  const top = trunk(g, id, H * 0.55, H * 0.03, bark, R, 0.12);
  for (let k = 0; k < 6; k++) {
    const a = R() * Math.PI * 2, d = H * (0.14 + 0.16 * R()), p: V3 = [top[0] + Math.cos(a) * d, top[1] + H * (0.05 + 0.3 * R()), top[2] + Math.sin(a) * d];
    rod(g, `${id}_branch`, [top[0], top[1] - H * 0.12, top[2]], p, H * 0.012, bark, H * 0.006, 6);
    crown(g, id, p, H * (0.09 + 0.05 * R()), col(S, "leaves", "#8f9a6a"), col(S, "shade", "#4a5236"), R, [1.3, 0.55, 1.3]);
  }
  return { obj: g };
};
const dead: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), H = Number(S.height ?? 6), bark = MAT.wood("#7a6a5a"), top = trunk(g, id, H * 0.6, H * 0.03, bark, R, 0.15);
  for (let k = 0; k < 6; k++) { const a = R() * 6.28, q: V3 = [top[0] + Math.cos(a) * H * 0.3, top[1] + H * 0.25 * R(), top[2] + Math.sin(a) * H * 0.3]; rod(g, `${id}_branch`, [top[0], top[1] - H * 0.1 * R(), top[2]], q, H * 0.012, bark, H * 0.003, 6); }
  return { obj: g };
};
const bush: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), r = Number(S.radius ?? 0.7);
  for (let k = 0; k < 4; k++) crown(g, id, [(R() - 0.5) * r, r * (0.55 + 0.2 * R()), (R() - 0.5) * r], r * (0.55 + 0.25 * R()), col(S, "leaves", "#7d9a50"), col(S, "shade", "#3a4f28"), R);
  return { obj: g };
};
const cactus: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, H = Number(S.height ?? 2.6), m = MAT.plain(col(S, "body", "#5d8044"), 0.65), r = H * 0.09;
  rod(g, `${id}_stem`, [0, -0.05, 0], [0, H - r, 0], r, m, r, 12); ball(g, `${id}_stem`, r, [0, H - r, 0], m);
  for (const [s, y, h] of [[1, 0.35, 0.35], [-1, 0.5, 0.3]] as const) {
    rod(g, `${id}_arm`, [0, H * y, 0], [s * H * 0.22, H * y, 0], r * 0.7, m, r * 0.7, 10);
    rod(g, `${id}_arm`, [s * H * 0.22, H * y, 0], [s * H * 0.22, H * (y + h), 0], r * 0.7, m, r * 0.7, 10); ball(g, `${id}_arm`, r * 0.7, [s * H * 0.22, H * (y + h), 0], m);
  }
  return { obj: g };
};
const flower: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), n = Number(S.n ?? 7), stem = MAT.plain("#4d7a34"), petal = MAT.plain(col(S, "petals", "#e0567a"), 0.6), mid = MAT.plain("#e8c040");
  for (let k = 0; k < n; k++) {
    const x = (R() - 0.5) * 0.4, z = (R() - 0.5) * 0.4, h = 0.3 + 0.25 * R(), tip: V3 = [x + (R() - 0.5) * 0.08, h, z + (R() - 0.5) * 0.08];
    rod(g, `${id}_stem`, [x, 0, z], tip, 0.006, stem);
    for (let p = 0; p < 6; p++) { const a = (p / 6) * Math.PI * 2; ball(g, `${id}_flower`, 0.022, [tip[0] + Math.cos(a) * 0.028, tip[1], tip[2] + Math.sin(a) * 0.028], petal, [1.4, 0.4, 1]); }
    ball(g, `${id}_flower`, 0.016, [tip[0], tip[1] + 0.008, tip[2]], mid);
  }
  return { obj: g };
};
const potted: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), pot = MAT.plaster(col(S, "pot", "#b0623e"));
  lathe(g, `${id}_pot`, [[0.12, 0], [0.16, 0.02], [0.2, 0.26], [0.22, 0.28], [0.22, 0.31], [0.19, 0.31], [0.17, 0.05], [0.001, 0.05]], [0, 0, 0], pot);
  mesh(g, `${id}_soil`, place(new THREE.CylinderGeometry(0.185, 0.185, 0.02, 20), [0, 0.27, 0]), MAT.plain("#3a2a1e", 0.95));
  // the crowns sit low on short stems from the soil (a crown held 10 cm up on nothing reads as floating)
  mesh(g, `${id}_stem`, place(new THREE.CylinderGeometry(0.015, 0.02, 0.16, 8), [0, 0.35, 0]), MAT.plain("#4a3a22", 0.9));
  for (let k = 0; k < 3; k++) { const r = 0.15 + 0.05 * R(); crown(g, `${id}_plant`, [(R() - 0.5) * 0.12, 0.3 + r * 0.75 + 0.05 * R(), (R() - 0.5) * 0.12], r, col(S, "leaves", "#6f9a4a"), "#2f4a22", R); }
  return { obj: g };
};
const hay = (round: boolean): Builder => (S) => {
  const g = new THREE.Group(), id = S.id, m = MAT.wood(col(S, "straw", "#c9ad6a"));
  if (round) mesh(g, `${id}_bale`, place(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 24, 3), [0, 0.75, 0], [Math.PI / 2, 0, 0]), m);
  else box(g, `${id}_bale`, [1.0, 0.45, 0.5], [0, 0.225, 0], m, 0.06);
  return { obj: g };
};
const stump: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, r = Number(S.radius ?? 0.35);
  lathe(g, `${id}_stump`, [[r * 1.4, 0], [r * 1.05, 0.08], [r, 0.3], [r * 0.98, 0.42], [0.001, 0.44]], [0, -0.04, 0], MAT.wood("#6e5844"));
  mesh(g, `${id}_rings`, place(new THREE.CircleGeometry(r * 0.95, 20), [0, 0.405, 0], [-Math.PI / 2, 0, 0]), MAT.wood("#b89a72"));
  return { obj: g };
};
const sheaf: Builder = (S: ThingSpec) => {
  const g = new THREE.Group(), id = S.id, R = seeded(id), stalk = MAT.wood(col(S, "straw", "#d3b26c"));
  for (let k = 0; k < 40; k++) { const a = R() * 6.28, d = 0.12 * Math.sqrt(R()), top: V3 = [Math.cos(a) * d * 2.2, 1.1 + 0.15 * R(), Math.sin(a) * d * 2.2]; rod(g, `${id}_stem`, [Math.cos(a) * d * 1.6, 0, Math.sin(a) * d * 1.6], top, 0.008, stalk, 0.006, 4); ball(g, `${id}_ear`, 0.022, top, stalk, [1, 3, 1], 6); }
  mesh(g, `${id}_tie`, place(new THREE.TorusGeometry(0.13, 0.02, 6, 16), [0, 0.55, 0], [Math.PI / 2, 0, 0]), stalk);
  return { obj: g };
};

export const PLANTS: Record<string, Builder> = {
  tree: broad(false), broadleaf: broad(false), oak: broad(true), conifer, pine: conifer, fir: conifer, palm, gum, eucalyptus: gum, deadtree: dead,
  bush, shrub: bush, cactus, flower, flowers: flower, pottedplant: potted, plant: potted, haybale: hay(true), hay: hay(false), stump, sheaf,
};
