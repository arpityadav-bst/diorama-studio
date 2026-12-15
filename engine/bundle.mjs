// Shared by render.mjs and the scene probe: link the video folder (public/v) and the per-user assets (public/user),
// read ~/.diorama-studio/config.json (gl backend, concurrency, temp folder), bundle once and select the composition.
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
// ANGLE prints the same shader warning (X3595) dozens of times per render or probe (DRYRUN-1 row 17): renders run at
// logLevel "error" and print the page's own warnings and errors through this filter instead
export const quiet = { logLevel: "error", onBrowserLog: (l) => { if ((l.type === "error" || l.type === "warning") && !/X3595|Program Info Log/.test(l.text)) console.log(`page ${l.type}: ${l.text.slice(0, 300)}`); } };

export const ENGINE = path.dirname(fileURLToPath(import.meta.url));
export const HOME = path.join(os.homedir(), ".diorama-studio");
export const config = () => { const p = path.join(HOME, "config.json"); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {}; };

export const prepare = async (videoDir, props = {}) => {
  process.chdir(ENGINE); // Remotion keeps its browser in <cwd>/node_modules/.remotion: from anywhere else it downloads another copy
  const cfg = config(), tmp = cfg.tmpDir ?? path.join(ENGINE, ".rtmp");
  fs.mkdirSync(tmp, { recursive: true });
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = tmp;
  const link = (name, target) => {
    const p = path.join(ENGINE, "public", name);
    try { fs.lstatSync(p); fs.rmSync(p, { recursive: false, force: true }); } catch { /* not there */ }
    if (fs.existsSync(target)) fs.symlinkSync(target, p, "junction");
  };
  link("v", videoDir);
  link("user", path.join(HOME, "assets"));
  const { bundle } = await import("@remotion/bundler");
  const { selectComposition } = await import("@remotion/renderer");
  const serveUrl = await bundle({ entryPoint: path.join(ENGINE, "index.ts"), publicDir: path.join(ENGINE, "public") });
  const inputProps = { plan: "v/plan.json", ...props }, chromiumOptions = { gl: cfg.gl ?? "angle" };
  const composition = await selectComposition({ serveUrl, id: "Video", inputProps, chromiumOptions });
  return { serveUrl, composition, inputProps, chromiumOptions, concurrency: Math.min(4, cfg.concurrency ?? 4), cleanup: () => { fs.rmSync(serveUrl, { recursive: true, force: true }); for (const n of ["v", "user"]) fs.rmSync(path.join(ENGINE, "public", n), { force: true }); } };
};
export const renderer = () => import("@remotion/renderer");
