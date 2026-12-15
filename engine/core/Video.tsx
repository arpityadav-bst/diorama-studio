// The one composition every video renders: the plan's world through the diorama post chain (N8AO contact occlusion,
// camera motion blur ONLY inside whip pans, lens blur maxCoC 5 focused on the subject, gentle bloom, Neutral tone
// map, the film grade per mood), then the text overlay, captions and the audio. Defaults from LESSONS 1.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, Audio, continueRender, delayRender, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { LensBlur } from "./lensblur";
import { whenIdle } from "./assets";
import { MotionBlurEffect, FilmGradeEffect, GRAIN } from "./post2";
import { whenLoaded } from "./load";
import { missingParts } from "./ready";
import { PLAN, loadPlan, smooth, vfile } from "./plan";
import { World } from "./world";
import { shotAt, transAt } from "./timeline";
import { camAt, viewProj } from "./camera";
import { moodLook } from "../looks/diorama/presets";
import { Overlay } from "../text/Overlay";
import { Captions } from "../text/Captions";
import { loadFonts, loadBrandFonts } from "../text/fonts";
import { scanFrame } from "./scan";

let SCAN = false; // the scene probe (checks/scene_probe.mjs) renders with scan: true

export const LENS = { maxCoC: 5, nearScale: 0.6 };
const makeBloom = (H: number) => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.4, luminanceThreshold: 0.92, luminanceSmoothing: 0.25, mipmapBlur: true, levels: 6, radius: 0.7 });
  const mip = b.mipmapBlurPass, setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((H * w) / Math.max(h, 1)), H);
  return b;
};

const Inner: React.FC = () => {
  const f = useCurrentFrame(), P = PLAN!;
  const { camera, scene, gl, advance } = useThree();
  const world = useMemo(() => new World(gl), [gl]);
  const fx = useMemo(() => {
    const ao = new N8AOPostPass(scene, camera, P.width, P.height);
    Object.assign(ao.configuration, { aoRadius: 0.6, distanceFalloff: 0.6, intensity: 2.4, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 10, gammaCorrection: false, halfRes: false });
    return {
      ao, mb: new MotionBlurEffect(), lens: new LensBlur(LENS), bloom: makeBloom(P.height),
      tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), film: new FilmGradeEffect(),
    };
  }, [camera, scene, P]);
  useEffect(() => () => fx.ao.dispose(), [fx]);
  useEffect(() => {
    const h = delayRender("assets redraw");
    // models land after this frame's React render, and their textures after them: pose the world again, then draw
    whenIdle(() => whenLoaded(() => whenIdle(() => requestAnimationFrame(() => { world.update(f, camera as THREE.PerspectiveCamera, scene); advance(performance.now()); if (SCAN) scanFrame(f, world, camera as THREE.PerspectiveCamera); const miss = missingParts(); if (miss.length) console.log(`DS_MISS ${f} ${miss.join(",")}`); continueRender(h); }))));
  }, [f, advance, world, camera, scene]);
  const post = useMemo(() => (
    <EffectComposer multisampling={4}>
      <primitive object={fx.ao} dispose={null} />
      <primitive object={fx.mb} dispose={null} />
      <primitive object={fx.lens.pre} dispose={null} />
      <primitive object={fx.lens.main} dispose={null} />
      <primitive object={fx.bloom} dispose={null} />
      <primitive object={fx.tone} dispose={null} />
      <primitive object={fx.film} dispose={null} />
    </EffectComposer>
  ), [fx]);
  const r = world.update(f, camera as THREE.PerspectiveCamera, scene);
  const tr = transAt(f);
  fx.mb.set(camera as THREE.PerspectiveCamera, viewProj(camAt(f - 0.5, f)), tr && (tr.kind === "whip" || tr.kind === "push") ? 1.0 : 0);
  fx.lens.focus = r.focus;
  fx.lens.cInf = r.cInf;
  fx.lens.tilt = r.tilt; fx.lens.band = r.band;
  if (tr) fx.film.set(moodLook(shotAt(tr.at - 1).mood).film, moodLook(shotAt(tr.at).mood).film, smooth((f - (tr.at - tr.h)) / (2 * tr.h)), f);
  else fx.film.set(moodLook(r.mood).film, moodLook(r.mood).film, 0, f);
  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

export type VideoProps = { plan?: string; dpr?: number; captions?: boolean; audio?: boolean; scan?: boolean };
export const Video: React.FC<VideoProps> = ({ plan, dpr, captions = true, audio = true, scan = false }) => {
  loadFonts();
  SCAN = scan;
  const [ok, setOk] = useState(!!PLAN);
  const [h] = useState(() => (PLAN ? null : delayRender("plan mount")));
  useEffect(() => { loadPlan(plan).then(() => setOk(true)); }, [plan]);
  useEffect(() => { if (ok && h !== null) continueRender(h); }, [ok, h]);
  if (!ok || !PLAN) return null;
  const P = PLAN;
  if (P.grain !== undefined) GRAIN.k = P.grain;
  loadBrandFonts(P.brand, vfile);
  return (
    <AbsoluteFill data-zone-root style={{ background: P.background ?? "#c9bfa9" }}>
      <ThreeCanvas width={P.width} height={P.height} {...(dpr ? { dpr } : {})} shadows
        gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }} camera={{ fov: 40, near: 0.05, far: 1500 }}>
        <Inner />
      </ThreeCanvas>
      <Overlay />
      {captions && P.words ? <Captions /> : null}
      {audio && !scan && P.audio ? <Audio src={vfile(P.audio)} /> : null}
    </AbsoluteFill>
  );
};
