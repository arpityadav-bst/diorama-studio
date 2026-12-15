// More scene_probe rules (probe_rules.mjs calls them): real-world scale, brand shot notes and labels, animal pose
// snaps and dead holds. FROZEN is render_qa's frozen-span length: the probe's hold rule uses the same number, so a
// hold the probe passes cannot fail QA as frozen (DRYRUN-2 row 15).
export const FROZEN = 12;
// real sizes in metres (DRYRUN-2 row 12): a person to the crown, the animal to the head top, vehicles by length
const REAL = { person: [1.5, 2.05], labrador: [0.55, 0.98], car: [3.5, 5.8], truck: [5.5, 13], loco: [6, 25], ship: [20, 420], boat: [2.5, 16], tug: [12, 45], train: [8, 30] };
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** subject id -> the shot ids it is judged in: its `shots`, plus every shot under one of its `words` (a script line
 *  that names a car makes the car a required subject of the shots under that line: DRYRUN-2 row 17) */
export const subjectShots = (plan) => {
  const out = {}, W = plan._words ?? [];
  for (const S of plan.subjects ?? []) {
    let shots = S.shots ? [...S.shots] : null;
    if (S.words?.length) {
      const want = S.words.map(norm), times = W.filter((w) => want.includes(norm(w.w))).map((w) => [w.s * plan.fps, w.e * plan.fps]);
      shots = [...new Set([...(shots ?? []), ...plan.shots.filter((s) => times.some(([a, b]) => a < s.b && b >= s.a)).map((s) => s.id)])];
    }
    if (shots) out[S.id] = shots;
  }
  return out;
};

export const moreRules = (plan, F, { hit, inTrans, shotOf, inView, scale, SH, R }) => {
  const unit = scale?.unit ?? plan.set?.unit ?? 1, range = (v, [a, b]) => v >= a && v <= b;
  // ---- scale: people, the animal and vehicles at real size against each other ----
  for (const c of plan.cast ?? []) {
    const r = c.keys?.[0], h = r ? r[10] + 0.12 - (Math.min(r[19], r[22]) - 0.07) : 1.74;
    if (!range(h * unit, REAL.person)) R.fail(`scale.${c.id}`, `${c.id} stands ${(h * unit).toFixed(2)} m tall (a person is ${REAL.person.join(" to ")} m)`, "cast keys are metres: hips about 0.98 m, head about 1.62 m above the feet; or set set.unit to the world's metres per unit");
  }
  if (plan.animal && REAL[plan.animal.kind]) {
    const h = plan.animal.scale * 1.27 * unit;
    if (!range(h, REAL[plan.animal.kind])) R.fail("scale.animal", `the ${plan.animal.kind} stands ${h.toFixed(2)} m to the head top (real: ${REAL[plan.animal.kind].join(" to ")} m)`, `set animal.scale near ${(0.75 / 1.27 / unit).toFixed(2)} (1.27 m at scale 1)`);
  }
  for (const v of plan.set?.vehicles ?? []) {
    const z = (scale?.sizes ?? []).find((q) => q[0] === v.id), want = REAL[v.kind];
    if (!z || !want) continue;
    const L = Math.max(z[1], z[3]) * unit;
    if (!range(L, want)) R.fail(`scale.${v.id}`, `${v.id} (${v.kind}) is ${L.toFixed(1)} m long (real: ${want.join(" to ")} m)`, "drop its length so the helper's real size applies, or set set.unit to the world's metres per unit");
  }
  if (!scale) R.warn("scale", "no DSCALE line from the page (vehicle sizes unchecked)");
  // ---- brand shot notes (subjects with at, size, hold) and labels ----
  for (const S of plan.subjects ?? []) {
    const shots = SH[S.id] ?? plan.shots.map((s) => s.id);
    const samp = F.filter((x) => shots.includes(shotOf(x.f).id) && !inTrans(x.f)), rs = samp.map((x) => (x.subj ?? []).find((q) => q[0] === S.id)?.[1]);
    if (S.pass) { // a passer must be seen for at least `hold` s (default 1) of the shots it is listed for
      const secs = (rs.filter((r) => r && inView(r)).length * (F[1] ? F[1].f - F[0].f : 2)) / plan.fps;
      if (secs + 0.05 < (S.hold ?? 1)) R.fail(`subject.${S.id}.pass`, `${S.id} is in view ${secs.toFixed(1)} s in shots ${shots.join(", ")} (needs ${S.hold ?? 1} s)`, "time its drive (set.vehicles drive a, b) inside those shots and aim the camera across its lane");
      continue;
    }
    if (S.at || S.size || S.hold) {
      let ok = 0;
      for (const r of rs) {
        if (!r || !inView(r)) continue;
        const cx = (Math.max(0, r[0]) + Math.min(1, r[2])) / 2, cy = (Math.max(0, r[1]) + Math.min(1, r[3])) / 2, h = Math.min(1, r[3]) - Math.max(0, r[1]);
        if ((!S.at || (Math.abs(cx - S.at[0]) <= 0.1 && Math.abs(cy - S.at[1]) <= 0.1)) && (!S.size || (h >= S.size * 0.7 && h <= S.size * 1.45))) ok++;
      }
      const secs = (ok * (F[1] ? F[1].f - F[0].f : 2)) / plan.fps, need = S.hold ?? 0;
      if (!ok || secs + 0.05 < need) R.fail(`brand.${S.id}`, `${S.id} sits at its shot note (spot ${S.at?.join(", ") ?? "any"}, size ${S.size ?? "any"}) for ${secs.toFixed(1)} s of the ${need} s asked, in shots ${shots.join(", ")}`, "frame it with cam.place { on, at, size } in those shots, or lengthen them");
    }
    if (S.label) {
      const hs = rs.filter((r) => r && inView(r)).map((r) => Math.min(1, r[3]) - Math.max(0, r[1])).sort((a, b) => a - b), med = hs[hs.length >> 1] ?? 0, min = S.min ?? 0.15;
      if (med < min) R.fail(`label.${S.id}`, `label ${S.id} is ${(med * 100).toFixed(0)}% of the frame height in its close-up (at least ${min * 100}% to read)`, "move the camera in (cam.place size) or enlarge the decal");
    }
  }
  // ---- animal pose snaps and dead holds ----
  let prev = null, still = [];
  const flush = () => { if (still.length && still[still.length - 1].f - still[0].f >= FROZEN) hit("hold", shotOf(still[0].f).id, still[0].f, `frames ${still[0].f} to ${still[still.length - 1].f}: a still camera on a still scene for ${((still[still.length - 1].f - still[0].f) / plan.fps).toFixed(1)} s (render_qa fails ${FROZEN} frames as frozen)`, "let cam.frame or cam.place drift (default), add a push-in to cam.look, or move something in the shot"); still = []; };
  for (const x of F) {
    if (prev && !inTrans(x.f) && !inTrans(prev.f) && shotOf(prev.f) === shotOf(x.f)) {
      const dt = x.f - prev.f, a = x.animal, b = prev.animal;
      if (a?.ah && b?.ah && a.rect && inView(a.rect) && Math.abs(a.ah - b.ah) / Math.max(a.ah, b.ah) > 0.2 / Math.max(1, dt / 2)) hit("pose", "animal.snap", x.f, `the animal's height jumps ${(b.ah * 100).toFixed(0)} to ${(a.ah * 100).toFixed(0)} cm in ${dt} frames (a pose snap)`, "bridge the change: getUp from lying, a stand-up blend from a sit (automatic), or a longer fade on the beat");
      const cam = Math.hypot(x.cam[0] - prev.cam[0], x.cam[1] - prev.cam[1], x.cam[2] - prev.cam[2]) / dt > 0.0005 || x.cam[3] * prev.cam[3] + x.cam[4] * prev.cam[4] + x.cam[5] * prev.cam[5] < 0.9999995;
      const acts = (x.cast ?? []).some((c) => { const q = (prev.cast ?? []).find((p) => p.id === c.id); return q && Math.hypot(c.base[0] - q.base[0], c.base[1] - q.base[1]) > 0.004 * dt; }) || (a && b && (Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1]) > 0.004 * dt || a.rate > 0.08));
      const subj = (x.subj ?? []).some(([id, r]) => { const q = (prev.subj ?? []).find((p) => p[0] === id)?.[1]; return r && q && Math.abs(r[0] - q[0]) + Math.abs(r[1] - q[1]) > 0.001 * dt; });
      if (!cam && !acts && !subj) { if (!still.length) still.push(prev); still.push(x); } else flush();
    } else flush();
    prev = x;
  }
  flush();
};
