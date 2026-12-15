// Inverted-hull ink outline for (skinned) meshes: back faces pushed out a constant number of output pixels along the
// screen-space normal, so a 3D animal reads as one of the drawn cast.
import * as THREE from "three";

export const INK = "#241726";
/** inverted hull for a (skinned) mesh: back faces pushed out by `px` output pixels along the screen-space normal */
export const inkMaterial = (px: number, color = INK, W = 1080, H = 1920) => {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uInk = { value: px }; sh.uniforms.uW = { value: W }; sh.uniforms.uH = { value: H };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uInk, uW, uH;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        { vec3 on = objectNormal;
          #ifdef USE_INSTANCING
          on = mat3(instanceMatrix) * on; // instanced creatures (engine/creature/herd.ts)
          #endif
          vec3 vn = normalize(normalMatrix * on); vec2 d = (projectionMatrix * vec4(vn, 0.0)).xy;
          float L = length(d); if (L > 1e-5) gl_Position.xy += d / L * uInk * gl_Position.w * vec2(2.0 / uW, 2.0 / uH); }`);
    // MeshBasic only computes objectNormal with an envmap or skinning: force the normal chunks in
    if (!sh.vertexShader.includes("skinnormal_vertex")) sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <beginnormal_vertex>\n#include <begin_vertex>");
  };
  m.customProgramCacheKey = () => "dogink" + px + "_" + W;
  return m;
};

