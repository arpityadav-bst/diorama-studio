// Brand and object close-ups (BRAND-HOOK.md, DRYRUN-3 rows 9, 21), real size in metres at set.unit 1.
//   bench:    { size: [w, d], top (y of the table top), color, at }  a wooden work table for object close-ups; the
//             world around it turns quiet (no near clutter, horizon or forests unless the plan asks for them)
//   products: [{ id, kind phone | box | bag | bottle | can | card | tub, at, yaw, pitch (deg), size, colors, ground }]
//             code-built in the brand's colours (colors.body, colors.screen, colors.lid, colors.label). Nodes: <id>,
//             plus <id>_lid (tub, box) for opening, <id>_screen (phone) for a glow (anim axis g).
//   decals:   plan.decals [{ id, file (svg or png), on (a node id), at [x, y, z] in the node's units, size [w, h]
//             (h 0 = from the image), yaw, pitch (deg), glow }] a logo or label on any node; moves with it.
import * as THREE from "three";
import { hold } from "../core/load";
import { PLAN, vfile } from "../core/plan";
import { BenchSpec, ProductSpec, SCALE } from "./keys";
import { addSurface, groundAt, register, registerChild, NODES } from "./registry";
import { surface, boxAt, roundedBox } from "./mats";

export const buildBench = (root: THREE.Object3D, B: BenchSpec) => {
  const [w, d] = B.size ?? [1.6, 0.9], top = B.top ?? 0.75, [x, z] = B.at ?? [0, 0], t = 0.04;
  const g = new THREE.Group(); g.name = "bench";
  g.add(boxAt("bench_top", [w, t, d], [x, top - t, z], 0, surface("wood", B.color ?? "#8a6a4c", { scale: 0.4 }), 0.006));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(boxAt("bench_leg", [0.06, top - t, 0.06], [x + sx * (w / 2 - 0.08), 0, z + sz * (d / 2 - 0.08)], 0, surface("wood", "#5e4a38")));
  root.add(g); register("bench", g); addSurface([x, z], [w / 2, d / 2], 0, top);
};

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, p: [number, number, number] = [0, 0, 0]) => {
  const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(...p); m.castShadow = m.receiveShadow = true; return m;
};
export const buildProducts = (root: THREE.Object3D, list: ProductSpec[]) => {
  for (const P of list) {
    const C = P.colors ?? {}, g = new THREE.Group(), body = surface("plain:" + (C.body ?? "#ff7063"), undefined, { rough: 0.45 }), id = P.id;
    g.name = id;
    if (P.kind === "phone") {
      const [w, l, t] = P.size ?? [0.076, 0.158, 0.009];
      g.add(mesh(roundedBox(w, t, l, 0.008).translate(0, t / 2, 0), body, `${id}_case`));
      const scr = new THREE.MeshStandardMaterial({ color: C.screen ?? "#101418", roughness: 0.15, metalness: 0.2, emissive: new THREE.Color(C.glow ?? "#ffffff"), emissiveIntensity: 0 });
      g.add(mesh(new THREE.BoxGeometry(w * 0.9, 0.0008, l * 0.92), scr, `${id}_screen`, [0, t + 0.0004, 0]));
    } else if (P.kind === "box" || P.kind === "tub") {
      const [w, h, d] = P.size ?? (P.kind === "tub" ? [0.16, 0.07, 0.12] : [0.3, 0.2, 0.24]), kraft = surface("plain:" + (C.body ?? (P.kind === "tub" ? "#f2efe8" : "#c49a6c")), undefined, { rough: 0.85 });
      g.add(mesh(roundedBox(w, h * 0.86, d, 0.004).translate(0, h * 0.43, 0), kraft, `${id}_base`));
      const lid = new THREE.Group(); lid.name = `${id}_lid`; lid.position.set(0, h * 0.86, -d / 2); // hinged at the back edge: anim pitch opens it
      lid.add(mesh(roundedBox(w * 1.02, h * 0.14, d * 1.02, 0.004).translate(0, h * 0.07, d / 2), surface("plain:" + (C.lid ?? C.body ?? "#d8b48a"), undefined, { rough: 0.8 }), `${id}_lidpart`));
      g.add(lid);
    } else if (P.kind === "bag") {
      const [w, h, d] = P.size ?? [0.26, 0.32, 0.16];
      g.add(mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), surface("plain:" + (C.body ?? "#b98d5f"), undefined, { rough: 0.95 }), `${id}_bag`));
      g.add(mesh(new THREE.BoxGeometry(w * 1.001, h * 0.12, d * 0.4).translate(0, h * 0.94, 0), surface("plain:" + (C.lid ?? "#a57c50")), `${id}_fold`));
    } else if (P.kind === "bottle" || P.kind === "can") {
      const [r, h] = P.size ?? (P.kind === "can" ? [0.033, 0.122] : [0.035, 0.24]);
      g.add(mesh(new THREE.CylinderGeometry(r, r, h * (P.kind === "can" ? 1 : 0.72), 28).translate(0, h * (P.kind === "can" ? 0.5 : 0.36), 0), body, `${id}_body`));
      if (P.kind === "bottle") g.add(mesh(new THREE.CylinderGeometry(r * 0.35, r, h * 0.28, 24).translate(0, h * 0.86, 0), body, `${id}_neck`));
    } else {
      const [w, l] = P.size ?? [0.086, 0.054];
      g.add(mesh(roundedBox(w, 0.001, l, 0.003), body, `${id}_card`));
    }
    const [x, y, z] = P.at;
    g.position.set(x, P.ground ? groundAt(x, z) + y : y, z);
    g.rotation.set(((P.pitch ?? 0) * Math.PI) / 180, ((P.yaw ?? 0) * Math.PI) / 180, 0, "YXZ");
    g.scale.setScalar(1 / SCALE.unit);
    root.add(g); register(id, g);
    for (const part of [`${id}_lid`, `${id}_screen`]) { const o = g.getObjectByName(part); if (o) registerChild(part, o, id); }
  }
};

/** draw an SVG or PNG into a canvas texture (SVG drawn at 1024 px on its long side, so it stays crisp). `cover`
 *  boxes (shares of the source image) are painted over with the colour under their top-left corner: other companies'
 *  names on a real screen (brand-integration real_screens "covered"); `crop` (shares) keeps one part of the image */
const texture = (file: string, done: (t: THREE.Texture, aspect: number, fin: () => void) => void, crop?: number[], cover?: number[][]) => {
  const release = hold("decal " + file, 60000), im = new Image(); // the frame waits until the decal is placed
  im.onload = () => {
    const [x0, y0, x1, y1] = crop ?? [0, 0, 1, 1], iw = im.naturalWidth * (x1 - x0), ih = im.naturalHeight * (y1 - y0);
    const a = iw / Math.max(1, ih), W = a >= 1 ? 1024 : Math.round(1024 * a), H = a >= 1 ? Math.round(1024 / a) : 1024;
    const full = document.createElement("canvas"), sw = Math.round(W / (x1 - x0)), sh = Math.round(H / (y1 - y0));
    full.width = sw; full.height = sh; const fx = full.getContext("2d")!; fx.drawImage(im, 0, 0, sw, sh);
    for (const [a0, b0, a1, b1] of cover ?? []) { const px = fx.getImageData(Math.round(a0 * sw), Math.round(b0 * sh), 1, 1).data; fx.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`; fx.fillRect(a0 * sw, b0 * sh, (a1 - a0) * sw, (b1 - b0) * sh); }
    const c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d")!.drawImage(full, -x0 * sw, -y0 * sh);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    done(t, a, release);
  };
  im.onerror = () => { console.error("decal: cannot load", file); release(); };
  im.src = vfile(file);
};
export const buildDecals = () => {
  for (const D of PLAN?.decals ?? []) {
    texture(D.file, (map, aspect, fin) => {
      const place = (tries: number) => {
        const host = NODES.get(D.on);
        if (!host) { if (tries < 200) setTimeout(() => place(tries + 1), 50); else { console.error("decal: no node", D.on); fin(); } return; }
        const [w, h0] = D.size, h = h0 || w / aspect;
        const mat = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.03, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, emissive: new THREE.Color("#ffffff"), emissiveMap: map, emissiveIntensity: D.glow ?? 0 });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        m.name = `${D.id}_decal`; m.castShadow = false; m.receiveShadow = true;
        m.position.set(...(D.at ?? [0, 0, 0])); m.rotation.set(((D.pitch ?? 0) * Math.PI) / 180, ((D.yaw ?? 0) * Math.PI) / 180, 0, "YXZ");
        host.obj.add(m); registerChild(D.id, m, D.on); fin();
      };
      place(0);
    }, D.crop, D.cover);
  }
};
