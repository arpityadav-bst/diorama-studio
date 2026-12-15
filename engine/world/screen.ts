// A screen that is visibly doing something (DRYRUN-4 row 7, brand review Q60: a flat colour on a branded screen reads
// as a frozen PC and stops the story). An abstract work view drawn per frame on a canvas: rows of placeholder lines,
// each with a progress bar that fills in turn and ends in a tick, a moving activity trace and a blinking cursor.
// No words, no logos, no numbers: it shows work happening, never a mocked product screen.
//   ui: { kind: "work" | "idle" | "done", a, b, rows, color, ground, label }   frames a to b fill the rows in turn;
//   label: the one word allowed, the brand's name in the title bar, so a character can read it off the product;
//   jobs: n jobs run one after another between a and b (or a list of the frames each job ends on, so a tick can land
//   on a spoken word); each ends in a big tick ("job done") and the rows reset for
//   the next, with one pip per finished job in the title bar; dark: [[from, to]] the screen sleeps (fades to black,
//   its glow goes out), so the product can visibly end the night on its own (DRYRUN-4 fix run, lesson 54);
//   before a the rows wait (one slow pulse), after b every row is ticked and the trace settles.
import * as THREE from "three";

export type UiSpec = { kind?: "work" | "idle" | "done"; a?: number; b?: number; rows?: number; color?: string; ground?: string; label?: string; jobs?: number | number[]; dark?: [number, number][] };
const W = 512, H = 320;
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

export const uiScreen = (U: UiSpec, fps = 30) => {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const col = U.color ?? "#2f6dff", ground = U.ground ?? "#0d1424", n = U.rows ?? 5, a = U.a ?? 0, b = U.b ?? a + 10 * fps;
  let last = -1;
  const nJ = typeof U.jobs === "number" ? Math.max(1, U.jobs) : 1;
  const jobEnds = () => (Array.isArray(U.jobs) ? U.jobs : Array.from({ length: nJ }, (_, k) => a + ((b - a) * (k + 1)) / nJ));
  /** 0..1, how far the screen has gone to sleep (dark spans fade out over 12 frames) */
  const sleep = (f: number) => { const D = (U.dark ?? []).find(([x, y]) => f >= x && f < y); return D ? Math.min(1, (f - D[0]) / 12) : 0; };
  const draw = (f: number) => {
    if (f === last) return; last = f;
    const kind = U.kind ?? "work", t = f / fps;
    // progress of the whole list, 0..1 (rows fill one after another, each eased)
    const P0 = kind === "done" ? 1 : kind === "idle" ? 0 : Math.max(0, Math.min(1, (f - a) / Math.max(1, b - a)));
    const ends = jobEnds(), J = ends.length, done = ends.filter((e) => f >= e).length, sinceJob = done ? f - ends[done - 1] : Infinity;
    const flash = kind === "work" && J > 1 && done >= 1 && sinceJob < 20, s0 = done ? ends[done - 1] + 20 : a, e0 = ends[Math.min(done, J - 1)];
    const P = kind !== "work" || J === 1 ? P0 : done >= J || flash ? 1 : Math.max(0, Math.min(1, (f - s0) / Math.max(1, e0 - s0)));
    g.fillStyle = ground; g.fillRect(0, 0, W, H);
    g.fillStyle = col; g.globalAlpha = 0.9; g.fillRect(0, 0, W, 34); g.globalAlpha = 1; // title bar
    for (let k = 0; k < 3; k++) { g.fillStyle = "rgba(255,255,255,0.55)"; g.beginPath(); g.arc(18 + k * 16, 17, 5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(W - 150, 12, 120, 10);
    if (U.label) { g.fillStyle = "#ffffff"; g.font = "900 24px Nunito, Arial, sans-serif"; g.textBaseline = "middle"; g.fillText(U.label, 74, 18); }
    for (let k = 0; k < J && J > 1; k++) { g.fillStyle = k < done ? "#ffffff" : "rgba(255,255,255,0.3)"; g.beginPath(); g.arc(W - 170 - k * 20, 17, 6, 0, Math.PI * 2); g.fill(); } // jobs done
    const top = 50, rh = (H - top - 70) / n;
    for (let r = 0; r < n; r++) {
      const y = top + r * rh, p = Math.max(0, Math.min(1, P * n - r)), e = p * p * (3 - 2 * p), done = p >= 1;
      g.fillStyle = done ? col : "rgba(255,255,255,0.18)"; g.beginPath(); g.arc(24, y + rh / 2, 9, 0, Math.PI * 2); g.fill();
      if (done) { g.strokeStyle = "#ffffff"; g.lineWidth = 3; g.beginPath(); g.moveTo(19, y + rh / 2); g.lineTo(23, y + rh / 2 + 5); g.lineTo(30, y + rh / 2 - 5); g.stroke(); }
      g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(46, y + rh * 0.22, 90 + 110 * hash(r + 3), 8); // a "line of text" with no words
      g.fillStyle = "rgba(255,255,255,0.2)"; g.fillRect(46, y + rh * 0.55, 60 + 80 * hash(r + 9), 6);
      const bx = 300, bw = W - bx - 24, by = y + rh * 0.35;
      g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(bx, by, bw, 10);
      g.fillStyle = col; g.fillRect(bx, by, bw * e, 10);
      if (p > 0 && p < 1) { g.fillStyle = "rgba(255,255,255,0.85)"; g.fillRect(bx + bw * e - 3, by - 2, 4, 14); } // the working edge
    }
    // activity trace along the bottom: busy while work runs, flat and calm when done or idle
    const busy = kind === "work" && P > 0 && P < 1 ? 1 : 0.12;
    g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
    for (let x = 0; x <= W - 40; x += 6) {
      const y = H - 34 - busy * 16 * (Math.sin(x * 0.045 + t * 5.2) * 0.6 + Math.sin(x * 0.11 - t * 8.3) * 0.4);
      if (x === 0) g.moveTo(20 + x, y); else g.lineTo(20 + x, y);
    }
    g.stroke();
    if (Math.floor(t * 2) % 2 === 0) { g.fillStyle = "#ffffff"; g.fillRect(W - 40, H - 52, 10, 22); } // the cursor
    if (flash) { // job done: a big tick, then the next job's rows start empty
      const r = 70 * Math.min(1, sinceJob / 5); g.globalAlpha = Math.min(1, (20 - sinceJob) / 6); g.fillStyle = col; g.beginPath(); g.arc(W / 2, H / 2, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#ffffff"; g.lineWidth = 12; g.beginPath(); g.moveTo(W / 2 - r * 0.4, H / 2); g.lineTo(W / 2 - r * 0.1, H / 2 + r * 0.32); g.lineTo(W / 2 + r * 0.45, H / 2 - r * 0.3); g.stroke(); g.globalAlpha = 1;
    }
    const dk = sleep(f);
    if (dk > 0) { g.globalAlpha = dk; g.fillStyle = "#000000"; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (kind === "idle") { g.globalAlpha = 0.25 + 0.2 * Math.sin(t * 2); g.fillStyle = col; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    tex.needsUpdate = true;
  };
  draw(0);
  return { tex, draw, sleep, active: (f: number) => (U.kind ?? "work") === "work" && f >= a && f < b && sleep(f) < 1 };
};
