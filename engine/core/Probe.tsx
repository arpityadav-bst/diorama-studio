// Probe composition for doctor.mjs: one lit three.js scene (shadowed box on a floor, standard materials) so the
// WebGL backend test and the seconds-per-frame test render real GPU work. A black or blank still means the backend
// failed. No assets, no network.
import React from "react";
import { useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";

const Scene: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <>
      <color attach="background" args={["#87a7c9"]} />
      <hemisphereLight args={["#dcecff", "#b49a78", 1.2]} />
      <directionalLight position={[3, 6, 4]} intensity={3} castShadow shadow-mapSize={[2048, 2048]} />
      <mesh rotation={[0.4, f * 0.05, 0]} position={[0, 1, 0]} castShadow>
        <boxGeometry args={[1.2, 1.2, 1.2]} />
        <meshStandardMaterial color="#d08a4c" roughness={0.6} />
      </mesh>
      {Array.from({ length: 60 }, (_, i) => (
        <mesh key={i} position={[(i % 10) - 4.5, 0.2, -Math.floor(i / 10) - 1]} castShadow receiveShadow>
          <icosahedronGeometry args={[0.3, 3]} />
          <meshStandardMaterial color={i % 2 ? "#7d8048" : "#b07a62"} roughness={0.8} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#8f8f55" roughness={1} />
      </mesh>
    </>
  );
};

export const PROBE_FRAMES = 30;
export const Probe: React.FC = () => (
  <ThreeCanvas width={1080} height={1920} shadows camera={{ fov: 40, position: [0, 2.2, 6] }}>
    <Scene />
  </ThreeCanvas>
);
