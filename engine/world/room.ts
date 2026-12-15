// Indoor sets (DRYRUN-4 row 7): a cutaway room in metres. Floor (planks, with an apron past the open side so the
// ground in front is floor, never outdoor gravel), a back wall and two side walls (the front, +z local, is open to the
// camera), an optional window cut into a wall with a frame, a sky card behind it and, at night, a moon and a cool
// moonlight that throws the window's light pool onto the floor through the wall's shadow. Furniture comes from
// world/furniture.ts (desk, chair, pc, monitor, laptop, lamp, bed); a monitor's screen shows work happening.
//   rooms: [{ id, at: [x, z], yaw (deg), size: [w, d, h], y (floor top, 0.1), wall, floor, apron (1.2),
//             window: { wall: back | left | right, at (0..1 along it), size: [w, h], sill, night: true | [[a, b]] },
//             items: [{ kind, id, at: [x, z] (room metres from its centre), yaw (deg), h (base height), ui, light }] }]
// Nodes: <id>, <id>_floor, <id>_wall_back|left|right, <id>_night (moon, night sky, moonlight), <id>_day, and each item.
import * as THREE from "three";
import { surface, boxAt } from "./mats";
import { register, addSurface, addSolid, AUTO } from "./registry";
import { furniture, RoomItem } from "./furniture";

export type RoomSpec = {
  id: string; at: [number, number]; yaw?: number; size?: [number, number, number]; y?: number; wall?: string; floor?: string; apron?: number;
  window?: { wall?: "back" | "left" | "right"; at?: number; size?: [number, number]; sill?: number; night?: boolean | [number, number][] };
  items?: RoomItem[];
};
const T = 0.12; // wall thickness

const skyCard = (w: number, h: number, night: boolean) => {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d")!, gr = g.createLinearGradient(0, 0, 0, 128);
  if (night) { gr.addColorStop(0, "#0b1330"); gr.addColorStop(1, "#1d2b55"); } else { gr.addColorStop(0, "#8fc4f0"); gr.addColorStop(1, "#d8ecf7"); }
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  if (night) for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + 0.5 * ((i * 37) % 10) / 10})`; g.fillRect((i * 53) % 128, (i * 29) % 90, 1.2, 1.2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  m.name = night ? "sky_night" : "sky_day"; return m;
};

export const buildRooms = (root: THREE.Object3D, list: RoomSpec[], fps: number) => {
  const ups: ((f: number) => void)[] = [];
  for (const R of list) {
    const [w, d, h] = R.size ?? [5, 4, 2.7], y = R.y ?? 0.1, ap = R.apron ?? 1.2, yaw = ((R.yaw ?? 0) * Math.PI) / 180;
    const g = new THREE.Group(); g.name = R.id; g.position.set(R.at[0], 0, R.at[1]); g.rotation.y = yaw; root.add(g);
    const wallM = surface("plaster", R.wall ?? "#d9cdb5"), floorM = surface("wood", R.floor ?? "#9a7752", { scale: 0.7 });
    const floor = boxAt(`${R.id}_floor`, [w + 2 * T, y + 0.3, d + ap], [0, -0.3, ap / 2], 0, floorM); g.add(floor);
    const W = R.window, ww = W?.size?.[0] ?? 1.0, wh = W?.size?.[1] ?? 1.1, sill = W?.sill ?? 0.95;
    const walls: Record<string, [len: number, cx: number, cz: number, rot: number]> = { back: [w + 2 * T, 0, -d / 2 - T / 2, 0], left: [d, -w / 2 - T / 2, 0, Math.PI / 2], right: [d, w / 2 + T / 2, 0, -Math.PI / 2] };
    for (const [side, [len, cx, cz, rot]] of Object.entries(walls)) {
      const wg = new THREE.Group(); wg.name = `${R.id}_wall_${side}`; wg.position.set(cx, y, cz); wg.rotation.y = rot; g.add(wg);
      if (W && (W.wall ?? "back") === side) {
        const u = ((W.at ?? 0.5) - 0.5) * len, l0 = -len / 2, l1 = len / 2, x0 = u - ww / 2, x1 = u + ww / 2;
        wg.add(boxAt(`${wg.name}_a`, [x0 - l0, h, T], [(l0 + x0) / 2, 0, 0], 0, wallM));
        wg.add(boxAt(`${wg.name}_b`, [l1 - x1, h, T], [(x1 + l1) / 2, 0, 0], 0, wallM));
        wg.add(boxAt(`${wg.name}_c`, [ww, sill, T], [u, 0, 0], 0, wallM));
        wg.add(boxAt(`${wg.name}_d`, [ww, h - sill - wh, T], [u, sill + wh, 0], 0, wallM));
        const fr = surface("plain:#efe9df", undefined, { rough: 0.5 });
        for (const [sx, sy, px, py] of [[ww + 0.08, 0.05, u, sill - 0.025], [ww + 0.08, 0.05, u, sill + wh - 0.025], [0.05, wh, u - ww / 2, sill], [0.05, wh, u + ww / 2, sill], [0.03, wh, u, sill], [ww, 0.03, u, sill + wh / 2]] as number[][])
          wg.add(boxAt(`${wg.name}_frame`, [sx, sy, T + 0.03], [px, py, 0], 0, fr));
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshStandardMaterial({ color: "#a9c4dd", transparent: true, opacity: 0.12, roughness: 0.05 }));
        glass.position.set(u, sill + wh / 2, 0); glass.name = `${R.id}_glass`; wg.add(glass);
        // behind the window: the sky card (night or day), the moon and the moonlight, keyed by `night`
        const nightG = new THREE.Group(), dayG = new THREE.Group(); nightG.name = `${R.id}_night`; dayG.name = `${R.id}_day`;
        const sn = skyCard(ww * 3, wh * 3, true), sd = skyCard(ww * 3, wh * 3, false);
        for (const s of [sn, sd]) s.position.set(u, sill + wh / 2, -1.2); // faces +z, into the room
        nightG.add(sn); dayG.add(sd);
        const moon = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), new THREE.MeshBasicMaterial({ color: "#f3f0dc", toneMapped: false }));
        moon.position.set(u + ww * 0.22, sill + wh * 0.72, -1.15); moon.name = `${R.id}_moon`; nightG.add(moon);
        const spot = new THREE.SpotLight("#9fb6ff", 9, 12, 0.5, 0.55, 1.5); spot.position.set(u + 0.6, sill + wh + 1.6, -3.2);
        spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004;
        const tgt = new THREE.Object3D(); tgt.position.set(u - 0.2, -y, 2.2); wg.add(tgt); spot.target = tgt; nightG.add(spot);
        wg.add(nightG, dayG);
        const nt = W.night, spans: [number, number][] = nt === true ? [[0, 1e7]] : Array.isArray(nt) ? nt : [];
        const gaps: [number, number][] = []; let s0 = 0;
        for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) { if (a > s0) gaps.push([s0, a]); s0 = Math.max(s0, b); }
        gaps.push([s0, 1e7]);
        AUTO[nightG.name] = { vis: spans }; AUTO[dayG.name] = { vis: gaps };
      } else wg.add(boxAt(`${wg.name}_full`, [len, h, T], [0, 0, 0], 0, wallM));
      wg.add(boxAt(`${wg.name}_skirt`, [len - 2 * T, 0.08, 0.02], [0, 0, T / 2 + 0.01], 0, surface("plain:#efe9df")));
    }
    g.updateMatrixWorld(true);
    for (const o of g.children) if (/_wall_/.test(o.name)) addSolid(new THREE.Box3().setFromObject(o).expandByScalar(0.05));
    register(R.id, g);
    for (const n of [`${R.id}_night`, `${R.id}_day`]) { const o = g.getObjectByName(n); if (o) register(n, o); }
    addSurface([R.at[0] + Math.sin(yaw) * ap / 2, R.at[1] + Math.cos(yaw) * ap / 2], [w / 2 + T, (d + ap) / 2], yaw, y);
    // tables first, so a lamp, monitor or laptop with no `h` stands on the table under it, never inside it (LESSONS 60)
    const tops: [number, number, number, number, number, number][] = [], items = (R.items ?? []).map((I, k) => [I, k] as [RoomItem, number]);
    items.sort((p, q) => Number(q[0].kind === "desk") - Number(p[0].kind === "desk"));
    items.forEach(([I, k]) => {
      const id = I.id ?? `${R.id}_${I.kind}${k}`, B = furniture(I, id, fps), [lx, lz] = I.at;
      const on = I.h === undefined && /lamp|monitor|laptop/.test(I.kind) ? tops.find(([cx, cz, hx, hz, ty]) => {
        const dx = lx - cx, dz = lz - cz, c = Math.cos(ty), n = Math.sin(ty);
        return Math.abs(dx * c - dz * n) <= hx && Math.abs(dx * n + dz * c) <= hz;
      }) : undefined;
      B.obj.position.set(lx, y + (I.h ?? (on ? on[5] : 0)), lz);
      B.obj.rotation.y = ((I.yaw ?? 0) * Math.PI) / 180; g.add(B.obj); g.updateMatrixWorld(true);
      register(id, B.obj);
      for (const [pid, o] of B.parts ?? []) register(pid, o);
      if (B.tops) tops.push([lx, lz, B.tops[0], B.tops[1], ((I.yaw ?? 0) * Math.PI) / 180, B.obj.position.y - y + B.tops[2]]);
      if (B.tops) { const [hx, hz, top] = B.tops, wp = new THREE.Vector3(lx, 0, lz).applyMatrix4(g.matrixWorld); addSurface([wp.x, wp.z], [hx, hz], yaw + ((I.yaw ?? 0) * Math.PI) / 180, B.obj.position.y + top); }
      if (B.update) ups.push(B.update);
    });
  }
  return (f: number) => { for (const u of ups) u(f); };
};
/** footprint boxes [x0, x1, z0, z1] of every room with its apron (scatter keeps out, terrain flattens) */
export const roomBoxes = (list: RoomSpec[]) => list.map((R) => {
  const [w, d] = R.size ?? [5, 4, 2.7], r = Math.hypot(w / 2 + T, d / 2 + (R.apron ?? 1.2)) + 0.3;
  return [R.at[0] - r, R.at[0] + r, R.at[1] - r, R.at[1] + r] as [number, number, number, number];
});
