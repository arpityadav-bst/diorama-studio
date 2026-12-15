// Simple vehicles and boats from parameters (set.vehicles), built in the diorama materials and registered by id, so
// plan.anim can move them (a ship with float: 0 rides the water level; a locomotive with snap: 0 rides the ground or
// a wall top). Forward is +x, the origin is the waterline (boats) or the ground contact (land vehicles).
//   { id, kind: "ship" | "boat" | "tug" | "loco" | "car" | "truck" | "train", at: [x, y, z], yaw (deg), length,
//     beam, colors: { hull, bottom, deck, house, funnel, body, cab }, cargo: [rows, cols, tiers], cars }
import * as THREE from "three";
import { VehicleSpec, rand, SCALE } from "./keys";
import { register, AUTO } from "./registry";
import { surface, boxAt } from "./mats";

const CONT = ["#b5533f", "#3f6f8f", "#c9963d", "#4f7a55", "#8a5a7a", "#d3cbbb", "#5d6f7d", "#a8703e"];
const hullShape = (L: number, B: number, bow = 0.9) => {
  const s = new THREE.Shape(), x0 = -L / 2, xb = L / 2 - B * bow, r = B * 0.22;
  s.moveTo(x0 + r, -B / 2); s.lineTo(xb, -B / 2); s.quadraticCurveTo(L / 2 - B * 0.15, -B / 2, L / 2, 0); s.quadraticCurveTo(L / 2 - B * 0.15, B / 2, xb, B / 2);
  s.lineTo(x0 + r, B / 2); s.quadraticCurveTo(x0, B / 2, x0, B / 2 - r); s.lineTo(x0, -B / 2 + r); s.quadraticCurveTo(x0, -B / 2, x0 + r, -B / 2);
  return s;
};
const slab = (s: THREE.Shape, y0: number, y1: number, mat: THREE.Material, name: string, bevel = 0.01) => {
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-3, y1 - y0 - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2).translate(0, y0 + bevel, 0);
  const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true;
  return m;
};
const wheels = (g: THREE.Group, L: number, B: number, r: number, n: number, name: string) => {
  const geo = new THREE.CylinderGeometry(r, r, B * 0.18, 14).rotateX(Math.PI / 2), mat = surface("rubber");
  for (let i = 0; i < n; i++) for (const s of [1, -1]) { const w = new THREE.Mesh(geo, mat); w.position.set(-L * 0.35 + (L * 0.7 * i) / Math.max(1, n - 1), r, s * (B / 2 - B * 0.06)); w.castShadow = true; w.name = `${name}_wheel`; g.add(w); }
};

const ship = (g: THREE.Group, V: VehicleSpec, tug = false) => {
  const L = V.length ?? (tug ? 0.6 : 2.4) * SCALE.fac, B = V.beam ?? L * (tug ? 0.34 : 0.15), C = V.colors ?? {}, fb = L * (tug ? 0.08 : 0.05), dr = L * 0.035, id = V.id;
  const s = hullShape(L, B, tug ? 0.6 : 0.9);
  g.add(slab(s, -dr, 0.012, surface("paint", C.bottom ?? "#9c3b30"), `${id}_hull_low`));
  g.add(slab(s, 0.012, fb, surface("paint", C.hull ?? "#2f3d4a"), `${id}_hull`));
  const inner = hullShape(L * 0.97, B * 0.9, tug ? 0.6 : 0.9);
  g.add(slab(inner, fb - 0.004, fb + 0.006, surface("wood", C.deck ?? "#8c7d68"), `${id}_deck`, 0));
  const hx = tug ? -L * 0.05 : -L * 0.38, hw = tug ? L * 0.3 : L * 0.11, hh = tug ? fb * 2 : B * 0.95, white = surface("paint", C.house ?? "#ece8de");
  g.add(boxAt(`${id}_house`, [hw, hh, B * (tug ? 0.6 : 0.86)], [hx, fb, 0], 0, white, 0.006));
  g.add(boxAt(`${id}_bridge`, [hw * 1.05, hh * 0.22, B * (tug ? 0.66 : 1.04)], [hx, fb + hh, 0], 0, white, 0.004));
  g.add(boxAt(`${id}_glass`, [hw * 1.07, hh * 0.1, B * (tug ? 0.68 : 1.0)], [hx, fb + hh * 1.07, 0], 0, surface("plain:#2f3a44", undefined, { rough: 0.2 })));
  g.add(boxAt(`${id}_funnel`, [hw * 0.45, hh * 0.55, B * 0.22], [hx - hw * 0.25, fb + hh * 1.22, 0], 0, surface("paint", C.funnel ?? "#c9a43a"), 0.006));
  if (tug) return;
  const [rows, cols, tiers] = V.cargo ?? [9, 5, 3], R = rand(id.length * 31 + rows), x0 = hx + hw * 0.7, x1 = L / 2 - B * 0.95;
  const cw = (x1 - x0) / rows, cb = (B * 0.86) / cols, ch = Math.min(cb * 0.95, B * 0.17), ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = Math.max(1, tiers - (r === rows - 1 ? 1 : 0) - (R() < 0.15 ? 1 : 0));
    for (let k = 0; k < t; k++) {
      ms.push(new THREE.Matrix4().compose(new THREE.Vector3(x0 + cw * (r + 0.5), fb + ch * (k + 0.5) + 0.004, -B * 0.43 + cb * (c + 0.5)), new THREE.Quaternion(), new THREE.Vector3(cw * 0.94, ch * 0.96, cb * 0.92)));
      cs.push(new THREE.Color(CONT[Math.floor(R() * CONT.length)]));
    }
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surface("metal", "#ffffff", { scale: 4, detail: 0.5 }), ms.length);
  ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i]); });
  im.name = `${id}_cargo`; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im);
  g.add(boxAt(`${id}_mast`, [0.012, B * 0.7, 0.012], [L / 2 - B * 0.6, fb, 0], 0, white));
};
const land = (g: THREE.Group, V: VehicleSpec) => {
  const k = V.kind, C = V.colors ?? {}, id = V.id;
  const L = V.length ?? (k === "loco" ? 0.32 : k === "truck" ? 0.85 : 0.47) * SCALE.fac, B = V.beam ?? L * (k === "loco" ? 0.42 : 0.45), r = L * 0.09;
  const body = surface("paint", C.body ?? (k === "loco" ? "#c7ccd0" : "#b8443a")), cab = surface("paint", C.cab ?? (k === "loco" ? "#a8362f" : "#d9d3c6"));
  if (k === "loco") {
    g.add(boxAt(`${id}_body`, [L, L * 0.26, B], [0, r * 1.2, 0], 0, body, 0.01));
    g.add(boxAt(`${id}_cab`, [L * 0.34, L * 0.22, B * 0.92], [0, r * 1.2 + L * 0.26, 0], 0, cab, 0.008));
    g.add(boxAt(`${id}_glass`, [L * 0.35, L * 0.07, B * 0.94], [0, r * 1.2 + L * 0.36, 0], 0, surface("plain:#2f3a44", undefined, { rough: 0.2 })));
    wheels(g, L * 0.8, B, r, 2, id);
  } else if (k === "truck") {
    g.add(boxAt(`${id}_cab`, [L * 0.28, L * 0.3, B], [L * 0.34, r, 0], 0, cab, 0.012));
    g.add(boxAt(`${id}_box`, [L * 0.64, L * 0.4, B * 1.02], [-L * 0.15, r, 0], 0, body, 0.01));
    wheels(g, L, B, r, 3, id);
  } else {
    g.add(boxAt(`${id}_body`, [L, L * 0.18, B], [0, r, 0], 0, body, 0.02));
    g.add(boxAt(`${id}_cabin`, [L * 0.5, L * 0.16, B * 0.86], [-L * 0.05, r + L * 0.18, 0], 0, surface("plain:#3a434c", undefined, { rough: 0.25 }), 0.015));
    wheels(g, L * 0.85, B, r, 2, id);
  }
};

export const vehicle = (root: THREE.Object3D, V: VehicleSpec) => {
  const g = new THREE.Group();
  g.name = V.id;
  if (V.kind === "ship") ship(g, V);
  else if (V.kind === "boat" || V.kind === "tug") ship(g, { ...V, length: V.length ?? (V.kind === "boat" ? 0.75 : 2.9) * SCALE.fac }, true);
  else if (V.kind === "train") {
    const n = V.cars ?? 4, L = V.length ?? 1.8 * SCALE.fac;
    for (let i = 0; i <= n; i++) { const c = new THREE.Group(); land(c, { ...V, id: `${V.id}_${i}`, kind: i ? "truck" : "loco", length: L }); c.position.x = -i * L * 1.08; g.add(c); }
  } else land(g, V);
  const [x, y, z] = V.at ?? [0, 0, 0];
  g.position.set(x, y, z); g.rotation.y = ((V.yaw ?? 0) * Math.PI) / 180;
  root.add(g);
  register(V.id, g);
  // drive: legs from -> to between frames, held before the first and after the last (a car passing through shots)
  if (V.drive?.length) {
    const rows: number[][] = [];
    for (const d of V.drive) rows.push([d.a, d.from[0], d.from[1]], [d.b, d.to[0], d.to[1]]);
    rows.sort((p, q) => p[0] - q[0]);
    AUTO[V.id] = { keys: rows, axes: "xz", ease: V.drive[0].ease ?? "linear", face: true, snap: y };
  }
  return g;
};
