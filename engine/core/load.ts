// glTF loading for plan files (props, animal; pass a served URL from vfile()). Every load holds a Remotion
// render handle, and whenLoaded() lets the composition draw once more after the last file lands (like assets.ts).
import * as THREE from "three";
import { continueRender, delayRender } from "remotion";
import { GLTFLoader, GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

let pending = 0; const idle: (() => void)[] = [];
export const whenLoaded = (f: () => void) => { if (pending === 0) f(); else idle.push(f); };
/** true once every glTF and held texture has landed (world/seat.ts seats parts only then) */
export const allLoaded = () => pending === 0;
/** a load the first frame must wait for (a decal texture until it is placed on its host: DRYRUN-4 row 12). The
 *  frame's redraw waits in whenLoaded, so no frame is drawn before it lands; returns the release function. */
export const hold = (label: string, ms = 170000) => {
  pending++;
  const h = delayRender(label, { timeoutInMilliseconds: ms });
  let done = false;
  return () => { if (done) return; done = true; continueRender(h); if (--pending === 0) idle.splice(0).forEach((f) => f()); };
};
const cache = new Map<string, Promise<GLTF>>();
export const glb = (file: string, onReady: (g: GLTF) => void) => {
  let p = cache.get(file);
  if (!p) {
    pending++;
    const h = delayRender("glb " + file, { timeoutInMilliseconds: 170000 });
    p = new GLTFLoader().loadAsync(file);
    p.then(() => undefined, (e) => console.error("glb fail", file, e)).finally(() => {
      continueRender(h);
      if (--pending === 0) idle.splice(0).forEach((f) => f());
    });
    cache.set(file, p);
  }
  p.then((g) => { try { onReady(g); } catch (e) { console.error("glb onReady fail", file, String(e), (e as Error).stack?.slice(0, 300)); } }, () => undefined);
};
/** soft radial sprite texture (glows, puffs) */
let soft: THREE.CanvasTexture | null = null;
export const softTex = () => {
  if (soft) return soft;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.45, "rgba(255,255,255,0.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  soft = new THREE.CanvasTexture(c); soft.colorSpace = THREE.SRGBColorSpace;
  return soft;
};
