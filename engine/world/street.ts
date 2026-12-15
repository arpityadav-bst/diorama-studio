// Streets at real scale (DRYRUN-2 rows 5, 14, 19): pavements with kerbs, and zebra crossings. Sizes are metres at
// set.unit 1 (they divide by the unit otherwise).
//   pavements: [{ id, path: [[x, z], ...], width, height (0.15 m), color, kerb }]  a paved slab along the path, its
//              top a walkable surface (groundAt), a contrasting granite kerb stone on both long edges. Nodes: <id>
//              (the slab), <id>_kerb (the left edge, looking along the path) and <id>_kerb2 (the right edge), so a
//              shot can frame the kerb (cam.frame.on or cam.place) and scene_probe can hold it as a subject.
//   crossings: [{ at: [x, z], yaw (deg, the road's direction), width (along the road), length (across), color }]
import * as THREE from "three";
import { PavementSpec, CrossingSpec, SCALE } from "./keys";
import { addSurface, groundAt, register } from "./registry";
import { surface, boxAt } from "./mats";

export const buildPavements = (root: THREE.Object3D, list: PavementSpec[]) => {
  list.forEach((P, n) => {
    const id = P.id ?? `pavement${n}`, m = 1 / SCALE.unit, h = P.height ?? 0.15 * m, kw = 0.16 * m, top = groundAt(P.path[0][0], P.path[0][1]) + h;
    const slab = new THREE.Group(), kerbL = new THREE.Group(), kerbR = new THREE.Group();
    slab.name = id; kerbL.name = `${id}_kerb`; kerbR.name = `${id}_kerb2`;
    const pave = surface("cobble", P.color ?? "#c9c1b2", { scale: 0.35 }), stone = surface("concrete", P.kerb ?? "#7d8087", { scale: 0.5 });
    for (let i = 1; i < P.path.length; i++) {
      const [ax, az] = P.path[i - 1], [bx, bz] = P.path[i], L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-(bz - az), bx - ax);
      const cx = (ax + bx) / 2, cz = (az + bz) / 2, base = top - h, nx = Math.sin(yaw), nz = Math.cos(yaw); // n: the left side
      slab.add(boxAt(`${id}_slab${i}`, [L, h, P.width - 2 * kw], [cx, base, cz], yaw, pave));
      const off = P.width / 2 - kw / 2;
      kerbL.add(boxAt(`${id}_kerbstone${i}`, [L, h + 0.008 * m, kw], [cx - nx * off, base, cz - nz * off], yaw, stone, 0.02 * m));
      kerbR.add(boxAt(`${id}_kerbstone${i}b`, [L, h + 0.008 * m, kw], [cx + nx * off, base, cz + nz * off], yaw, stone, 0.02 * m));
      addSurface([cx, cz], [L / 2, P.width / 2], yaw, top);
    }
    root.add(slab, kerbL, kerbR);
    register(id, slab); register(`${id}_kerb`, kerbL); register(`${id}_kerb2`, kerbR);
  });
};

export const buildCrossings = (root: THREE.Object3D, list: CrossingSpec[]) => {
  const paint = surface("plain:" + "#efeee6", undefined, { rough: 0.7 });
  list.forEach((C, n) => {
    const m = 1 / SCALE.unit, yaw = ((C.yaw ?? 0) * Math.PI) / 180, stripe = 0.5 * m, g = new THREE.Group(), k = Math.max(1, Math.floor(C.width / (2 * stripe)));
    g.name = `crossing${n}`;
    const ux = Math.cos(yaw), uz = -Math.sin(yaw);
    for (let i = 0; i < k; i++) {
      const s = (i - (k - 1) / 2) * 2 * stripe, x = C.at[0] + ux * s, z = C.at[1] + uz * s;
      g.add(boxAt(`crossing${n}_stripe${i}`, [stripe, 0.004 * m, C.length], [x, groundAt(x, z) + 0.002 * m, z], yaw, C.color ? surface("plain:" + C.color) : paint));
    }
    root.add(g); register(`crossing${n}`, g);
  });
};
