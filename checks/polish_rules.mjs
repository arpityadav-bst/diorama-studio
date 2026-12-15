// The polish baseline check (LESSONS 62): the post chain and light rig the probe's page actually built (its DPOST
// line, engine/core/Video.tsx and world.ts) against engine/core/baseline.json. A look or plan.polish may tune a value
// inside its range; anything outside it, a missing pass, a flat tone map, grain off or motion blur outside whips fails.
import fs from "fs";

const B = JSON.parse(fs.readFileSync(new URL("../engine/core/baseline.json", import.meta.url), "utf8"));
const inR = (v, [a, b]) => Number.isFinite(v) && v >= a - 1e-6 && v <= b + 1e-6;

export const polishRules = (plan, D, R) => {
  const fix = "the chain comes from engine/core/polish.ts: tune it in plan.polish or the look's preset inside engine/core/baseline.json, never below it";
  if (!D) { R.fail("polish.scan", "the probe logged no DPOST line", "rerun scene_probe with the current engine (core/Video.tsx logs DPOST in scan mode)"); return; }
  const bad = (id, msg) => R.fail(`polish.${id}`, msg, fix);
  const ao = D.ao ?? {};
  if (!inR(ao.intensity, B.ao.intensity)) bad("ao.intensity", `contact occlusion intensity ${ao.intensity}, the baseline is ${B.ao.intensity.join(" to ")}`);
  if (!inR(ao.aoSamples, B.ao.aoSamples)) bad("ao.samples", `${ao.aoSamples} occlusion samples, the baseline is ${B.ao.aoSamples.join(" to ")}`);
  for (const r of ao.radiusAt ?? [NaN]) if (!inR(r, B.ao.radius)) bad("ao.radius", `occlusion radius ${r} m, the baseline is ${B.ao.radius.join(" to ")} m`);
  if (!inR(D.lens?.maxCoC, B.dof.maxCoC)) bad("dof", `lens blur maxCoC ${D.lens?.maxCoC}, the baseline is ${B.dof.maxCoC.join(" to ")} (soft backgrounds, focus on the subject)`);
  if (!inR(D.lens?.nearScale, B.dof.nearScale)) bad("dof.near", `near blur ${D.lens?.nearScale}, the baseline is ${B.dof.nearScale.join(" to ")}`);
  if (!inR(D.bloom?.intensity, B.bloom.intensity)) bad("bloom", `bloom ${D.bloom?.intensity}, the baseline is ${B.bloom.intensity.join(" to ")}`);
  if (!inR(D.bloom?.threshold, B.bloom.threshold)) bad("bloom.threshold", `bloom threshold ${D.bloom?.threshold}, the baseline is ${B.bloom.threshold.join(" to ")}`);
  if (D.tone !== B.tone) bad("tone", `tone map ${D.tone}, the baseline is ${B.tone}`);
  if (JSON.stringify(D.mb) !== JSON.stringify(B.motionBlur)) bad("mb", `motion blur on ${D.mb}, the baseline is ${B.motionBlur.join(", ")} only`);
  for (const [m, F] of Object.entries(D.film ?? {})) {
    for (const k of ["sat", "contrast", "vig", "fade"]) if (!inR(F[k], B.grade[k])) bad(`grade.${m}.${k}`, `mood ${m}: ${k} ${F[k]}, the baseline is ${B.grade[k].join(" to ")}`);
    if (!inR(F.grain * D.grain, B.grade.grain)) bad(`grade.${m}.grain`, `mood ${m}: grain ${(F.grain * D.grain).toFixed(4)}, the baseline is ${B.grade.grain.join(" to ")}`);
  }
  const rig = D.rig ?? {};
  if (rig.shadowMap < B.light.shadowMap || !rig.castShadow) bad("light.shadow", `sun shadows ${rig.castShadow ? rig.shadowMap : "off"}, the baseline is a ${B.light.shadowMap} map`);
  if (!inR(rig.shadowRadius, B.light.shadowRadius)) bad("light.soft", `shadow softness ${rig.shadowRadius}, the baseline is ${B.light.shadowRadius.join(" to ")}`);
  if (B.haze && !rig.fog) bad("haze", "no fog haze to the horizon");
  for (const [m, L] of Object.entries(rig.moods ?? {})) {
    for (const el of L.sunEl ?? []) if (!inR(el, B.light.sunEl)) bad(`light.${m}.sun`, `mood ${m}: the sun is ${el} degrees up, the baseline is ${B.light.sunEl.join(" to ")} (one low sun)`);
    if (!inR(L.hemiI, B.light.hemiI)) bad(`light.${m}.fill`, `mood ${m}: sky fill ${L.hemiI}, the baseline is ${B.light.hemiI.join(" to ")}`);
    if (!inR(L.envI, B.light.envI)) bad(`light.${m}.env`, `mood ${m}: reflections ${L.envI}, the baseline is ${B.light.envI.join(" to ")}`);
  }
  R.note(`polish: AO ${ao.radiusAt?.map((r) => r.toFixed(2)).join("-")} m, lens ${D.lens?.maxCoC}, bloom ${D.bloom?.intensity}, ${Object.keys(D.film ?? {}).length} moods graded`);
};
