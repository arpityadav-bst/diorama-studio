// The scene probe's rules over the sampled frames (thresholds from qa-eye's qaconfig.py where it has one).
// Hits on consecutive samples merge into one frame range; single-sample ground hits are dropped (as in qa-eye).
// Ids carry the shot, never a frame (`<rule>.<what>.<shot id>`), so accepted.json entries survive a retime
// (DRYRUN-3 row 14). Safe areas come from engine/text/layout.json. Scale, brand shot notes, pose snaps
// and holds are in probe_more.mjs.
import fs from "fs";
import { transitions } from "../engine/runstate.mjs";
import { moreRules, subjectShots, FROZEN } from "./probe_more.mjs";
import { staticHeroRules, stallRules, indoorRules, endcardRules, whipCaptionRules, endcardSubjectRules, propRules, nameBeatRules } from "./story_rules.mjs";
const LAYOUT = JSON.parse(fs.readFileSync(new URL("../engine/text/layout.json", import.meta.url), "utf8"));

const TH = {
  ground: 0.03, groundMajor: 0.06,              // qa-eye: floating / sinking 3 cm, major 6 cm
  castGround: 0.08,                              // cast cards: the sole is estimated from ankle keys (about 2 cm)
  overlap: 0.05,                                 // interpenetration major 5 cm; +10 cm because the capsules are coarse
  near: 0.3,                                     // effects and geometry stay 0.3 m from the lens (LESSONS 14)
  camPos: 0.3, camAim: 6,                        // per frame, inside a shot (qa-eye camera)
  safe: LAYOUT.safe, cap: LAYOUT.cap,           // from layout.json
  speck: 0.06, blob: 0.8,                        // subject height share of the frame, shot median
  edge: 0.02, edgeRun: 4,                        // union framing: an actor cut by more than 2% for 4 samples
  hold: FROZEN, slowTrot: 0.55,
};

export const rules = (plan, F, segs, step, R, scale) => {
  const SH = subjectShots(plan); // subject id -> the shots it is judged in (its shots, or the shots under its words)
  const T = transitions(plan, plan._cuts ?? []), inTrans = (f, pad = 2) => T.some((t) => f >= t.at - t.h - pad && f <= t.at + t.h + pad);
  const shotOf = (f) => plan.shots.find((s) => f >= s.a && f < s.b) ?? plan.shots[plan.shots.length - 1];
  const hits = new Map();
  const hit = (rule, what, f, detail, fix) => { const k = `${rule}.${what}`; if (!hits.has(k)) hits.set(k, []); hits.get(k).push({ f, detail, fix }); };
  const inView = (r) => r && r[2] > 0 && r[0] < 1 && r[3] > 0 && r[1] < 1;
  const cut = (r) => r && (r[0] < -TH.edge || r[1] < -TH.edge || r[2] > 1 + TH.edge || r[3] > 1 + TH.edge);
  // a box past both edges of one axis is a deliberate macro on part of the subject (the pot's water window), not a cut
  const macro = (r) => r && ((r[0] < -TH.edge && r[2] > 1 + TH.edge) || (r[1] < -TH.edge && r[3] > 1 + TH.edge));
  let prev = null;
  for (const x of F) {
    const f = x.f, tr = inTrans(f);
    // ground contact (WLD-09)
    if (x.animal?.rect && inView(x.animal.rect)) {
      const [first, hard] = x.animal.sup, fl = x.animal.low - first, sk = hard - x.animal.low;
      if (fl > TH.groundMajor) hit("ground", "animal.float", f, `the animal floats ${(fl * 100).toFixed(0)} cm above ${x.animal.sup[2]}`, "lower the path keys (y) or snap the beat to the support");
      if (sk > TH.groundMajor) hit("ground", "animal.sink", f, `the animal sinks ${(sk * 100).toFixed(0)} cm into ${x.animal.sup[3]}`, "raise the path keys (y) to the floor");
    }
    for (const c of x.cast ?? []) {
      if (!inView(c.rect)) continue;
      const fl = c.foot - c.sup[0], sk = c.sup[1] - c.foot;
      if (fl > TH.castGround && !c.kneel) hit("ground", `${c.id}.float`, f, `${c.id}'s feet float ${(fl * 100).toFixed(0)} cm`, "lower the cast keys' foot points");
      if (sk > TH.castGround) hit("ground", `${c.id}.sink`, f, `${c.id}'s feet sink ${(sk * 100).toFixed(0)} cm`, "raise the cast keys' foot points");
    }
    // overlaps between actors (CHR-15), capsules
    const act = [...(x.cast ?? []).map((c) => ({ id: c.id, p: c.base, r: c.r, rect: c.rect }))];
    if (x.animal?.rect) act.push({ id: "animal", p: x.animal.base, r: plan.animal.scale * 0.6, rect: x.animal.rect });
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
      const A = act[i], B = act[j], depth = A.r + B.r - Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]);
      if (depth > TH.overlap + 0.1 && inView(A.rect) && inView(B.rect)) hit("overlap", `${A.id}+${B.id}`, f, `${A.id} and ${B.id} overlap by about ${(depth * 100).toFixed(0)} cm`, "move one path or key apart, or stage one behind the other");
    }
    // camera clearance (CAM-08)
    if (x.near?.[0] < TH.near) hit("near", x.near[1] || "object", f, `${x.near[1]} passes ${(x.near[0] * 100).toFixed(0)} cm from the lens`, "move the effect or the camera keys so it stays 0.3 m clear, or fade it out sooner");
    // union framing (CAM-02, LESSONS 12): with 2 or more actors in view, none is cut by the frame edge
    const seen = act.filter((a) => inView(a.rect));
    const moving = (a) => { const q = prev && [...(prev.cast ?? []), ...(prev.animal ? [{ id: "animal", base: prev.animal.base }] : [])].find((c) => c.id === a.id); return q && Math.hypot(q.base[0] - a.p[0], q.base[1] - a.p[1]) > 0.02 * (f - prev.f); };
    if (!tr && seen.length >= 2) for (const a of seen) if (cut(a.rect) && !moving(a)) hit("frame", a.id, f, `${a.id} is cut by the frame edge while ${seen.length} actors are in view`, "set cam.fit (margin) on this shot, or reframe it on the union of the actors");
    // hero subjects (plan.subjects: ships, props, buildings): never cut by the frame edge, never at the lens,
    // and present in the shots they are listed for (DRYRUN-1 row 15)
    // a cast card crossing the frame edge close to the lens smears dark across the picture (DRYRUN-5 row 23)
    for (const c of x.cast ?? []) if (!tr && c.base && cut(c.rect) && inView(c.rect) && Math.hypot(c.base[0] - x.cam[0], c.base[1] - x.cam[2]) < 1.8 * (plan.set?.unit ?? 1)) hit("frame", `${c.id}.lens`, f, `${c.id} crosses the frame edge ${Math.hypot(c.base[0] - x.cam[0], c.base[1] - x.cam[2]).toFixed(1)} m from the lens (a dark smear across the frame)`, "walk them out behind the camera's subject, or cut before they pass the lens");
    for (const [id, r, d, vis] of x.subj ?? []) {
      const S = (plan.subjects ?? []).find((q) => q.id === id) ?? {}, sh = shotOf(f).id, mine = !SH[id] || SH[id].includes(sh);
      if (!mine) continue; // a subject is judged only in the shots it is listed for
      if (S.pass) continue; // a passer (a car through the shot) enters and leaves by the edges: probe_more checks it is seen
      if (r && inView(r) && !tr && cut(r) && !macro(r)) hit("frame", `subject.${id}`, f, `subject ${id} is cut by the frame edge (box x ${r[0]} to ${r[2]}, y ${r[1]} to ${r[3]})`, "reframe the shot (cam.look target or fov, or cam.frame.on the subject), or move its anim path");
      if (SH[id] && !tr && !(r && inView(r))) hit("frame", `subject.${id}.missing`, f, `subject ${id} is out of view in shot ${sh}, which lists it`, "aim the camera at it or drop the shot from its shots list");
      if (vis === 0 && !tr && SH[id]) hit("frame", `subject.${id}.blocked`, f, `something solid stands between the camera and ${id}`, "move the camera, the subject or the thing in front of it (a chair, a wall, a desk edge)");
      if (d < TH.near && r && inView(r)) hit("near", `subject.${id}`, f, `the camera is ${(d * 100).toFixed(0)} cm from ${id}`, "pull the camera keys back");
    }
    // text safe area and pile-ups (TXT-01, TXT-02)
    const tx = (x.text ?? []).filter(([, a, b, c, d]) => c > a && d > b);
    for (const [z, a, b, c, d] of tx.filter(([z]) => z !== "endcard")) {
      const S = z === "caption" ? { ...TH.safe, y0: TH.cap.y0, y1: TH.cap.y1 } : TH.safe;
      if (a < S.x0 || c > S.x1 || b < S.y0 || d > S.y1) hit("text", z, f, `${z} at x ${a.toFixed(2)} to ${c.toFixed(2)}, y ${b.toFixed(2)} to ${d.toFixed(2)} leaves the safe area (x ${S.x0} to ${S.x1}, y ${S.y0} to ${S.y1})`, `move or shrink the ${z} inside the safe area`);
    }
    const nz = tx.filter(([z]) => z !== "caption" && z !== "endcard");
    for (let i = 0; i < nz.length; i++) for (let j = i + 1; j < nz.length; j++) {
      const [za, a0, a1, a2, a3] = nz[i], [zb, b0, b1, b2, b3] = nz[j];
      if (za === "title" && zb === "title") continue; // one title is two lines
      if (a0 < b2 && b0 < a2 && a1 < b3 && b1 < a3) hit("text", `${za}+${zb}`, f, `${za} and ${zb} overlap`, "one text element per zone at a time: move one beat later or to another zone");
    }
    // visibility pops (WLD-10): a tracked prop appears or vanishes in view outside a transition
    for (const [name, now, vis] of x.pops ?? []) if (vis && !tr) hit("pop", name, f, `${name} ${now ? "appears" : "vanishes"} in view mid-shot`, "move the visibility key into a transition, or animate it in (scale or lift)");
    // walk rate cap (CHR-08)
    if (x.animal?.rect && segs) {
      if (x.animal.trot < 0.5 && x.animal.rate > segs.walkCap + 0.05) hit("gait", "walk", f, `walk clip at ${x.animal.rate.toFixed(2)}x (cap ${segs.walkCap}x)`, "lengthen the shot or shorten the path");
      if (x.animal.trot > 0.5 && x.animal.rate / 3.5 < TH.slowTrot) hit("warn:gait", "slowtrot", f, `slow trot (${(x.animal.rate / 3.5).toFixed(2)}x of the native trot) just above the walk cap`, "");
    }
    // camera jumps inside a shot
    if (prev && !tr && !inTrans(prev.f) && shotOf(prev.f) === shotOf(f)) {
      const n = f - prev.f, v = [0, 1, 2].map((k) => (x.cam[k] - prev.cam[k]) / n), d0 = Math.hypot(...v);
      // a camera tracking a fast subject (a truck chase) moves far each frame but evenly: the jump is a change in the
      // camera's velocity between samples, or a speed no tracking shot has (over 1 m a frame)
      const d = prev.v ? Math.max(Math.hypot(v[0] - prev.v[0], v[1] - prev.v[1], v[2] - prev.v[2]), d0 > 1 ? d0 : 0) : d0 > TH.camPos * 2.5 ? d0 : 0;
      x.v = v;
      const dot = x.cam[3] * prev.cam[3] + x.cam[4] * prev.cam[4] + x.cam[5] * prev.cam[5], ang = (Math.acos(Math.min(1, dot)) * 180) / Math.PI / (f - prev.f);
      if (d > TH.camPos || ang > TH.camAim) hit("camera", "jump", f, `camera moves ${d.toFixed(2)} m and ${ang.toFixed(1)} deg in one frame mid-shot`, "smooth the camera keys or put a transition there");
    }
    prev = x;
  }
  // per shot: subject size (CAM-03) and static holds (CAM-04)
  for (const s of plan.shots) {
    const inS = F.filter((x) => x.f >= s.a && x.f < s.b && !inTrans(x.f));
    if (!inS.length) continue;
    const hs = inS.map((x) => { const r = [x.animal?.rect, ...(x.cast ?? []).map((c) => c.rect)].filter(inView); return r.length ? Math.max(...r.map((q) => Math.min(1, q[3]) - Math.max(0, q[1]))) : null; }).filter((h) => h !== null).sort((a, b) => a - b);
    if (hs.length) {
      const med = hs[hs.length >> 1];
      if (med < TH.speck) hit("size", `speck.${s.id}`, s.a, `shot ${s.id}: the subject is ${(med * 100).toFixed(0)}% of the frame height`, "move the camera in or narrow the fov (wides at least 12%)");
      if (med > TH.blob) hit("size", `blob.${s.id}`, s.a, `shot ${s.id}: the subject fills ${(med * 100).toFixed(0)}% of the frame height`, "pull the camera back (closes 25 to 70%)");
    }
  }
  // hero subjects' size per shot: the larger of width and height share, median over the shot
  for (const S of plan.subjects ?? []) for (const s of plan.shots.filter((x) => !SH[S.id] || SH[S.id].includes(x.id))) {
    const hs = F.filter((x) => x.f >= s.a && x.f < s.b && !inTrans(x.f)).map((x) => (x.subj ?? []).find((q) => q[0] === S.id)?.[1]).filter((r) => r && inView(r) && !macro(r))
      .map((r) => Math.max(Math.min(1, r[2]) - Math.max(0, r[0]), Math.min(1, r[3]) - Math.max(0, r[1]))).sort((a, b) => a - b);
    if (!hs.length) continue;
    const med = hs[hs.length >> 1], lo = S.min ?? 0.12, hi = S.max ?? 0.9;
    if (med < lo) hit("size", `subject.${S.id}.small.${s.id}`, s.a, `shot ${s.id}: ${S.id} is ${(med * 100).toFixed(0)}% of the frame (at least ${lo * 100}%)`, "move the camera in or narrow the fov");
    if (med > hi) hit("size", `subject.${S.id}.big.${s.id}`, s.a, `shot ${s.id}: ${S.id} fills ${(med * 100).toFixed(0)}% of the frame (at most ${hi * 100}%)`, "pull the camera back");
  }
  const subjects = (plan.subjects ?? []).length, actors = (plan.cast ?? []).length + (plan.animal ? 1 : 0) + (plan.creatures ?? []).length;
  if (!subjects && !actors) R.fail("subjects.none", "0 actors and 0 subjects checked: framing and size went unchecked", "list the hero nodes in plan.subjects ([{ id, min, max, shots }])");
  else R.note(`${actors} actors and ${subjects} subjects checked`);
  // one-shot clips finish before the next transition (CHR-07, LESSONS 9)
  for (const g of segs?.segs ?? []) {
    if (g.end === null || g.clip.startsWith("@")) continue;
    const nx = T.find((t) => t.at - t.h > g.a);
    if (nx && g.end > nx.at - nx.h + 1) hit("clip", g.clip, Math.round(g.a), `${g.clip} from ${Math.round(g.a)} ends at ${Math.round(g.end)}, after the transition starts at ${nx.at - nx.h}`, "move the beat earlier or raise its rate (at most 1.6x); the planner does this for clip beats");
  }
  for (const nt of segs?.notes ?? []) {
    if (nt.note.startsWith("FAIL ")) R.fail(`animal.plan.${shotOf(nt.at).id}`, `frame ${Math.round(nt.at)}: ${nt.note.slice(5)}`, "change the animal's beats or path keys as the message says");
    else R.note(`planner: ${nt.note}`);
  }
  moreRules(plan, F, { hit, inTrans, shotOf, inView, step, scale, SH, R });
  staticHeroRules(plan, F, { hit, inTrans, inView }); stallRules(plan, F, { hit, inView }); endcardSubjectRules(plan, F, { hit, inView }); nameBeatRules(plan, plan._words ?? [], F, { hit, inView }); indoorRules(plan, F, { hit, inTrans }); // DRYRUN-4 rows 7, 22
  const fail = (id, msg, fix) => R.fail(id, msg, fix);
  endcardRules(plan, plan._words ?? [], fail); whipCaptionRules(plan, plan._words ?? [], T, fail); propRules(plan, plan._words ?? [], fail); // DRYRUN-4 rows 14, 23, 24
  // report merged ranges; ground needs 2 samples or more
  for (const [k, list] of hits) {
    const runs = [];
    for (const h of list) { const r = runs[runs.length - 1]; if (r && h.f - r.b <= step * 2) { r.b = h.f; r.n++; } else runs.push({ a: h.f, b: h.f, n: 1, h }); }
    for (const r of runs) {
      if (k.startsWith("ground") && r.n < 2) continue;
      if (k.startsWith("frame") && r.n < TH.edgeRun) continue;
      const sid = shotOf(r.a).id, id = k.endsWith(`.${sid}`) ? k : `${k}.${sid}`;
      if (k.startsWith("warn:")) { R.warn(id.slice(5), `frames ${r.a} to ${r.b}: ${r.h.detail}`); continue; }
      R.fail(id, `frames ${r.a} to ${r.b}: ${r.h.detail}`, r.h.fix);
    }
  }
  return 13;
};
