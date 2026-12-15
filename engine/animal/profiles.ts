// Rig profiles: what the engine needs to know about one rigged animal file. Clip names, the clip-frame ranges the
// beat macros play (the authored curl, get-up and calm poses are in clips.ts), gait lengths (metres per cycle at scale 1) and the bones used for centring and focus.
// The Labrador is the FeralMotion "Labrador" (Fab, Standard License): fetched per user, never shipped.
import ANIMALS from "../../config/animals.json";

export type Profile = {
  base: string[]; idle: string; walk: string; trot: string;
  walkM: number; walkFrames: number; trotM: number; trotFrames: number;
  /** walk clip rate cap: above it the gait blends into the trot (LESSONS 10) */
  walkCap: number;
  lieDown: [clip: string, c0: number, c1: number][]; lieIdle: string;
  look?: { src: string; left: number; right: number; down: number }; turn?: { src: string; left: number; right: number };
  bones: { head: string; pelvis: string; chest: string }; midStand: number; centre: number; headPull: number;
  joints: number;
  /** clips that also play as additive layers over the current pose (clip beats with these keep a sit or a lie) */
  layers?: string[];
  /** the pose each clip starts and ends in (config/animals.json): a standing clip after a sit gets a stand-up bridge */
  poses: Record<string, [start: Pose, end: Pose]>;
};
export type Pose = "stand" | "sit" | "lie";
export const PROFILES: Record<string, Profile> = {
  labrador: {
    base: ["Idle", "Walk", "Trot", "Sit", "Sit_Idle", "Lie_Down", "Lie_Idle", "Shake"], idle: "Idle", walk: "Walk", trot: "Trot",
    walkM: 0.98 * (32 / 30), walkFrames: 32, trotM: 3.43 * (28 / 30), trotFrames: 28, walkCap: 1.25,
    lieDown: [["Sit", 10, 40], ["Lie_Down", 8, 60]], lieIdle: "Lie_Idle",
    look: { src: "Look", left: 2, right: 3, down: 5 }, turn: { src: "Turn", left: 2, right: 3 },
    bones: { head: "head", pelvis: "pelvis", chest: "spine03" }, midStand: -0.155, centre: 0.75, headPull: 0.6,
    joints: 47, layers: ["Look"],
    poses: Object.fromEntries(Object.entries(ANIMALS.kinds.labrador.clips).map(([k, v]) => [k, v.split(">") as [Pose, Pose]])),
  },
};
