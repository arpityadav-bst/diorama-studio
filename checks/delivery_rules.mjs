// Delivery rules (LESSONS 65), called by render_qa: lightweight but crisp. final.mp4 is the one output: under 70 MB,
// portrait 1080x1920, and a pixelation guard: SSIM against the render master (work/raw.mp4) on 8 frames spread through
// the video, 0.97 or more. A phone or share copy left by an older version fails: final.mp4 is the deliverable.
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { DELIVERY } from "../engine/delivery.mjs";

const probe = (f) => JSON.parse(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", f], { encoding: "utf8" }).stdout || "{}").streams?.[0];

/** SSIM (all planes) of a against b on n frames spread through `frames`, both at half size (540x960, area): blocking
 *  and smearing show at viewing scale, the static grain and in-focus texture the encode thins do not (LESSONS 73: a
 *  sharp wheat field read 0.955 at full size against 0.97 here, with no visible difference); null when ffmpeg gives none */
const ssim = (a, b, frames, n) => {
  const step = Math.max(1, Math.floor(frames / n)), sel = `select='not(mod(n\\,${step}))*lt(n\\,${step * n})',setpts=N/TB,scale=540:960:flags=area`;
  const r = spawnSync("ffmpeg", ["-v", "info", "-nostats", "-i", a, "-i", b, "-an", "-lavfi", `[0:v]${sel}[x];[1:v]${sel}[y];[x][y]ssim`, "-f", "null", "-"], { encoding: "utf8" });
  const m = /SSIM .*All:([0-9.]+)/.exec(r.stderr ?? "");
  return m ? Number(m[1]) : null;
};

export const deliveryRules = (dir, plan, R, rep) => {
  const out = path.join(dir, "out"), raw = path.join(dir, "work", "raw.mp4"), D = DELIVERY;
  for (const old of ["phone.mp4", "share.mp4"]) if (fs.existsSync(path.join(out, old))) R.fail(`deliver.extra.${old}`, `out/${old} is there; final.mp4 is the only output`, "delete it (engine/encode.mjs removes it on the next encode)");
  for (const [name, limit, bar] of [["final.mp4", D.finalMB, D.ssim.final]]) {
    const f = path.join(out, name);
    if (!fs.existsSync(f)) { R.fail("deliver.final", "out/final.mp4 is missing", "node engine/encode.mjs <videoDir>"); continue; }
    const mb = fs.statSync(f).size / 1048576, v = probe(f);
    if (mb >= limit) R.fail(`deliver.size.${name}`, `${name} is ${mb.toFixed(1)} MB (under ${limit} MB, at any length)`, "re-encode with engine/encode.mjs (it caps the bitrate from the length); if it refuses, split the video or shorten it");
    if (v?.width !== D.width || v?.height !== D.height) R.fail(`deliver.frame.${name}`, `${name} is ${v?.width}x${v?.height}; every output is portrait ${D.width}x${D.height}`, "render at 1080x1920 and never scale in the encode");
    if (!fs.existsSync(raw)) { R.note(`delivery: no work/raw.mp4, the ${name} SSIM guard skipped`); continue; }
    const s = ssim(f, raw, plan.frames, D.ssim.frames);
    if (s === null) R.fail(`deliver.ssim.${name}`, `no SSIM for ${name} against work/raw.mp4`, "check both files decode at the same size");
    else if (s < bar) R.fail(`deliver.ssim.${name}`, `${name} is pixelated: SSIM ${s.toFixed(3)} against the render master (at least ${bar})`, "the bitrate is too low for 1080x1920: split the video or shorten it; never ship a starved encode");
    rep?.push(`DELIVER ${name} ${mb.toFixed(1)} MB ${v?.width}x${v?.height} SSIM ${s?.toFixed(3) ?? "n/a"}`);
  }
};
