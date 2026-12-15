// Vehicles family (set.things): truck1930 (a period army flatbed: bonnet, radiator, open cab with a canvas roof,
// mudguards, running boards, spoked artillery wheels, timber tray; mount "gun" puts a stylised drum-fed machine gun
// on a post), tractor, cart, bike, motorbike, plane and biplane. Real sizes in metres, +x forward, wheels named
// <id>_wheel* carry userData.spin (their radius) so world/things/index.ts rolls them with the distance driven, a body
// group with userData.bounce rocks on a rough ride, and propellers carry userData.rpm.
import * as THREE from "three";
import { Builder, ThingSpec, MAT, box, rod, ball, lathe, wheel, mesh, place, col, V3 } from "./kit";

const at = (g: THREE.Object3D, o: THREE.Object3D, p: V3) => { o.position.set(...p); g.add(o); return o; };
const roll = (g: THREE.Group, id: string, r: number, w: number, spokes: number, pts: V3[], tyre: THREE.Material, hub: THREE.Material) =>
  pts.forEach((p, i) => { const W = wheel(`${id}_wheel${i}`, r, w, spokes, tyre, hub); W.userData.spin = r; at(g, W, p); });
/** a mudguard arc over a wheel (half a flattened torus) */
const guard = (g: THREE.Object3D, name: string, r: number, w: number, p: V3, mat: THREE.Material, arc = Math.PI) =>
  mesh(g, name, place(new THREE.TorusGeometry(r, 0.03, 6, 18, arc), p, [0, 0, (Math.PI - arc) / 2], [1, 1, w / 0.06]), mat);
const prop = (id: string, r: number, blades = 2) => {
  const g = new THREE.Group(); g.name = `${id}_prop`; g.userData.rpm = 240;
  const m = MAT.wood("#6a4a30");
  for (let i = 0; i < blades; i++) box(g, `${id}_blade`, [0.04, r, 0.12], [0, r / 2, 0], m, 0.01, [0, 0, 0]).geometry.rotateX((i * Math.PI * 2) / blades);
  ball(g, `${id}_spinner`, 0.11, [0.05, 0, 0], MAT.paint("#c8c2b0"), [1.4, 1, 1]);
  return g;
};

const truck1930: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, body = new THREE.Group(); body.name = `${id}_body`; body.userData.bounce = (S.bounce as number) ?? 0.5;
  const paint = S.colors?.body ? MAT.paint(S.colors.body) : MAT.army(), dark = MAT.armyDark(), steel = MAT.steel(), wood = MAT.wood(col(S, "tray", "#7d6347"));
  const tyre = MAT.rubber(), hubM = MAT.steel(), r = 0.44;
  roll(g, id, r, 0.16, 10, [[1.95, r, 0.82], [1.95, r, -0.82], [-1.45, r, 0.8], [-1.45, r, -0.8], [-1.45, r, 0.58], [-1.45, r, -0.58]], tyre, hubM);
  g.add(body);
  box(body, `${id}_chassis`, [5.0, 0.16, 0.8], [0.2, 0.62, 0], steel, 0.01);
  box(body, `${id}_bonnet`, [1.25, 0.62, 0.86], [2.25, 1.12, 0], paint, 0.08);
  for (let k = 0; k < 8; k++) box(body, `${id}_louvre`, [0.035, 0.4, 0.012], [1.85 + 0.09 * (k % 4), 1.12, k < 4 ? 0.433 : -0.433], dark, 0.004);
  box(body, `${id}_radiator`, [0.12, 0.78, 0.8], [2.92, 1.12, 0], dark, 0.03);
  for (let k = -4; k <= 4; k++) box(body, `${id}_grille`, [0.02, 0.62, 0.025], [2.99, 1.1, k * 0.075], steel, 0.004);
  box(body, `${id}_bumper`, [0.12, 0.12, 1.9], [3.06, 0.62, 0], steel, 0.02);
  for (const s of [1, -1]) {
    rod(body, `${id}_lampbar`, [2.92, 1.36, s * 0.45], [2.95, 1.36, s * 0.62], 0.018, steel);
    rod(body, `${id}_lamp`, [2.96, 1.4, s * 0.66], [3.1, 1.4, s * 0.66], 0.08, steel, 0.11, 16);
    mesh(body, `${id}_lamp_glass`, place(new THREE.CircleGeometry(0.1, 18), [3.11, 1.4, s * 0.66], [0, Math.PI / 2, 0]), MAT.glow("#fff2c8", 0.3));
    guard(body, `${id}_guard_f`, r + 0.12, 0.34, [1.95, r, s * 0.82], paint);
    guard(body, `${id}_guard_r`, r + 0.1, 0.62, [-1.45, r, s * 0.7], paint);
    box(body, `${id}_step`, [1.6, 0.04, 0.26], [0.55, 0.55, s * 0.92], steel, 0.01);
    rod(body, `${id}_screenpost`, [1.6, 1.42, s * 0.82], [1.55, 2.12, s * 0.82], 0.022, steel);
    rod(body, `${id}_roofpost`, [0.35, 1.2, s * 0.82], [0.35, 2.2, s * 0.82], 0.022, steel);
    box(body, `${id}_door`, [0.85, 0.55, 0.05], [1.05, 1.18, s * 0.86], paint, 0.02);
  }
  box(body, `${id}_cowl`, [0.3, 0.35, 1.66], [1.6, 1.25, 0], paint, 0.05);
  box(body, `${id}_screen`, [0.03, 0.62, 1.6], [1.57, 1.78, 0], MAT.glass(), 0.01, [0, 0, 0.12]);
  box(body, `${id}_floor`, [1.4, 0.08, 1.7], [0.95, 0.88, 0], steel, 0.01);
  box(body, `${id}_seat`, [0.5, 0.18, 1.5], [0.6, 1.1, 0], MAT.leather(), 0.05);
  box(body, `${id}_seatback`, [0.14, 0.55, 1.5], [0.38, 1.42, 0], MAT.leather(), 0.05);
  rod(body, `${id}_steering`, [1.35, 1.05, 0.38], [1.05, 1.55, 0.38], 0.02, steel);
  mesh(body, `${id}_wheelrim`, place(new THREE.TorusGeometry(0.2, 0.018, 6, 20), [1.05, 1.58, 0.38], [0, Math.PI / 2, 0.5]), dark);
  box(body, `${id}_roof`, [1.4, 0.05, 1.8], [0.95, 2.22, 0], MAT.fabric(col(S, "canvas", "#8a8466")), 0.02, [0, 0, 0.04]);
  // the tray: deck, drop sides and a headboard
  box(body, `${id}_deck`, [2.9, 0.08, 1.95], [-1.25, 0.95, 0], wood, 0.01);
  for (const s of [1, -1]) box(body, `${id}_side`, [2.9, 0.34, 0.05], [-1.25, 1.16, s * 0.96], wood, 0.012);
  box(body, `${id}_tail`, [0.05, 0.34, 1.95], [-2.68, 1.16, 0], wood, 0.012);
  box(body, `${id}_headboard`, [0.06, 0.75, 1.95], [0.18, 1.36, 0], wood, 0.012);
  if (S.mount === "gun") {
    const gx = -1.1, gy = 0.99, gun = new THREE.Group(); gun.name = `${id}_gun`;
    lathe(body, `${id}_gunbase`, [[0.25, 0], [0.22, 0.05], [0.06, 0.08], [0.05, 0.1]], [gx, gy, 0], steel, 16);
    rod(body, `${id}_gunpost`, [gx, gy, 0], [gx, gy + 1.2, 0], 0.045, steel);
    rod(gun, `${id}_shroud`, [-0.1, 0, 0], [0.8, 0, 0], 0.065, MAT.blued(), 0.055, 14);
    rod(gun, `${id}_barrel`, [0.8, 0, 0], [1.02, 0, 0], 0.02, MAT.blued());
    rod(gun, `${id}_receiver`, [-0.45, -0.01, 0], [-0.1, -0.01, 0], 0.05, MAT.blued());
    mesh(gun, `${id}_drum`, place(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 22), [-0.2, 0.09, 0]), MAT.blued());
    box(gun, `${id}_stock`, [0.4, 0.09, 0.05], [-0.62, -0.06, 0], MAT.wood("#5a3c26"), 0.02, [0, 0, -0.12]);
    box(gun, `${id}_grip`, [0.05, 0.16, 0.04], [-0.35, -0.12, 0], MAT.wood("#5a3c26"), 0.015, [0, 0, 0.3]);
    gun.position.set(gx, gy + 1.25, 0); body.add(gun);
  }
  return { obj: g };
};

const tractor: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, paint = MAT.paint(col(S, "body", "#a8402e")), steel = MAT.steel(), tyre = MAT.rubber(), rim = MAT.paint(col(S, "rims", "#c9a23a"));
  roll(g, id, 0.78, 0.38, 0, [[-0.7, 0.78, 0.82], [-0.7, 0.78, -0.82]], tyre, rim);
  roll(g, id, 0.4, 0.2, 0, [[1.35, 0.4, 0.62], [1.35, 0.4, -0.62]], tyre, rim);
  box(g, `${id}_frame`, [2.6, 0.3, 0.6], [0.4, 0.75, 0], steel, 0.03);
  box(g, `${id}_bonnet`, [1.4, 0.62, 0.62], [0.95, 1.2, 0], paint, 0.1);
  box(g, `${id}_grille`, [0.08, 0.6, 0.56], [1.66, 1.16, 0], MAT.steel(), 0.03);
  box(g, `${id}_engine`, [1.0, 0.5, 0.75], [0.6, 0.8, 0], MAT.steel(), 0.04);
  rod(g, `${id}_stack`, [1.05, 1.5, 0.16], [1.05, 2.25, 0.16], 0.05, MAT.blued());
  box(g, `${id}_seat`, [0.4, 0.1, 0.45], [-0.75, 1.45, 0], MAT.leather(), 0.04);
  rod(g, `${id}_seatpost`, [-0.6, 0.95, 0], [-0.72, 1.42, 0], 0.04, steel);
  rod(g, `${id}_column`, [0.25, 1.45, 0], [-0.25, 1.85, 0], 0.025, steel);
  mesh(g, `${id}_steer`, place(new THREE.TorusGeometry(0.2, 0.02, 6, 20), [-0.28, 1.88, 0], [0, Math.PI / 2, 0.6]), MAT.blued());
  for (const s of [1, -1]) guard(g, `${id}_guard`, 0.92, 0.45, [-0.7, 0.78, s * 0.82], paint, Math.PI * 0.75);
  return { obj: g };
};

const cart: Builder = (S) => {
  const g = new THREE.Group(), id = S.id, wood = MAT.wood(col(S, "wood", "#86684a")), iron = MAT.steel();
  roll(g, id, 0.65, 0.08, 12, [[0, 0.65, 0.78], [0, 0.65, -0.78]], iron, wood);
  rod(g, `${id}_axle`, [0, 0.65, -0.8], [0, 0.65, 0.8], 0.04, iron);
  box(g, `${id}_bed`, [2.0, 0.08, 1.3], [0, 0.82, 0], wood, 0.01);
  for (const s of [1, -1]) { box(g, `${id}_side`, [2.0, 0.4, 0.05], [0, 1.06, s * 0.64], wood, 0.012); rod(g, `${id}_shaft`, [0.9, 0.8, s * 0.45], [2.6, 0.75, s * 0.5], 0.035, wood); }
  box(g, `${id}_back`, [0.05, 0.4, 1.3], [-0.98, 1.06, 0], wood, 0.012);
  rod(g, `${id}_prop`, [2.4, 0.76, 0], [2.4, 0, 0], 0.03, wood);
  return { obj: g };
};

const cycle = (motor: boolean): Builder => (S) => {
  const g = new THREE.Group(), id = S.id, frameM = MAT.paint(col(S, "frame", motor ? "#2e3a44" : "#3c6e8f")), tyre = MAT.rubber(), steel = MAT.steel();
  const r = motor ? 0.33 : 0.34, wb = motor ? 1.4 : 1.05;
  roll(g, id, r, motor ? 0.1 : 0.04, motor ? 0 : 24, [[wb / 2, r, 0], [-wb / 2, r, 0]], tyre, steel);
  const B: V3 = [-0.05, motor ? 0.45 : 0.4, 0], H: V3 = [wb / 2 - 0.12, motor ? 0.95 : 0.95, 0], Sx: V3 = [-0.18, motor ? 0.8 : 0.92, 0];
  rod(g, `${id}_down`, H, B, motor ? 0.03 : 0.018, frameM); rod(g, `${id}_seattube`, B, Sx, 0.018, frameM); rod(g, `${id}_top`, Sx, H, 0.018, frameM);
  rod(g, `${id}_fork`, H, [wb / 2, r, 0], 0.016, steel); rod(g, `${id}_stay`, Sx, [-wb / 2, r, 0], 0.012, frameM); rod(g, `${id}_chain`, B, [-wb / 2, r, 0], 0.012, frameM);
  rod(g, `${id}_bars`, [H[0] - 0.04, H[1] + 0.12, -0.3], [H[0] - 0.04, H[1] + 0.12, 0.3], 0.014, steel);
  rod(g, `${id}_stem`, H, [H[0] - 0.04, H[1] + 0.12, 0], 0.016, steel);
  box(g, `${id}_saddle`, [motor ? 0.55 : 0.26, 0.07, motor ? 0.24 : 0.12], [Sx[0] - (motor ? 0.1 : 0), Sx[1] + 0.06, 0], MAT.leather(), 0.03);
  if (motor) {
    box(g, `${id}_tank`, [0.45, 0.2, 0.26], [0.3, 0.88, 0], MAT.paint(col(S, "tank", "#9c2f28")), 0.08);
    box(g, `${id}_engine`, [0.42, 0.34, 0.3], [0.05, 0.42, 0], steel, 0.05);
    rod(g, `${id}_exhaust`, [0.1, 0.3, 0.17], [-0.75, 0.38, 0.2], 0.035, MAT.blued());
    ball(g, `${id}_headlamp`, 0.08, [wb / 2 - 0.05, 0.98, 0], steel);
  } else for (const s of [1, -1]) box(g, `${id}_pedal`, [0.1, 0.02, 0.06], [B[0], B[1] - 0.12 * s, s * 0.12], steel, 0.005);
  return { obj: g };
};

const plane = (bi: boolean): Builder => (S) => {
  const g = new THREE.Group(), id = S.id, skin = MAT.paint(col(S, "body", bi ? "#c9b98a" : "#e7e2d6")), trim = MAT.paint(col(S, "trim", bi ? "#7a2a24" : "#2f5d8a"));
  const L = bi ? 7 : 8.2, y0 = bi ? 1.3 : 1.25;
  const fus = lathe(g, `${id}_fuselage`, [[0.05, 0], [0.42, 0.6], [0.55, 1.6], [0.5, 3.2], [0.3, 5.6], [0.12, L - 0.4], [0.02, L - 0.3]], [0, 0, 0], skin, 20);
  fus.geometry.rotateZ(Math.PI / 2); fus.geometry.translate(L * 0.42, y0, 0);
  const wing = (y: number, span: number, chord: number, x: number) => box(g, `${id}_wing`, [chord, 0.12, span], [x, y, 0], skin, 0.05);
  if (bi) { wing(y0 - 0.45, 8.6, 1.4, 0.9); wing(y0 + 1.05, 9.2, 1.4, 1.15); for (const z of [-3.4, -1.6, 1.6, 3.4]) for (const dx of [0.4, -0.3]) rod(g, `${id}_strut`, [0.9 + dx, y0 - 0.4, z], [1.15 + dx, y0 + 1.0, z], 0.025, MAT.wood("#5a4030")); }
  else { wing(y0 + 0.62, 11, 1.5, 0.9); for (const s of [1, -1]) rod(g, `${id}_strut`, [0.9, y0 - 0.3, s * 0.5], [0.9, y0 + 0.58, s * 2.6], 0.03, trim); }
  box(g, `${id}_tailplane`, [0.9, 0.06, 3.2], [-L * 0.5 + 0.6, y0 + 0.12, 0], skin, 0.03);
  box(g, `${id}_fin`, [1.0, 1.1, 0.06], [-L * 0.5 + 0.55, y0 + 0.7, 0], trim, 0.03, [0, 0, -0.25]);
  box(g, `${id}_stripe`, [L * 0.6, 0.08, 1.12], [0.2, y0 + 0.1, 0], trim, 0.03);
  box(g, `${id}_canopy`, [1.2, 0.4, 0.8], [0.6, y0 + 0.4, 0], MAT.glass(), 0.12);
  const P = prop(id, bi ? 1.2 : 0.95); P.position.set(L * 0.42 + 0.08, y0, 0); g.add(P);
  const tyre = MAT.rubber(), hub = MAT.steel();
  for (const s of [1, -1]) rod(g, `${id}_gear`, [1.4, y0 - 0.3, s * 0.25], [1.5, 0.36, s * 0.95], 0.04, hub);
  roll(g, id, 0.33, 0.16, 0, [[1.5, 0.33, 0.98], [1.5, 0.33, -0.98]], tyre, hub);
  ball(g, `${id}_tailwheel`, 0.12, [-L * 0.5 + 0.4, 0.12, 0], tyre);
  rod(g, `${id}_tailleg`, [-L * 0.5 + 0.5, y0 - 0.25, 0], [-L * 0.5 + 0.4, 0.15, 0], 0.03, hub);
  return { obj: g };
};

export const VEHICLES: Record<string, Builder> = {
  truck1930: truck1930, tractor, cart, bike: cycle(false), bicycle: cycle(false), motorbike: cycle(true), plane: plane(false), biplane: plane(true),
};
export type { ThingSpec };
