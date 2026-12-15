// The one composition every video renders: the plan's world through the polish baseline (core/polish.ts and
// baseline.json, LESSONS 62: N8AO contact occlusion scaled to the subject distance, camera motion blur ONLY inside
// whip pans, lens blur focused on the subject, gentle bloom, Neutral tone map, the film grade per mood, static grain),
// then the text overlay, captions and the audio. A look or plan.polish tunes it inside its range, never drops it.
import React, { useEffect, useMemo, useRef, useState } from "react";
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
import { lens, bloom, ao as aoCfg, aoRadius, film, grainK, motionBlurOn, postReport, BASE } from "./polish";

let SCAN = false, reported = false; // the scene probe (checks/scene_probe.mjs) renders with scan: true

const makeBloom = (H: number) => {
  const o = bloom(), b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: o.intensity, luminanceThreshold: o.threshold, luminanceSmoothing: 0.25, mipmapBlur: true, levels: o.levels, radius: o.radius });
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
    Object.assign(ao.configuration, { aoRadius: aoRadius(4), ...aoCfg(), gammaCorrection: false, halfRes: false });
    return {
      ao, mb: new MotionBlurEffect(), lens: new LensBlur(lens()), bloom: makeBloom(P.height),
      tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), film: new FilmGradeEffect(),
    };
  }, [camera, scene, P]);
  useEffect(() => () => fx.ao.dispose(), [fx]);
  const lensRef = useRef<(r: ReturnType<World["update"]>) => void>(() => {});
  useEffect(() => {
    const h = delayRender("assets redraw");
    // models land after this frame's React render, and their textures after them: pose the world again, then draw
    whenIdle(() => whenLoaded(() => whenIdle(() => requestAnimationFrame(() => { lensRef.current(world.update(f, camera as THREE.PerspectiveCamera, scene)); advance(performance.now()); if (SCAN) scanFrame(f, world, camera as THREE.PerspectiveCamera); const miss = missingParts(); if (miss.length) console.log(`DS_MISS ${f} ${miss.join(",")}`); continueRender(h); }))));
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
  // the lens and contact shadows follow the world's frame; the redraw after loading applies them again, or a tab's first
  // frame keeps a focus picked before its models landed (render_qa spikes at chunk and tab starts)
  const lensTo = (r: ReturnType<World["update"]>) => {
    fx.ao.configuration.aoRadius = aoRadius(r.focus); // contact shadows at the subject's scale (a pot, a tank, a street)
    fx.lens.focus = r.focus; fx.lens.cInf = r.cInf; fx.lens.tilt = r.tilt; fx.lens.band = r.band;
  };
  const r = world.update(f, camera as THREE.PerspectiveCamera, scene);
  const tr = transAt(f);
  fx.mb.set(camera as THREE.PerspectiveCamera, viewProj(camAt(f - 0.5, f)), motionBlurOn(tr?.kind) ? 1.0 : 0);
  lensTo(r); lensRef.current = lensTo;
  if (tr) fx.film.set(film(moodLook(shotAt(tr.at - 1).mood).film), film(moodLook(shotAt(tr.at).mood).film), smooth((f - (tr.at - tr.h)) / (2 * tr.h)), f);
  else fx.film.set(film(moodLook(r.mood).film), film(moodLook(r.mood).film), 0, f);
  if (SCAN && !reported) { reported = true; postReport({ ao: { ...fx.ao.configuration, radiusAt: [aoRadius(0.4), aoRadius(10)] }, lens: lens(), bloom: { intensity: fx.bloom.intensity, threshold: fx.bloom.luminanceMaterial.threshold },
    tone: fx.tone.mode === ToneMappingMode.NEUTRAL ? "NEUTRAL" : String(fx.tone.mode), grain: GRAIN.k, mb: BASE.motionBlur, film: Object.fromEntries(Object.keys(P.moods).map((m) => [m, film(moodLook(m).film)])), rig: world.rig() }); }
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
  GRAIN.k = grainK(P.grain ?? 0.45); // plan.grain tunes it inside the baseline, never off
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
