// Mesh interpenetration (LESSONS 60): no two solid objects pass into each other on any sampled frame, whatever they
// are (a frond through its pot's wall, a crate in a table, a car in a building, a lid in its box). The page side is
// engine/core/overlap.ts (point-in-mesh tests on both objects' surface samples, every 10th frame); seating in
// engine/world/seat.ts settles parts before the first frame, so a FAIL here is a plan or model problem to fix at its
// source: move the part, give it `seat: true`, or fix the model. A part sliding inside the part that carries it (a
// water bar in its window) is not an overlap.
export const OVERLAP = { tol: 0.006, pierce: 0.002, points: 3 }; // deeper than 6 mm, or through a thin wall by 2 mm, at 3 or more samples

export const overlapRules = (plan, frames, R) => {
  const shotOf = (f) => plan.shots.find((s) => f >= s.a && f < s.b) ?? plan.shots[plan.shots.length - 1];
  const worst = new Map();
  let sampled = 0;
  for (const x of frames) {
    if (!x.olap) continue;
    sampled++;
    for (const [a, b, d0, n, pierce = 0] of x.olap) {
      if (n < OVERLAP.points || (d0 <= OVERLAP.tol && pierce <= OVERLAP.pierce)) continue;
      const d = Math.max(d0, pierce);
      const id = `overlap.${a}~${b}`, w = worst.get(id), shot = shotOf(x.f).id; // one line per pair, with every shot it shows in
      if (!w) worst.set(id, { d, f: x.f, n, a, b, shots: [shot] });
      else { if (!w.shots.includes(shot)) w.shots.push(shot); if (d > w.d) Object.assign(w, { d, f: x.f, n }); }
    }
  }
  if (!sampled) R.fail("overlap.scan", "the probe measured no interpenetration (no olap samples)", "rerun scene_probe with the current engine (engine/core/scan.ts logs olap every 10th frame)");
  for (const [id, w] of worst) R.fail(id, `${w.a} passes ${(w.d * 100).toFixed(1)} cm into ${w.b}${w.d < OVERLAP.tol ? " (through a thin wall)" : ""} (deepest at frame ${w.f}, ${w.n} points; shots ${w.shots.slice(0, 4).join(", ")}${w.shots.length > 4 ? ` and ${w.shots.length - 4} more` : ""})`,
    "move one of them in plan.json, or let seating place it (solids are seated unless `seat: false`); a model that overlaps itself is fixed at its source");
  return sampled;
};
