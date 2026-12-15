// CC0 asset loading for v2 (Poly Haven / ambientCG files in public/assets, see public/assets/CREDITS.md). Every load
// holds a Remotion delayRender handle until the file is on the GPU side, so no frame renders with a missing texture.
import * as THREE from "three";
import { continueRender, delayRender, staticFile } from "remotion";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

const texCache = new Map<string, THREE.Texture>();
const tl = new THREE.TextureLoader();
// ThreeCanvas draws only on a frame change, so a texture that lands after that draw would be missing from the
// still: count open loads, and whenIdle() lets the composition draw once more after the last one (GhostArmyV2.tsx)
let pending = 0; const idle: (() => void)[] = [];
const hold = (label: string) => { pending++; return delayRender(label, { timeoutInMilliseconds: 170000 }); };
const done = (h: number) => { continueRender(h); if (--pending === 0) idle.splice(0).forEach((f) => f()); };
export const whenIdle = (f: () => void) => { if (pending === 0) f(); else idle.push(f); };

/** a texture from public/assets (shared per path+options); srgb for colour maps, raw for normal / arm maps */
export const tex = (path: string, srgb: boolean, rx = 1, ry = rx): THREE.Texture => {
  const key = `${path}|${srgb}|${rx}|${ry}`;
  let t = texCache.get(key);
  if (t) return t;
  const h = hold("tex " + path);
  t = tl.load(staticFile("assets/" + path), () => done(h), undefined, (e) => { console.error("tex fail", path, e); done(h); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texCache.set(key, t);
  return t;
};

/** a PBR set: Poly Haven (<id>/<id>_diff_1k.jpg, _nor_gl_, _arm_) or ambientCG (<id>/<id>_1K-JPG_Color.jpg ...) */
export type PbrSet = { map: THREE.Texture; normalMap: THREE.Texture; armMap?: THREE.Texture; roughMap?: THREE.Texture };
export const phSet = (id: string, res: "1k" | "2k", rx = 1, ry = rx): PbrSet => ({
  map: tex(`tex/${id}/${id}_diff_${res}.jpg`, true, rx, ry),
  normalMap: tex(`tex/${id}/${id}_nor_gl_${res}.jpg`, false, rx, ry),
  armMap: tex(`tex/${id}/${id}_arm_${res}.jpg`, false, rx, ry),
});
export const acgSet = (id: string, rx = 1, ry = rx): PbrSet => ({
  map: tex(`tex/${id}/${id}_1K-JPG_Color.jpg`, true, rx, ry),
  normalMap: tex(`tex/${id}/${id}_1K-JPG_NormalGL.jpg`, false, rx, ry),
  roughMap: tex(`tex/${id}/${id}_1K-JPG_Roughness.jpg`, false, rx, ry),
});

/** MeshStandardMaterial from a set; tint multiplies the albedo; ns = normal strength */
export const pbr = (s: PbrSet, o: { tint?: THREE.ColorRepresentation; rough?: number; metal?: number; ns?: number; side?: THREE.Side } = {}) => {
  const m = new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, color: o.tint ?? "#ffffff", roughness: o.rough ?? 1, metalness: o.metal ?? 0,
    roughnessMap: s.armMap ?? s.roughMap ?? null, aoMap: s.armMap ?? null, aoMapIntensity: 0.8, side: o.side ?? THREE.FrontSide,
  });
  m.normalScale.setScalar(o.ns ?? 1);
  return m;
};

// ---------------- glTF props (Poly Haven 1k glTF) ----------------
const gl = new GLTFLoader();
const models = new Map<string, Promise<THREE.Group>>();
const ready = new Map<string, THREE.Group>();
/** start loading a Poly Haven model (models/<id>/<id>_1k.gltf); onReady gets the scene once */
export const model = (id: string, onReady: (g: THREE.Group) => void) => {
  let p = models.get(id);
  if (!p) {
    const h = hold("gltf " + id);
    p = new Promise<THREE.Group>((res) => gl.load(staticFile(`assets/models/${id}/${id}_1k.gltf`), (g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      ready.set(id, g.scene); res(g.scene); done(h);
    }, undefined, (e) => { console.error("gltf fail", id, e); res(new THREE.Group()); done(h); }));
    models.set(id, p);
  }
  const h2 = hold("gltf place " + id);
  p.then((g) => { onReady(g); done(h2); });
};

/** place copies of a model: list of [x, y, z, yaw, scale] under parent (static) */
export const scatterModel = (parent: THREE.Object3D, id: string, list: [number, number, number, number, number][]) =>
  model(id, (g) => {
    for (const [x, y, z, yaw, s] of list) {
      const c = g.clone(true); c.position.set(x, y, z); c.rotation.y = yaw; c.scale.setScalar(s);
      c.updateMatrixWorld(true); c.matrixAutoUpdate = false; c.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
      parent.add(c);
    }
    parent.updateMatrixWorld(true);
  });

// ---------------- HDRI environment ----------------
const envs = new Map<string, THREE.Texture>();
/** PMREM environment from a Poly Haven HDRI (hdri/<id>_2k.hdr); calls back once ready */
export const hdri = (renderer: THREE.WebGLRenderer, id: string, onReady: (t: THREE.Texture) => void) => {
  const e = envs.get(id);
  if (e) { onReady(e); return; }
  const h = hold("hdri " + id);
  new RGBELoader().load(staticFile(`assets/hdri/${id}_2k.hdr`), (t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(t);
    envs.set(id, rt.texture); t.dispose(); pm.dispose(); onReady(rt.texture); done(h);
  }, undefined, (err) => { console.error("hdri fail", id, err); done(h); });
};

/** instanced copies of a model's meshes. variants = each child mesh is its own variant (grass clumps, rock sets),
 *  re-centred on its own footprint and dropped to y = 0; else the whole model is copied as authored.
 *  list: [x, y, z, yaw, scale] */
export const instModel = (parent: THREE.Object3D, id: string, list: [number, number, number, number, number][], variants = false, fix?: (m: THREE.Material) => void) =>
  model(id, (g) => {
    g.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) meshes.push(m); });
    if (!meshes.length || !list.length) return;
    const pick = (i: number) => (variants ? [meshes[i % meshes.length]] : meshes);
    const per = new Map<THREE.Mesh, THREE.Matrix4[]>();
    list.forEach(([x, y, z, yaw, s], i) => {
      const base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s));
      for (const m of pick(i)) {
        let local = m.matrixWorld.clone();
        if (variants) {
          m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!, c = new THREE.Vector3(); b.getCenter(c);
          const rs = new THREE.Matrix4().extractRotation(m.matrixWorld);
          local = rs.multiply(new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z));
        }
        const arr = per.get(m) ?? []; arr.push(base.clone().multiply(local)); per.set(m, arr);
      }
    });
    for (const [m, arr] of per) {
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if (mat.transparent) { mat.transparent = false; mat.alphaTest = 0.45; mat.depthWrite = true; }
      fix?.(mat);
      const im = new THREE.InstancedMesh(m.geometry, mat, arr.length);
      arr.forEach((x, i) => im.setMatrixAt(i, x));
      im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false;
      parent.add(im);
    }
  });
