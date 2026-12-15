// Authored animal clips, as pose data applied on top of the rig's base clips (LESSONS 6 to 8; CHR-04, CHR-05, CHR-06).
//  curl:  a ball from the lying pose. The spine, neck and head bend round to one flank about the animal's up axis,
//         the head tips down onto the flank, the hind end and the tail swing the other way so the tail wraps the nose.
//         A slow breath (a 2 degree swell every 3.2 s) keeps it alive.
//  getup: a natural rise from lying, front first: the chest pushes up into a sit (fast, ease-out), the head leads,
//         then the rump rises into the stand. Built from held frames of Lie_Idle, Sit_Idle and Idle, never a clip
//         played backwards.
//  calm:  a closed mouth (jaw and tongue back to the rest pose) over any clip, for calm or cold beats.
// Bends are written in animal space (up = +Y, forward = +Z, side = +X), so they do not depend on each bone's own axes.
// The Labrador has no eyelid bone or shape key: eyes cannot close on this rig.
import * as THREE from "three";

/** one bend: bone, axis ("up" = turn about the animal's vertical, "pitch" = nose down about the chain's side), deg */
export type Bend = [bone: string, axis: "up" | "pitch", deg: number];
export type ClipRig = { curl: Bend[]; jaw: string[]; getup: { lie: string; sit: string; stand: string; frames: number } };

export const RIGS: Record<string, ClipRig> = {
  labrador: {
    curl: [
      // the raised neck is lowered first: an upright neck turned about the vertical only spins, it does not swing
      ["neck01", "pitch", 34], ["neck02", "pitch", 24],
      ["spine01", "up", 40], ["spine02", "up", 40], ["spine03", "up", 34], ["neck01", "up", 32], ["neck02", "up", 28],
      ["head", "up", 22], ["head", "pitch", 6],
      ["pelvis", "up", -22], ["tail01", "up", -30], ["tail02", "up", -24], ["tail03", "up", -24], ["tail04", "up", -22],
      ["tail05", "up", -20], ["tail06", "up", -18], ["tail07", "up", -16], ["tail08", "up", -14],
    ],
    jaw: ["jaw", "tongue"],
    getup: { lie: "Lie_Idle", sit: "Sit_Idle", stand: "Idle", frames: 30 },
  },
};

const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _pi = new THREE.Quaternion();
const _ax = new THREE.Vector3(), _rq = new THREE.Quaternion();

/** rotate one bone about a world axis by rad, keeping its parent */
const turnBone = (b: THREE.Object3D, axisWorld: THREE.Vector3, rad: number) => {
  b.parent!.getWorldQuaternion(_p);
  _pi.copy(_p).invert();
  _rq.setFromAxisAngle(axisWorld, rad);
  _q.copy(_pi).multiply(_rq).multiply(_p);
  b.quaternion.premultiply(_q);
  b.updateMatrixWorld(true);
};

/** curl by k in -1..1 (sign = which flank the head comes round to); t = frame, for the breath */
export const applyCurl = (rig: ClipRig, bones: Map<string, THREE.Object3D>, root: THREE.Object3D, k: number, t: number) => {
  if (!k) return;
  const side = Math.sign(k), w = Math.abs(k), breath = 1 + 0.07 * Math.sin((t / 96) * Math.PI * 2);
  root.updateMatrixWorld(true);
  const up = UP.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
  let heading = 0; // the front chain's accumulated turn, for the pitch axis
  for (const [name, axis, deg] of rig.curl) {
    const b = bones.get(name);
    if (!b?.parent) continue;
    const rad = THREE.MathUtils.degToRad(deg) * w * (name.startsWith("spine") ? breath : 1);
    if (axis === "up") {
      turnBone(b, up, side * rad);
      if (!name.startsWith("tail") && name !== "pelvis") heading += side * rad;
    } else {
      _ax.copy(fwd).applyAxisAngle(up, heading).cross(up).normalize(); // the chain's side axis: nose goes down
      turnBone(b, _ax, -rad);
    }
  }
};

/** closed mouth: jaw and tongue slerp back to their rest rotations by k (0..1) */
export const applyCalm = (rig: ClipRig, bones: Map<string, THREE.Object3D>, rest: Map<string, THREE.Quaternion>, k: number) => {
  if (k <= 0) return;
  for (const n of rig.jaw) {
    const b = bones.get(n), r = rest.get(n);
    if (b && r) { b.quaternion.slerp(r, Math.min(1, k)); b.updateMatrixWorld(true); }
  }
};

/** get-up weights at progress u (0..1): [lie, sit, stand] held-frame weights, plus the head lead (deg, nose up) */
export const getupMix = (u: number): { lie: number; sit: number; stand: number; lead: number } => {
  const x = Math.max(0, Math.min(1, u));
  if (x < 0.45) {
    const v = x / 0.45, e = 1 - (1 - v) ** 3; // fast push, ease-out
    return { lie: 1 - e, sit: e, stand: 0, lead: 14 * Math.sin(Math.PI * Math.min(1, v * 1.3)) };
  }
  const v = (x - 0.45) / 0.55, e = v * v * (3 - 2 * v);
  return { lie: 0, sit: 1 - e, stand: e, lead: 0 };
};

/** head lead during the get-up: the nose rises before the body */
export const applyLead = (bones: Map<string, THREE.Object3D>, root: THREE.Object3D, deg: number) => {
  const b = bones.get("head");
  if (!b?.parent || !deg) return;
  const q = root.getWorldQuaternion(new THREE.Quaternion());
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  turnBone(b, side, -THREE.MathUtils.degToRad(deg));
};
