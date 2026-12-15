// What a drawn frame must contain (DRYRUN-4 row 12): every plan decal placed with its texture, every placed model
// landed. Video.tsx logs `DS_MISS <frame> <list>` for a frame drawn without them; render.mjs saves the lines to
// work/missing.json and render_qa fails on any (a pale flash in the hook was decals missing on frames 0 to 3).
import * as THREE from "three";
import { PLAN } from "./plan";
import { NODES } from "../world/registry";

export const missingParts = (): string[] => {
  const out: string[] = [];
  for (const D of PLAN?.decals ?? []) {
    const n = NODES.get(D.id);
    if (!n) { out.push(`decal:${D.id}`); continue; }
    const m = (n.obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.map?.image) out.push(`texture:${D.id}`);
  }
  const S = PLAN?.set as { models?: { id: string }[] } | undefined;
  for (const M of S?.models ?? []) if (!NODES.has(M.id)) out.push(`model:${M.id}`);
  return out;
};
