// Indoor furniture for rooms (world/room.ts), code-built at real size in metres (DRYRUN-4 row 7): desk, chair, pc,
// monitor, laptop, lamp, bed. Every item is a group named by its id; a monitor or laptop has <id>_screen (an active
// work view, world/screen.ts, plus a coloured glow light <id>_glow), a lamp has <id>_light (a warm light pool).
import * as THREE from "three";
import { surface, boxAt, roundedBox } from "./mats";
import { uiScreen, UiSpec } from "./screen";

export type RoomItem = { kind: "desk" | "chair" | "pc" | "monitor" | "laptop" | "lamp" | "bed"; id?: string; at: [number, number]; yaw?: number; h?: number; color?: string; ui?: UiSpec; light?: number; glow?: number };
type Built = { obj: THREE.Group; tops?: [number, number, number, number]; update?: (f: number) => void; parts?: [string, THREE.Object3D][] };

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, p: [number, number, number]) => {
  const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(...p); m.castShadow = m.receiveShadow = true; return m;
};
const dark = () => surface("plain:#22262e", undefined, { rough: 0.5 });
const screenMesh = (id: string, w: number, h: number, U: UiSpec | undefined, glow: number, fps: number, power = 1) => {
  const S = uiScreen(U ?? { kind: "idle" }, fps);
  const mat = new THREE.MeshStandardMaterial({ color: "#000000", map: S.tex, emissive: new THREE.Color("#ffffff"), emissiveMap: S.tex, emissiveIntensity: glow, roughness: 1, metalness: 0 }); // matte: the glow light must not print a hot spot on it
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.name = `${id}_screen`; m.receiveShadow = false;
  const light = new THREE.PointLight(U?.color ?? "#2f6dff", 1.2, 3.2, 2); light.name = `${id}_glow`; light.position.set(0, -0.05, 0.18); // close to the screen: turned to a wall, it lights the wall
  const update = (f: number) => { S.draw(f); light.intensity = power * (S.active(f) ? 1.5 : 0.9) * (0.9 + 0.1 * Math.sin(f * 0.21)) * (mat.emissiveIntensity / Math.max(0.01, glow)) * (1 - S.sleep(f)); };
  return { m, light, update };
};

export const furniture = (I: RoomItem, id: string, fps: number): Built => {
  const g = new THREE.Group(); g.name = id;
  const c = I.color;
  if (I.kind === "desk") {
    const w = 1.4, d = 0.7, top = 0.75, wood = surface("wood", c ?? "#8a6a4c", { scale: 0.4 });
    g.add(boxAt(`${id}_top`, [w, 0.04, d], [0, top - 0.04, 0], 0, wood, 0.006));
    for (const sx of [-1, 1]) g.add(boxAt(`${id}_side`, [0.04, top - 0.04, d - 0.04], [sx * (w / 2 - 0.04), 0, 0], 0, wood));
    g.add(boxAt(`${id}_back`, [w - 0.1, 0.35, 0.02], [0, top - 0.4, -d / 2 + 0.04], 0, wood));
    return { obj: g, tops: [w / 2, d / 2, top, 0] };
  }
  if (I.kind === "chair") {
    const m = surface("plain:" + (c ?? "#353b47"), undefined, { rough: 0.7 }), metal = surface("plain:#2a2d33", undefined, { rough: 0.35, metal: 0.6 });
    g.add(mesh(roundedBox(0.48, 0.08, 0.46, 0.03).translate(0, 0.47, 0), m, `${id}_seat`, [0, 0, 0]));
    g.add(mesh(roundedBox(0.46, 0.55, 0.06, 0.03).translate(0, 0.82, 0.22), m, `${id}_back`, [0, 0, 0]));
    g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 12).translate(0, 0.27, 0), metal, `${id}_pole`, [0, 0, 0]));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, leg = mesh(new THREE.BoxGeometry(0.3, 0.03, 0.04).translate(0.15, 0.06, 0), metal, `${id}_leg`, [0, 0, 0]); leg.rotation.y = a; g.add(leg); }
    return { obj: g };
  }
  if (I.kind === "pc") {
    g.add(boxAt(`${id}_case`, [0.2, 0.44, 0.42], [0, 0, 0], 0, dark(), 0.01));
    const led = new THREE.MeshStandardMaterial({ color: "#0a0f1a", emissive: new THREE.Color(I.ui?.color ?? "#2f6dff"), emissiveIntensity: 2.2 });
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.3, 0.004), led, `${id}_glow_led`, [0.06, 0.07 + 0.15, 0.211]));
    return { obj: g };
  }
  if (I.kind === "monitor") {
    const w = 0.6, h = 0.36, y0 = 0.12, glow = I.glow ?? 1.1;
    g.add(boxAt(`${id}_foot`, [0.24, 0.015, 0.16], [0, 0, 0], 0, dark()));
    g.add(boxAt(`${id}_neck`, [0.04, y0 + 0.05, 0.03], [0, 0, -0.02], 0, dark()));
    const head = new THREE.Group(); head.position.set(0, y0 + h / 2, 0.0); g.add(head);
    head.add(mesh(roundedBox(w + 0.03, h + 0.03, 0.03, 0.008), dark(), `${id}_bezel`, [0, 0, 0]));
    const S = screenMesh(id, w, h, I.ui, glow, fps, I.light ?? 1); S.m.position.z = 0.016; head.add(S.m, S.light); // light: the glow's strength
    return { obj: g, update: S.update, parts: [[`${id}_screen`, S.m]] };
  }
  if (I.kind === "laptop") {
    const w = 0.34, d = 0.23, glow = I.glow ?? 1.0, al = surface("plain:" + (c ?? "#9aa0a8"), undefined, { rough: 0.35, metal: 0.5 });
    g.add(mesh(roundedBox(w, 0.016, d, 0.006).translate(0, 0.008, 0), al, `${id}_base`, [0, 0, 0]));
    const lid = new THREE.Group(); lid.name = `${id}_lid`; lid.position.set(0, 0.016, -d / 2); lid.rotation.x = -0.32; g.add(lid);
    lid.add(mesh(roundedBox(w, d, 0.008, 0.006).translate(0, d / 2, 0), al, `${id}_lidpart`, [0, 0, 0]));
    const S = screenMesh(id, w * 0.9, d * 0.85, I.ui, glow, fps); S.m.position.set(0, d / 2, 0.0045); S.light.intensity = 0.6; lid.add(S.m, S.light);
    return { obj: g, update: S.update, parts: [[`${id}_screen`, S.m], [`${id}_lid`, lid]] };
  }
  if (I.kind === "lamp") {
    const m = surface("plain:" + (c ?? "#d9cbb0"), undefined, { rough: 0.6 }), y = 0;
    g.add(mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.025, 24).translate(0, y + 0.012, 0), m, `${id}_base`, [0, 0, 0]));
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 10).translate(0, y + 0.23, 0), m, `${id}_arm`, [0, 0, 0]));
    g.add(mesh(new THREE.ConeGeometry(0.11, 0.14, 24, 1, true).translate(0, y + 0.46, 0), m, `${id}_shade`, [0, 0, 0]));
    const bulb = new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: new THREE.Color("#ffc27a"), emissiveIntensity: 3 });
    g.add(mesh(new THREE.SphereGeometry(0.035, 16, 10).translate(0, y + 0.42, 0), bulb, `${id}_lamp_bulb`, [0, 0, 0]));
    const L = new THREE.PointLight("#ffb36b", I.light ?? 2.4, 4.5, 2); L.position.set(0, y + 0.38, 0); L.name = `${id}_light`; L.castShadow = false;
    const pool = new THREE.Group(); pool.name = `${id}_light`; pool.add(L); g.add(pool);
    return { obj: g, parts: [[`${id}_light`, pool]] };
  }
  // bed: frame, mattress, pillow, duvet (2.0 x 1.4 m)
  const wood = surface("wood", "#7a5a40", { scale: 0.5 }), cloth = surface("plain:" + (c ?? "#6f86a8"), undefined, { rough: 0.95 });
  g.add(boxAt(`${id}_frame`, [1.45, 0.28, 2.05], [0, 0, 0], 0, wood, 0.01));
  g.add(boxAt(`${id}_head`, [1.45, 0.9, 0.06], [0, 0, -1.0], 0, wood, 0.01));
  g.add(boxAt(`${id}_mattress`, [1.38, 0.18, 1.98], [0, 0.28, 0], 0, surface("plain:#ece6da", undefined, { rough: 0.95 }), 0.04));
  g.add(boxAt(`${id}_pillow`, [0.6, 0.12, 0.38], [0, 0.46, -0.72], 0, surface("plain:#f4f1ea", undefined, { rough: 0.95 }), 0.05));
  g.add(boxAt(`${id}_duvet`, [1.42, 0.08, 1.35], [0, 0.46, 0.3], 0, cloth, 0.03));
  return { obj: g, tops: [0.72, 1.02, 0.54, 0] };
};
