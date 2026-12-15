// Sharpness (LESSONS 73): the shot's subject is always sharp, the background softens gently and never to mush, and the
// foreground blurs only on tilt-shift wides. On every 15th frame outside transitions, at 540x960: the variance of the
// luma Laplacian inside the focus target's screen box (scene_probe logs it as `foc` in work/scan.jsonl) and across
// the whole frame outside the caption band. A soft subject or a soft frame fails.
//   node checks/sharp_rules.mjs <videoDir> [--file out/final.mp4]   prints the measures (calibration)
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";

export const SHARP = { step: 15, subj: 14, frame: 9, minBox: 0.05 }; // Laplacian variance floors (luma 0..255 at 540x960)
const W = 540, H = 960;

const lapVar = (g, x0, y0, x1, y1) => {
  let s = 0, s2 = 0, n = 0;
  for (let y = Math.max(1, y0); y < Math.min(H - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(W - 1, x1); x++) {
    const i = y * W + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W];
    s += l; s2 += l * l; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
};
const focusBoxes = (scanPath) => {
  const m = new Map();
  if (!fs.existsSync(scanPath)) return m;
  for (const l of fs.readFileSync(scanPath, "utf8").split("\n")) {
    if (!l.startsWith("DSCAN ")) continue;
    const x = JSON.parse(l.slice(6)); if ("foc" in x) m.set(x.f, x.foc);
  }
  return m;
};

/** rows { f, subj, frame } per sampled frame; cap = [top, bottom] of the caption band as frame fractions */
export const measureSharp = (vid, scanPath, frames, cap, skip = () => false) => new Promise((res) => {
  const foc = focusBoxes(scanPath), rows = [], FS = W * H, want = [];
  for (let f = 0; f < frames; f += SHARP.step) if (!skip(f)) want.push(f);
  const sel = want.map((f) => `eq(n\\,${f})`).join("+");
  const p = spawn("ffmpeg", ["-v", "error", "-i", vid, "-vf", `select='${sel}',scale=${W}:${H}:flags=area,format=gray`, "-vsync", "0", "-f", "rawvideo", "-"]);
  let buf = Buffer.alloc(0), k = 0;
  p.stdout.on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= FS && k < want.length) {
      const g = buf.subarray(0, FS), f = want[k++], c0 = Math.floor(cap[0] * H), c1 = Math.ceil(cap[1] * H);
      // the frame outside the caption band: above it and below it, weighted by area
      const a = lapVar(g, 0, 0, W, c0), b = lapVar(g, 0, c1, W, H), frame = (a * c0 + b * (H - c1)) / Math.max(1, c0 + H - c1);
      // the focus box from the nearest probe sample, clipped to the frame and kept off the caption band
      const r = foc.get(f) ?? foc.get(f + 1) ?? foc.get(f - 1);
      let subj = null;
      if (r) {
        const x0 = Math.max(0, r[0]) * W, x1 = Math.min(1, r[2]) * W; let y0 = Math.max(0, r[1]) * H, y1 = Math.min(1, r[3]) * H;
        if (y0 < c1 && y1 > c0) { if (c0 - y0 > y1 - c1) y1 = Math.min(y1, c0); else y0 = Math.max(y0, c1); }
        if (x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) >= SHARP.minBox * SHARP.minBox * W * H) subj = lapVar(g, x0 | 0, y0 | 0, Math.ceil(x1), Math.ceil(y1));
      }
      rows.push({ f, subj, frame });
      buf = buf.subarray(FS);
    }
  });
  p.on("close", () => res(rows));
});

/** fail lines: (id, message, fix) */
export const sharpRules = async (vid, scanPath, frames, cap, skip, fail) => {
  const rows = await measureSharp(vid, scanPath, frames, cap, skip);
  const soft = rows.filter((r) => r.subj !== null && r.subj < SHARP.subj), mush = rows.filter((r) => r.frame < SHARP.frame);
  const fr = (l) => l.slice(0, 8).map((r) => r.f).join(", ") + (l.length > 8 ? ` (+${l.length - 8})` : "");
  if (soft.length) fail("sharp.subject", `the shot's subject is soft at frames ${fr(soft)} (detail ${soft.map((r) => r.subj.toFixed(0)).slice(0, 8).join(", ")}, at least ${SHARP.subj})`, "the lens focuses on cam.frame.on: put the shot's subject there; the blur caps are in engine/core/baseline.json dof");
  if (mush.length) fail("sharp.frame", `the whole frame is soft at frames ${fr(mush)} (detail ${mush.map((r) => r.frame.toFixed(0)).slice(0, 8).join(", ")}, at least ${SHARP.frame})`, "too much lens blur or a haze wall: check the focus target and the shot's distance");
  return rows;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2]), i = process.argv.indexOf("--file"), plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
  const rows = await measureSharp(path.join(dir, i > 0 ? process.argv[i + 1] : "out/final.mp4"), path.join(dir, "work", "scan.jsonl"), plan.frames, [0.6, 0.8]);
  for (const r of rows) console.log(r.f, r.subj === null ? "-" : r.subj.toFixed(1), r.frame.toFixed(1));
}
