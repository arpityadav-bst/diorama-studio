// Creature rules for every archetype (scene_probe calls them; the page side is engine/creature/herd.ts scan()). The
// Labrador's leg rules (blender-lab/qa-eye DOG-LEG-RULES) made general: a planted foot never slides (3 cm on a dog,
// scaled by size), no leg stretched past its bones (2%), no middle joint folded flat, no pose snapping between
// samples, no two members of a group passing into each other, and every species at its real size.
const TOL = { slide: 0.03 / 0.7, stretch: 0.02, angle: 22, pop: 0.9 };

export const creatureRules = (plan, frames, R) => {
  const shotOf = (f) => plan.shots.find((s) => f >= s.a && f < s.b) ?? plan.shots[plan.shots.length - 1];
  const worst = new Map(), put = (id, val, f, msg, fix) => { const w = worst.get(id); if (!w || val > w.val) worst.set(id, { val, f, msg, fix }); };
  const prev = new Map(), seenScale = new Set();
  for (const x of frames) {
    for (const H of x.crt ?? []) {
      const shot = shotOf(x.f).id, sz = Math.max(0.05, H.size);
      if (!seenScale.has(H.id)) {
        seenScale.add(H.id);
        if (H.size < H.real[0] || H.size > H.real[1]) put(`creature.${H.id}.scale`, 1, x.f, `${H.id} (${H.sp}) is ${H.size} m, its real range is ${H.real.join(" to ")} m`, "drop `scale` from the creature, or fix the preset size in config/species.json");
      }
      if (H.mem.length > 1 && H.minD < H.rad * 1.6) put(`creature.${H.id}.through.${shot}`, H.rad * 2 - H.minD, x.f, `two members of ${H.id} are ${H.minD} m apart (bodies ${(H.rad * 2).toFixed(2)} m wide): they pass into each other`, "spread the group (`spread`) or lower `count`; the track's spacing must hold (engine/creature/track.ts)");
      for (const M of H.mem) {
        if (M.st > TOL.stretch * sz) put(`creature.${H.id}.stretch.${shot}`, M.st, x.f, `a leg of ${H.id}:${M.k} falls ${(M.st * 100).toFixed(1)} cm short of its foot`, "the body rides too high or a step came late: check the species' body.y and leg bones, or the gait's stride");
        if (M.ang < TOL.angle) put(`creature.${H.id}.joint.${shot}`, TOL.angle - M.ang, x.f, `a leg joint of ${H.id}:${M.k} folds to ${M.ang} deg`, "the foot landed under the hip: check the species' leg `at` and bones");
        const key = `${H.id}:${M.k}`, p = prev.get(key);
        if (p && x.f - p.f <= 4) {
          M.feet.forEach((ft, i) => { const q = p.feet[i]; if (q && ft[3] === 1 && q[3] === 1) { const d = Math.hypot(ft[0] - q[0], ft[2] - q[2]); if (d > TOL.slide * sz) put(`creature.${H.id}.slide.${shot}`, d, x.f, `a planted foot of ${key} slides ${(d * 100).toFixed(1)} cm`, "planted feet are locked in engine/creature/feet.ts: a slide is an engine bug, not a plan fix"); } });
          const rel = (m) => [m.head[0] - m.body[0], m.head[1] - m.body[1], m.head[2] - m.body[2]], a = rel(M), b = rel(p), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          if (d > TOL.pop * sz * ((x.f - p.f) / 2)) put(`creature.${H.id}.pop.${shot}`, d, x.f, `${key}'s head jumps ${d.toFixed(2)} m against its body between frames ${p.f} and ${x.f}`, "an act switched without easing: give the acts more room, or check the act's head target");
        }
        prev.set(key, { f: x.f, feet: M.feet, head: M.head, body: M.body });
      }
    }
  }
  for (const [id, w] of worst) R.fail(id, `${w.msg} (worst at frame ${w.f})`, w.fix);
  return worst.size;
};
