// More brand handoff commands (engine/brand.mjs passes these on), DRYRUN-4 rows 6, 19, 20, 21:
//   node engine/brand.mjs <videoDir> retime <integration-plan.json>   after the voice: every beat's start_s and end_s
//        from words.json (each beat's spoken words in order), the moments (anchor, turn, first name, payoff, echo) moved
//        with their beat, first_named on the spoken brand name, the end card after the last caption. Rerun check_plan.
//   node engine/brand.mjs <videoDir> review    a neutral review pack for the blind viewer (seat C) in the temp folder,
//        no brand in any path: video.mp4 (the phone copy), sheet.jpg (one frame a second, numbered), text.txt (the
//        voice-over and on-screen text in order). Prints the folder. It runs ffmpeg: on our PCs, under the heavy lock.
//   node engine/brand.mjs <videoDir> verdict   reads bi/review/review_viewer.json and review_marketing.json and prints
//        each gate question's expected and actual answer, and any answer that calls it an ad, before check_plan runs.
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawnSync } from "child_process";
import { readJSON } from "../checks/lib.mjs";
import { CAP_TAIL } from "../checks/story_rules.mjs";

export const run = (dir, cmd, file) => {
  const A = (p) => path.join(dir, p), fail = (m, fix) => { console.log(`FAIL ${m}\n     fix: ${fix}`); process.exit(1); };
  const W = fs.existsSync(A("words.json")) ? readJSON(A("words.json")) : null;
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

  if (cmd === "retime") {
    if (!file || !fs.existsSync(file)) fail("no integration plan", "node engine/brand.mjs <videoDir> retime <integration-plan.json>");
    if (!W) fail("no words.json", "voice and mix first (SKILL.md step 4)");
    const IP = readJSON(file), old = IP.beats.map((b) => [b.start_s, b.end_s]), total = Math.max(...old.map((o) => o[1]));
    const mixLen = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", A("audio/mix.wav")], { encoding: "utf8" }).stdout) || W[W.length - 1].e + 3.1;
    let k = 0, prevEnd = 0;
    IP.beats.forEach((b, i) => {
      // match by letters, not word counts: "Fernleaf" in the plan is "Fern leaf" in the voice
      const want = norm(b.spoken).join("").length;
      if (want && W[k]) { b.start_s = +(i === 0 ? 0 : W[k].s).toFixed(2); let got = 0; while (k < W.length && got < want) got += norm(W[k++].w).join("").length; b.end_s = +(W[k - 1].e).toFixed(2); }
      else { b.start_s = +prevEnd.toFixed(2); b.end_s = +(prevEnd + (old[i][1] - old[i][0]) * (mixLen / total)).toFixed(2); }
      prevEnd = b.end_s;
    });
    for (let i = 1; i < IP.beats.length; i++) IP.beats[i - 1].end_s = IP.beats[i].start_s; // beats meet, no gaps
    IP.beats[IP.beats.length - 1].end_s = +mixLen.toFixed(2); if (IP.duration_s !== undefined) IP.duration_s = +mixLen.toFixed(2);
    const move = (s) => { const i = Math.max(0, old.findIndex(([a, b]) => s >= a && s < b)), [a, b] = old[i], B = IP.beats[i]; return +(B.start_s + ((s - a) / Math.max(1e-6, b - a)) * (B.end_s - B.start_s)).toFixed(2); };
    for (const [key, f] of [["anchor", "first_seen_s"], ["turn", "at_s"], ["first_named", "at_s"], ["payoff", "at_s"], ["echo", "at_s"]]) if (IP[key]?.[f] !== undefined && IP[key][f] !== null) IP[key][f] = move(IP[key][f]);
    const names = [IP.brand, IP.name_spoken_as].filter(Boolean).map((x) => norm(x).join(""));
    const said = W.find((w, i) => names.some((nm) => nm.startsWith(norm(w.w).join("")) && norm(W.slice(i, i + 3).map((x) => x.w).join(" ")).join("").startsWith(nm)));
    if (said && IP.first_named) IP.first_named.at_s = +said.s.toFixed(2);
    if (IP.end_card && IP.end_card.at_s !== null && IP.end_card.at_s !== undefined) IP.end_card.at_s = +Math.min(mixLen - 2.5, W[W.length - 1].e + CAP_TAIL + 0.05).toFixed(2);
    if (IP.hook_end_s !== undefined) IP.hook_end_s = Math.min(IP.hook_end_s, IP.beats[0].end_s);
    fs.writeFileSync(file, JSON.stringify(IP, null, 2));
    console.log(`retimed ${IP.beats.length} beats to words.json (${mixLen.toFixed(2)} s): turn ${IP.turn?.at_s} s, first named ${IP.first_named?.at_s} s, echo ${IP.echo?.at_s} s, end card ${IP.end_card?.at_s} s; rerun check_plan.py`);
  }

  if (cmd === "review") {
    const vid = ["out/phone.mp4", "out/share.mp4", "out/final.mp4"].map(A).find((p) => fs.existsSync(p));
    if (!vid) fail("no rendered video", "render and encode first (steps 9 and 10)");
    const out = path.join(os.tmpdir(), `ds-review-${crypto.createHash("sha1").update(dir).digest("hex").slice(0, 8)}`);
    fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
    fs.copyFileSync(vid, path.join(out, "video.mp4"));
    const plan = readJSON(A("plan.json")), secs = Math.ceil(plan.frames / plan.fps), cols = 6, rows = Math.ceil(secs / cols);
    const tile = `fps=1,scale=180:-2,drawtext=text='%{eif\\:t\\:d}s':x=6:y=6:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rows}`;
    let r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", vid, "-vf", tile, "-frames:v", "1", "-q:v", "4", path.join(out, "sheet.jpg")], { encoding: "utf8" });
    if (r.status !== 0) r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", vid, "-vf", `fps=1,scale=180:-2,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", path.join(out, "sheet.jpg")], { encoding: "utf8" });
    const lines = [`Frame sheet: one frame a second, left to right, top to bottom, ${cols} a row (tile n is second n, from 0).`, "", "Voice-over and on-screen text in order:"];
    const caps = []; let cur = null;
    for (const w of W ?? []) { const t = (w.show ?? w.w).trim(); if (!t) continue; if (!cur || /[.!?]$/.test(cur.text)) { cur = { s: w.s, text: t }; caps.push(cur); } else cur.text += " " + t; }
    for (const c of caps) lines.push(`${c.s.toFixed(1)} s: ${c.text}`);
    for (const t of plan.text ?? []) lines.push(`${(t.a / plan.fps).toFixed(1)} s (on screen): ${[t.name, t.big, t.small, t.text, ...(t.lines ?? []), ...(t.claims ?? [])].filter(Boolean).join(" / ")}`);
    fs.writeFileSync(path.join(out, "text.txt"), lines.join("\n") + "\n");
    console.log(`neutral review pack: ${out} (video.mp4, sheet.jpg, text.txt); give the viewer only this folder (brand-integration reviews/REVIEWS.md seat C)`);
  }

  if (cmd === "verdict") {
    const rd = (p) => (fs.existsSync(A(p)) ? readJSON(A(p)) : null), V = rd("bi/review/review_viewer.json"), M = rd("bi/review/review_marketing.json");
    const brand = (rd("bi/brief.json") ?? {}).brand ?? "";
    const show = (q, ans, want, ok) => console.log(`${ok ? "pass" : "FAIL"} q${q}: expected ${want}, got "${String(ans ?? "").slice(0, 140)}"`);
    const first = (a) => (String(a ?? "").trim().match(/^\w+/) ?? [""])[0].toLowerCase();
    if (V) {
      for (const q of ["54", "60", "68"]) { const a = V.answers?.[q]; show(q, a, 'an answer starting "No"', first(a) === "no"); if (/\b(ad|advert|advertisement|commercial|sponsored)\b/i.test(a ?? "")) console.log(`note q${q}: the viewer calls it an ad ("${a}"): the first word passed the gate, read the rest`); }
      const a72 = V.answers?.["72"]; show("72", a72, `the name ${brand}`, !!brand && new RegExp(`\\b${brand.replace(/(\p{L})(?=\p{L})/gu, "$1\\s?")}\\b`, "iu").test(a72 ?? ""));
      console.log(`recap names the brand unprompted: ${brand && new RegExp(brand.split("").join("\\s?"), "i").test(V.recap ?? "") ? "yes" : "no"}`);
    } else console.log("no bi/review/review_viewer.json yet");
    if (M) for (const q of ["96", "97"]) show(q, M.answers?.[q], 'an answer starting "Yes"', first(M.answers?.[q]) === "yes");
    else console.log("no bi/review/review_marketing.json yet");
  }
};
