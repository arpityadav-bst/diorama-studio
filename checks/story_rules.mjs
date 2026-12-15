// Story and brand rules shared by the checks (DRYRUN-4): the end card's hold, line count and caption clearance
// (render_qa, scene_probe), captions over a whip (scene_probe), claim-like spoken lines against the brand brief's
// provable_claims (brief_check, the same words brand-integration's gate warns on), a branded hero held static and
// featureless (scene_probe, brand review Q60), and indoor shots that show outdoor ground (scene_probe).
import fs from "fs";
import path from "path";

export const ENDCARD_HOLD = 2.5, CAP_TAIL = 0.6; // CAP_TAIL: a caption stays up to 0.6 s past its last word (text/Captions.tsx)
const capEnd = (W, k) => Math.min(W[k + 1] ? W[k + 1].s : Infinity, W[k].e + CAP_TAIL);

/** end card: at least 2.5 s, the name plus at most 2 claim lines, and no caption still on screen when it appears */
export const endcardRules = (plan, W, fail) => {
  const fps = plan.fps;
  for (const t of (plan.text ?? []).filter((x) => x.kind === "endcard")) {
    const hold = (t.b - t.a) / fps;
    if (hold < ENDCARD_HOLD - 1e-6) fail("endcard.hold", `the end card is on screen ${hold.toFixed(2)} s (at least ${ENDCARD_HOLD} s)`, `start it by frame ${t.b - Math.ceil(ENDCARD_HOLD * fps)}: end the voice earlier (brief_check reserves ${ENDCARD_HOLD} s) or pad the mix (engine/mix.mjs pads to the card's length)`);
    if ((t.claims ?? []).length > 2) fail("endcard.lines", `the end card has ${t.claims.length} claim lines (the name plus at most 2)`, "keep the two strongest provable claims word for word");
    W.forEach((w, k) => {
      const on = w.s * fps, off = capEnd(W, k) * fps;
      if (on < t.b && off > t.a + 0.5) fail(`endcard.caption`, `the caption "${w.w}" (${w.s.toFixed(2)} to ${(off / fps).toFixed(2)} s) is still up when the end card appears at ${(t.a / fps).toFixed(2)} s`, `start the end card at frame ${Math.ceil(off)} or later, or end the voice earlier`);
    });
  }
};

/** a caption word must not land inside a whip: a blurred floor with one word on it reads as a glitch (DRYRUN-4 row 24) */
export const whipCaptionRules = (plan, W, trans, fail) => {
  for (const t of trans.filter((x) => x.kind === "whip"))
    for (const w of W) if (w.s * plan.fps >= t.at - t.h && w.s * plan.fps <= t.at + t.h) { fail(`whip.caption.${t.at}`, `the word "${w.w}" starts on the whip at frame ${t.at}`, "make the boundary a cut (shots[].place or trans: \"cut\"), or move the whip to a pause between lines"); break; }
};

// ---- claims (brand review Q96): mirrors brand-integration scripts/check_plan.py CLAIMY_RE ----
export const CLAIMY_RE = /\b(cures?|best|#1|number one|proven|guaranteed|clinically|recommended|never|always|can't|cannot|won't|doesn't|does not)\b|\d+\s?%/i;
const norm = (s) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();
const NAMING = new Set(["that's", "thats", "that", "this", "is", "it's", "its", "meet", "say", "hi", "to", "here", "and", "s"]);
/** the brand brief next to a video: <video>/bi/brief.json (SKILL.md "Brand handoff") */
export const brandBrief = (dir) => { for (const p of ["bi/brief.json", "brand/brief.json"]) if (fs.existsSync(path.join(dir, p))) return JSON.parse(fs.readFileSync(path.join(dir, p), "utf8")); return null; };
/** spoken clauses that sound like claims and are not a provable claim: a claim word, or the product doing something
 *  (a clause with the brand's name, or one led by "it" after the name, that is not just naming it) */
export const claimLines = (lines, brief) => {
  const claims = (brief.provable_claims ?? []).map(norm).filter(Boolean), names = [brief.brand, brief.name_spoken_as].filter(Boolean).map((n) => norm(n).replace(/ /g, ""));
  const out = []; let named = false;
  for (const { id, text } of lines) for (const clause of text.split(/(?<=[.!?])\s+|,\s*/)) {
    const n = norm(clause).replace(/^(and|but|so|then|now)\s+/, ""), flat = n.replace(/ /g, ""), toks = n.split(" ").filter(Boolean);
    if (!n) continue;
    const proven = claims.some((c) => n.includes(c)), hasName = names.some((nm) => flat.includes(nm));
    if (hasName) named = true;
    if (proven) continue;
    if (CLAIMY_RE.test(clause)) { out.push({ id, clause: clause.trim(), why: `claim word "${CLAIMY_RE.exec(clause)[0]}"` }); continue; }
    // the product does something only when its name is the clause's subject ("Fernleaf waters your plant"); a name
    // that is a place or an owner ("the water line sinks in the Fernleaf window") is what the viewer sees (DRYRUN-5 row 5)
    const at = toks.findIndex((t, k) => names.some((nm) => toks.slice(k, k + 3).join("").replace(/'/g, "").startsWith(nm)));
    const subject = hasName && at >= 0 && at <= 1 && !/^(in|on|of|from|at|by|with)$/.test(toks[at - 1] ?? "") && toks.slice(at + 1).some((t) => !NAMING.has(t) && !names.some((nm) => nm.includes(t)));
    if (subject) out.push({ id, clause: clause.trim(), why: "the product is named doing something" });
    else if (!hasName && named && /^(it|it's|its|it'll)\b/.test(n)) out.push({ id, clause: clause.trim(), why: "the product (\"it\") is said to do something" });
  }
  return out;
};

// ---- probe rules on the scan frames ----
const area = (r) => (r ? Math.max(0, Math.min(1, r[2]) - Math.max(0, r[0])) * Math.max(0, Math.min(1, r[3]) - Math.max(0, r[1])) : 0);
const roomItems = (plan) => (plan.set?.rooms ?? []).flatMap((R) => (R.items ?? []).map((I, k) => ({ ...I, id: I.id ?? `${R.id}_${I.kind}${k}` })));
/** keys move inside [a, b]: a key inside it, or the two keys around it differ (a slow droop spans the shot) */
const moves = (K = [], a, b) => K.some((r) => r[0] > a && r[0] < b) || K.some((r, i) => i && K[i - 1][0] <= a && r[0] >= b && JSON.stringify(r.slice(1)) !== JSON.stringify(K[i - 1].slice(1)));
/** a branded hero (a subject, or a cam.place node) large in frame for over 1.5 s with nothing happening on or around
 *  it: no working screen, no moving keys (glow alone does not count), no actor moving in view (brand review Q60) */
export const staticHeroRules = (plan, F, { hit, inTrans, inView }) => {
  const items = roomItems(plan), fps = plan.fps, anim = plan.anim ?? {};
  const busy = (id, a, b) => {
    const I = items.find((x) => x.id === id || `${x.id}_screen` === id);
    if (I?.ui && (I.ui.kind ?? "work") === "work" && (I.ui.a ?? 0) < b && (I.ui.b ?? Infinity) > a) return true;
    const at = (q) => (plan.solids ?? []).find((x) => x.id === q)?.at, h = at(id), on = (k) => h && at(k) && Math.hypot(at(k)[0] - h[0], at(k)[2] - h[2]) < 0.3;
    return Object.entries(anim).some(([k, A]) => (k === id || k.startsWith(`${id}_`) || on(k)) && (A.axes ?? "xyz") !== "g" && moves(A.keys, a, b));
  };
  for (const s of plan.shots) {
    const ids = new Set([...(plan.subjects ?? []).filter((q) => !q.shots || q.shots.includes(s.id)).map((q) => q.id), ...(s.cam?.place?.on ? [s.cam.place.on] : [])]);
    for (const id of ids) {
      if ((plan.cast ?? []).some((c) => c.id === id) || id === "animal") continue;
      let run = [];
      const flush = () => {
        if (run.length && (run[run.length - 1] - run[0]) / fps > 1.5 && !busy(id, run[0], run[run.length - 1])) {
          const moving = F.some((x) => x.f >= run[0] && x.f <= run[run.length - 1] && (x.cast ?? []).some((c) => inView(c.rect)));
          if (!moving) hit("static", `${id}.${s.id}`, run[0], `${id} fills the frame for ${((run[run.length - 1] - run[0]) / fps).toFixed(1)} s in ${s.id} with nothing happening on it (a flat screen reads as frozen: brand review Q60)`, "give it work to show (a room monitor's ui, a laptop lid, keys that move it), put an actor in the shot, or cut the hold to 1.5 s");
        }
        run = [];
      };
      for (const x of F.filter((q) => q.f >= s.a && q.f < s.b)) {
        const r = (x.subj ?? []).find((q) => q[0] === id)?.[1];
        if (!inTrans(x.f) && r && inView(r) && area(r) >= 0.04) run.push(x.f); else flush();
      }
      flush();
    }
  }
};
/** a shot whose place is a room must show only the room's floor at the bottom of the frame, never outdoor ground */
export const indoorRules = (plan, F, { hit, inTrans }) => {
  const rooms = plan.set?.rooms ?? [], asp = plan.width / plan.height;
  for (const s of plan.shots) {
    const R = rooms.find((q) => q.id === s.place);
    if (!R) continue;
    const [w, d, hw] = R.size ?? [5, 4, 2.7], y = R.y ?? 0.1, ap = R.apron ?? 1.2, yaw = ((R.yaw ?? 0) * Math.PI) / 180, c = Math.cos(yaw), sn = Math.sin(yaw);
    for (const x of F.filter((q) => q.f >= s.a && q.f < s.b && !inTrans(q.f))) {
      const [px, py, pz, dx, dy, dz, fov] = x.cam, tv = Math.tan(((fov ?? 40) * Math.PI) / 360), th = tv * asp;
      const rl = Math.hypot(dz, dx) || 1, rx = -dz / rl, rz = dx / rl; // right = dir x up
      const ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy; // up' = right x dir
      for (const u of [-1, 0, 1]) {
        const vx = dx - ux * tv + rx * th * u, vy = dy - uy * tv, vz = dz - uz * tv + rz * th * u;
        if (vy >= -1e-3) continue;
        const k = (y - py) / vy, hx = px + vx * k - R.at[0], hz = pz + vz * k - R.at[1], lx = hx * c - hz * sn, lz = hx * sn + hz * c;
        // the ray meets a wall (back, left, right) before the floor plane: that ground is hidden (DRYRUN-5 row 15)
        const ox = (px - R.at[0]) * c - (pz - R.at[1]) * sn, oz = (px - R.at[0]) * sn + (pz - R.at[1]) * c, ex = vx * c - vz * sn, ez = vx * sn + vz * c;
        const wallAt = (t, other, half) => t > 0 && t < k && Math.abs(other) <= half + 0.12 && py + vy * t >= y - 0.05 && py + vy * t <= y + hw;
        const tb = ez ? (-d / 2 - oz) / ez : -1, tl = ex ? (-w / 2 - ox) / ex : -1, tr = ex ? (w / 2 - ox) / ex : -1;
        if (wallAt(tb, ox + ex * tb, w / 2) || wallAt(tl, oz + ez * tl, d / 2) || wallAt(tr, oz + ez * tr, d / 2)) continue;
        if (Math.abs(lx) > w / 2 + 0.12 || lz < -d / 2 - 0.12 || lz > d / 2 + ap) { hit("indoor", `ground.${s.id}`, x.f, `shot ${s.id} is in room ${R.id} but the bottom of the frame shows ground outside it`, "aim the camera into the room, lower its height, or raise the room's apron"); break; }
      }
    }
  }
};

// A shot over 4 s where nobody is in view, no subject on screen is busy and the camera barely moves reads as a stall
// (DRYRUN-4 fix run, seat C: "it cuts to the same little house for about six seconds and nothing moves"). Camera
// travel counts relative to how far away it looks: 5 m of drift on a 35 m high wide is a still frame.
export const stallRules = (plan, F, { hit, inView }) => {
  const fps = plan.fps, items = roomItems(plan), d3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // a cutaway (a place neither neighbour is in) with nobody in it reads as a stop at any length (seat C: "the cuts to
  // the dark street felt like filler where nothing happened"): cut it or put an actor in it
  plan.shots.forEach((s, i) => {
    const pv = plan.shots[i - 1], nx = plan.shots[i + 1];
    if (plan.sheet || !s.place || !pv || !nx || pv.place === s.place || nx.place === s.place) return; // a stills sheet has no story to stop
    const drives = [...(plan.set?.vehicles ?? []), ...(plan.set?.things ?? [])].some((V) => (V.drive ?? []).some((d) => d.a < s.b && d.b > s.a))
      || F.some((x) => x.f >= s.a && x.f < s.b && (x.crt ?? []).some((h) => h.mem?.length)); // a creature in view is somebody
    const keyed = (plan.subjects ?? []).filter((q) => q.shots?.includes(s.id)).some((q) => F.some((x) => x.f >= s.a && x.f < s.b && (x.subj ?? []).some((v) => v[0] === q.id && v[1] && inView(v[1]))))
      && Object.values(plan.anim ?? {}).some((A) => moves(A.keys, s.a, s.b));
    if (!drives && !keyed && !F.some((x) => x.f >= s.a && x.f < s.b && (x.cast ?? []).some((c) => inView(c.rect)))) hit("cutaway", s.id, s.a, `${s.id} cuts away to ${s.place} with nobody in it`, "cut the shot, or put a character in it doing something");
  });
  // the end card is something to read: a last shot holds only up to where the card comes in
  const card = (plan.text ?? []).find((t) => t.kind === "endcard")?.a ?? Infinity;
  for (const s0 of plan.shots) {
    const s = { ...s0, b: Math.min(s0.b, Math.max(s0.a, card)) };
    if ((s.b - s.a) / fps <= 4) continue;
    const S = F.filter((x) => x.f >= s.a && x.f < s.b);
    if (S.some((x) => (x.cast ?? []).some((c) => inView(c.rect)))) continue;
    const busy = S.some((x) => (x.subj ?? []).some(([id, r]) => inView(r) && items.some((I) => (I.id === id || `${I.id}_screen` === id) && I.ui && (I.ui.kind ?? "work") === "work" && (I.ui.a ?? 0) < s.b && (I.ui.b ?? Infinity) > s.a)));
    if (busy) continue;
    const K = s.cam?.look;
    const rel = K?.length > 1 ? d3(K[0].slice(1, 4), K[K.length - 1].slice(1, 4)) / Math.max(1, d3(K[0].slice(1, 4), K[0].slice(4, 7))) : (s.cam?.frame?.drift ?? s.cam?.place?.drift ?? 0.06);
    if (rel < 0.3) hit("stall", s.id, s.a, `${s.id} holds ${((s.b - s.a) / fps).toFixed(1)} s with nobody in view, nothing busy on screen and the camera moving ${Math.round(rel * 100)}% of its distance (a viewer swipes here)`, "move the camera (a push or crane of at least a third of its distance), put an actor in it, give it a busy screen, or split it");
  }
};

// ---- DRYRUN-4 fix run, seat C round 2: story stakes, the end card over the subject, a named prop not in shot ----
const LAY = JSON.parse(fs.readFileSync(new URL("../engine/text/layout.json", import.meta.url), "utf8"));

/** brief_check, brand videos: the character wants something and something is at stake before any brand enters; the
 *  brand is never a tag line that stops the story ("that's X", "meet X", the name alone) and the closing line is story,
 *  not the name (the end card names it). Returns [{ id, msg, fix }]. */
export const stakesRules = (card, rows, brief) => {
  const out = [], names = [brief.brand, brief.name_spoken_as].filter(Boolean).map((n) => norm(n).replace(/ /g, ""));
  const has = (t) => names.some((nm) => norm(t).replace(/ /g, "").includes(nm));
  for (const k of ["want", "stakes"]) if (!card[k] || card[k].startsWith("<")) out.push({ id: `card.${k}`, msg: `a brand video needs the character's ${k === "want" ? "want" : "stakes (what is lost if it goes wrong)"} on the card`, fix: `add a ${k} row: the story must stand before the brand enters (brand-integration step 2)` });
  // the product must visibly cause the turn (lesson 54): the card's turn row says what it does on screen, never that
  // someone reads or sees its name
  const turn = card.turn ?? "";
  if (!turn || turn.startsWith("<")) out.push({ id: "card.turn", msg: "a brand video needs a turn row: what the product visibly does that turns the story", fix: "add a turn row, for example: the last row ticks and the screen goes dark on its own" });
  else if (has(turn) || /\b(reads?|sees?|spots?|notices?|learns?)\b[^.]*\b(name|logo|label|brand|badge)\b/i.test(turn) || !/\b(tick|finish|finishes|done|goes|turns|stops|starts|moves|lights?|fills?|switch|shows|opens|closes|saves?|wins?|works?|keeps)\w*\b/i.test(turn))
    out.push({ id: "card.turn", msg: `the turn "${turn}" is not something the product visibly does (seat C: "nothing explained why the name mattered")`, fix: "make the product cause the turn on screen (a job finishes, it shuts itself off, it saves the day); the name only confirms it" });
  // the one naming rule (DRYRUN-5): the narration voice never announces the brand. A label, a title bar, the product's
  // face or the end card carries the name, with or without a person; the voice may name it only inside a line about
  // what the viewer sees, never as a tag line, never on its own, never in the first or the last line
  const ANN = "let a label, the product's face or the end card carry the name, or name it inside a line about what is seen";
  if (rows.length && has(rows[0].say ?? "")) out.push({ id: `announce.${rows[0]["#"]}`, msg: "the voice names the brand in the first line, before the story has a want", fix: ANN });
  for (const r of rows) for (const clause of (r.say ?? "").split(/(?<=[.!?])\s+|,\s*/)) {
    const n = norm(clause).replace(/^(and|but|so|then|now)\s+/, "");
    if (has(n) && (/^(that'?s|this is|meet|say hello to|introducing|powered by|brought to you by|here'?s|try|get)\b/.test(n) || names.includes(n.replace(/ /g, ""))))
      out.push({ id: `announce.${r["#"]}`, msg: `beat ${r["#"]}: "${clause.trim()}" announces the brand (a tag line stops the story: brand review Q60)`, fix: ANN });
  }
  const last = rows[rows.length - 1];
  if (rows.length > 1 && last && has(last.say ?? "")) out.push({ id: `announce.${last["#"]}`, msg: `the closing line names the brand ("${last.say}")`, fix: "close on the story's outcome; the end card carries the name" });
  return out;
};

/** scene_probe: the in-world end card must not sit over an actor or a subject (estimated from EndCard.tsx's sizes) */
export const endcardSubjectRules = (plan, F, { hit, inView }) => {
  const Wd = plan.width, Ht = plan.height, k = Math.min(Wd, Ht) / 1080, LT = LAY;
  for (const t of (plan.text ?? []).filter((x) => x.kind === "endcard")) {
    const Z = t.zone === "top" ? LT.endcardTop : LT.endcard, zw = (Z.x1 - Z.x0) * Wd, pill = t.inworld ? 68 * k : 0;
    const name = t.name ?? plan.brand?.name ?? "", claims = (t.claims ?? []).slice(0, 2), fit = (s, m) => Math.min(m, (zw - pill) / Math.max(1, s.length * 0.62));
    const ns = fit(name, 150 * k), cs = Math.min(64 * k, ...claims.map((c) => fit(c, 64 * k)));
    const w = Math.max(ns * 0.62 * name.length + (t.inworld ? 88 * k : 0), ...claims.map((c) => cs * 0.62 * c.length + 68 * k));
    const h = ns + (t.inworld ? 52 * k : 0) + claims.length * (cs * 1.15 + 28 * k + 34 * k), cx = ((Z.x0 + Z.x1) / 2) * Wd, cy = ((Z.y0 + Z.y1) / 2) * Ht;
    const box = [(cx - w / 2) / Wd, (cy - h / 2) / Ht, (cx + w / 2) / Wd, (cy + h / 2) / Ht];
    for (const x of F.filter((q) => q.f >= t.a && q.f < t.b)) for (const [id, r] of [...(x.cast ?? []).map((c) => [c.id, c.rect]), ...(x.subj ?? [])]) {
      if (!r || !inView(r)) continue;
      const ix = Math.max(0, Math.min(r[2], box[2]) - Math.max(r[0], box[0])), iy = Math.max(0, Math.min(r[3], box[3]) - Math.max(r[1], box[1]));
      if ((ix * iy) / Math.max(1e-6, (r[2] - r[0]) * (r[3] - r[1])) > 0.15) hit("endcard", `subject.${id}`, x.f, `the end card covers ${id} (${Math.round((100 * ix * iy) / ((r[2] - r[0]) * (r[3] - r[1])))}% of it)`, `move ${id} out of the card's spot, reframe the last shot, or set the card's zone to ${t.zone === "top" ? "bottom" : "top"}`);
    }
  }
};

/** scene_probe: a prop the narration names must be in the plan and, if it lives in a room, the shot must be there */
const PROPW = { keys: "keys", key: "keys", phone: "phone", jacket: "jacket", coat: "jacket", bag: "bag", cup: "cup", mug: "cup", laptop: "laptop", monitor: "monitor", screen: "monitor", desk: "desk", chair: "chair", bed: "bed", lamp: "lamp", window: "window", pc: "pc", computer: "pc", switch: "pc", plug: "pc", door: "door", book: "book", ball: "ball" };
export const propRules = (plan, W, fail) => {
  const rooms = plan.set?.rooms ?? [], fps = plan.fps;
  const where = (kind) => {
    const inRoom = rooms.filter((R) => (R.items ?? []).some((I) => I.kind === kind || I.id === kind || (kind === "monitor" && I.kind === "laptop"))).map((R) => R.id);
    if (kind === "window" && rooms.some((R) => R.window)) inRoom.push(...rooms.filter((R) => R.window).map((R) => R.id));
    const ids = [...(plan.decals ?? []), ...(plan.set?.models ?? []), ...(plan.products ?? []), ...(plan.set?.products ?? [])].map((d) => `${d.id ?? ""} ${d.kind ?? ""} ${d.name ?? ""}`.toLowerCase());
    const elsewhere = ids.some((s) => s.split(/\W+/).includes(kind)) || (["window", "door"].includes(kind) && (plan.set?.buildings ?? []).length > 0) || (kind === "jacket" && (plan.cast ?? []).some((c) => c.outfit?.jacket)) || (plan.cast ?? []).some((c) => (c.hold ?? "").toLowerCase().includes(kind));
    return { inRoom, elsewhere };
  };
  const toks = W.map((w) => norm(w.w));
  W.forEach((w, i) => {
    const kind = PROPW[toks[i]] ?? PROPW[toks[i].replace(/s$/, "")];
    if (!kind || ["no", "without", "never"].includes(toks[i - 1]) || toks.slice(i + 1, i + 5).some((x) => ["pocket", "away", "bag"].includes(x))) return;
    const { inRoom, elsewhere } = where(kind), s = plan.shots.find((q) => w.s * fps >= q.a && w.s * fps < q.b);
    if (!inRoom.length && !elsewhere) fail(`prop.${kind}`, `the voice says "${w.w}" at ${w.s.toFixed(1)} s but nothing in the plan is a ${kind}`, `add it (a room item, a product, a model or a cast hold) and keep it in shot, or cut the word`);
    else if (!elsewhere && s && !inRoom.includes(s.place)) fail(`prop.${kind}.${s.id}`, `the voice says "${w.w}" at ${w.s.toFixed(1)} s over ${s.id} (${s.place ?? "no place"}), but the ${kind} is in ${inRoom.join(", ")}`, `move the line or the cut so the ${kind} is in shot when it is named`);
  });
};

/** scene_probe: the brand's name is never said on a beat where nothing moves (seat C q60, five rounds): from the name's
 *  first word to 1 s after its last, an actor in view must move (over 8 cm) or a room screen must tick a job or sleep */
export const nameBeatRules = (plan, W, F, { hit, inView }) => {
  const brand = (plan.brand?.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""), fps = plan.fps;
  if (!brand) return;
  const ev = (plan.set?.rooms ?? []).flatMap((R) => (R.items ?? []).filter((I) => I.ui)).flatMap(({ ui: U }) => [...(Array.isArray(U.jobs) ? U.jobs : []), ...(U.dark ?? []).flat()]);
  for (let i = 0; i < W.length; i++) {
    let j = i, acc = "";
    while (j < W.length && acc.length < brand.length) acc += W[j++].w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (acc !== brand) continue;
    const a = Math.round(W[i].s * fps), b = Math.round((W[j - 1].e + 1) * fps);
    const S = F.filter((x) => x.f >= a && x.f <= b), moved = new Map();
    for (const x of S) for (const c of x.cast ?? []) if (inView(c.rect) && c.base) { const m = moved.get(c.id) ?? { lo: c.base, d: 0 }; m.d = Math.max(m.d, Math.hypot(c.base[0] - m.lo[0], c.base[1] - m.lo[1])); moved.set(c.id, m); }
    const keyed = Object.values(plan.anim ?? {}).some((A) => (A.axes ?? "xyz") !== "g" && (A.keys ?? []).some((r, q, K) => q > 0 && r[0] >= a && K[q - 1][0] <= b && r.slice(1).some((v, m) => v !== K[q - 1][m + 1])));
    if (!keyed && ![...moved.values()].some((m) => m.d > 0.08) && !ev.some((e) => e >= a && e <= b))
      hit("name", `still.${plan.shots.find((s) => a >= s.a && a < s.b)?.id ?? a}`, a, `the brand's name is said at ${W[i].s.toFixed(1)} s on a beat where nothing moves (seat C reads it as the ad pausing the story)`, "say it during an action: an actor in view moving, a keyed change on the product (plan.anim), or a job tick inside the name");
    i = j - 1;
  }
};
