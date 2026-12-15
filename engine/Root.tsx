// Compositions: Video (any plan; the video folder is served at public/v by render.mjs) and Probe (doctor.mjs).
import React from "react";
import { Composition, staticFile } from "remotion";
import { Video, VideoProps } from "./core/Video";
import { Probe, PROBE_FRAMES } from "./core/Probe";
import { fetchPlan } from "./core/plan";

export const Root: React.FC = () => (
  <>
    <Composition id="Video" component={Video} durationInFrames={30} fps={30} width={1080} height={1920} defaultProps={{ plan: "v/plan.json" } as VideoProps}
      calculateMetadata={async ({ props }: { props: VideoProps }) => {
        const p = await fetchPlan(props.plan ?? "v/plan.json");
        return { durationInFrames: p.frames, fps: p.fps, width: p.width, height: p.height };
      }} />
    <Composition id="Probe" component={Probe} durationInFrames={PROBE_FRAMES} fps={30} width={1080} height={1920} />
  </>
);
void staticFile;
