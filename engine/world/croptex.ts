// Painted crop clumps for world/crops.ts: one canvas per crop kind and variant (three variants each), drawn with a
// seeded stream so every render tab paints the same picture. A card is a clump of stems seen from the side, alpha
// cut, tips at the top of the canvas. Kinds: wheat (ears with grains and awns, nodes, a few broken stems, ported from
// the Emu War paddock), corn (tall culms, long arching leaves, cobs with silk, tassels), grass (fine blades), reeds
// (rushes with brown cattail heads) and flowers (stems with leaves and coloured blooms in the plan's colour).
import { ctex, rng } from "../core/paint";

type G = CanvasRenderingContext2D;
const stem = (g: G, pts: (t: number) => [number, number], t1: number, widths: [number, string][]) => {
  g.lineCap = "round";
  for (const [w, c] of widths) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let t = 0; t <= t1 + 1e-6; t += 0.02) { const [x, y] = pts(t); if (t === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
};
const leaf = (g: G, x: number, y: number, dx: number, dy: number, w: number, c: string) => {
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.6, y - Math.abs(dy) * 0.9, x + dx, y + dy); g.stroke();
};

const wheat = (g: G, k: number, hue0: number) => {
  const r = rng(77 + k * 13), n = 10 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const x0 = 40 + (432 * (i + r() * 0.8)) / n, lean = (r() - 0.5) * 90, top = 60 + r() * 180, broken = r() < 0.08;
    const hue = hue0 + r() * 8, light = 52 + r() * 14, sat = 48 + r() * 18, P = (t: number): [number, number] => [x0 + lean * t * t, 1024 - (1024 - top) * t];
    stem(g, P, broken ? 0.55 : 0.9, [[9, `hsl(${hue - 4},${sat - 10}%,${light - 22}%)`], [6, `hsl(${hue},${sat}%,${light - 6}%)`], [2, `hsl(${hue + 4},${sat}%,${light + 14}%)`]]);
    for (const t of [0.32, 0.6]) { const [x, y] = P(t); g.fillStyle = `hsl(${hue - 6},${sat}%,${light - 24}%)`; g.fillRect(x - 5, y - 2, 10, 4); }
    { const [x, y] = P(0.25), s = r() < 0.5 ? -1 : 1; leaf(g, x, y, s * 90, 60, 5, `hsl(${hue - 2},${sat - 12}%,${light - 12}%)`); }
    if (broken) { const [x, y] = P(0.55); g.strokeStyle = `hsl(${hue},${sat}%,${light - 8}%)`; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 70, y + 90); g.stroke(); continue; }
    const [ex, ey] = P(0.9), [tx, ty] = P(1.0), ang = Math.atan2(tx - ex, ey - ty), len = 150 + r() * 40;
    g.save(); g.translate(ex, ey); g.rotate(ang);
    for (let j = 0; j < 13; j++) {
      const y = -j * (len / 13), s = j % 2 ? 1 : -1, w = 13 - Math.abs(j - 5) * 0.6;
      g.fillStyle = `hsl(${hue + 2},${sat + 6}%,${light - 14}%)`; g.beginPath(); g.ellipse(s * 9 + 1.5, y + 1.5, w * 0.62, 14, s * 0.35, 0, 7); g.fill();
      g.fillStyle = `hsl(${hue + 4},${sat + 10}%,${light + 6}%)`; g.beginPath(); g.ellipse(s * 9, y, w * 0.6, 13, s * 0.35, 0, 7); g.fill();
      g.fillStyle = `hsl(${hue + 6},${sat + 10}%,${light + 22}%)`; g.beginPath(); g.ellipse(s * 9 - 3, y - 4, w * 0.2, 5, s * 0.35, 0, 7); g.fill();
      g.strokeStyle = `hsla(${hue + 6},${sat}%,${light + 18}%,0.85)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(s * 9, y - 10); g.lineTo(s * (16 + j * 1.5), y - 70 - r() * 40); g.stroke();
    }
    g.restore();
  }
};
const corn = (g: G, k: number, hue0: number) => {
  const r = rng(301 + k * 17);
  for (let i = 0; i < 3; i++) {
    const x0 = 110 + i * 150 + (r() - 0.5) * 50, lean = (r() - 0.5) * 50, hue = hue0 + r() * 10, P = (t: number): [number, number] => [x0 + lean * t, 1024 - 980 * t];
    stem(g, P, 0.95, [[16, `hsl(${hue - 4},40%,26%)`], [11, `hsl(${hue},45%,38%)`], [3, `hsl(${hue + 6},45%,55%)`]]);
    for (let j = 0; j < 7; j++) { const t = 0.12 + j * 0.11, [x, y] = P(t), s = j % 2 ? 1 : -1; leaf(g, x, y, s * (150 + r() * 80), 120 + r() * 120, 12 - j, `hsl(${hue - 2},${42 + r() * 10}%,${30 + r() * 12}%)`); }
    const [cx, cy] = P(0.45);
    g.fillStyle = `hsl(${hue + 20},30%,52%)`; g.beginPath(); g.ellipse(cx + 16, cy, 14, 60, 0.25, 0, 7); g.fill();
    g.strokeStyle = "hsl(30,45%,40%)"; g.lineWidth = 2; for (let s = 0; s < 6; s++) { g.beginPath(); g.moveTo(cx + 24, cy - 55); g.lineTo(cx + 34 + s * 4, cy - 85 - s * 3); g.stroke(); }
    const [tx, ty] = P(0.95); g.strokeStyle = `hsl(${hue0 + 30},40%,58%)`; g.lineWidth = 3;
    for (let s = 0; s < 7; s++) { g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + (s - 3) * 14, ty - 40 - r() * 30); g.stroke(); }
  }
};
const grass = (g: G, k: number, hue0: number) => {
  const r = rng(503 + k * 7);
  for (let i = 0; i < 60; i++) {
    const x0 = 20 + r() * 472, h = 500 + r() * 480, lean = (r() - 0.5) * 140, hue = hue0 + r() * 14, l = 26 + r() * 22;
    g.fillStyle = `hsl(${hue},${40 + r() * 20}%,${l}%)`; g.beginPath(); g.moveTo(x0 - 6, 1024); g.quadraticCurveTo(x0 + lean * 0.3, 1024 - h * 0.6, x0 + lean, 1024 - h); g.quadraticCurveTo(x0 + lean * 0.3 + 4, 1024 - h * 0.6, x0 + 6, 1024); g.fill();
  }
};
const reeds = (g: G, k: number, hue0: number) => {
  const r = rng(709 + k * 11);
  for (let i = 0; i < 14; i++) {
    const x0 = 30 + r() * 452, top = 40 + r() * 260, lean = (r() - 0.5) * 60, hue = hue0 + r() * 10, P = (t: number): [number, number] => [x0 + lean * t * t, 1024 - (1024 - top) * t];
    stem(g, P, 1, [[7, `hsl(${hue},35%,24%)`], [3, `hsl(${hue + 4},40%,40%)`]]);
    if (r() < 0.6) { const [x, y] = P(0.82); g.fillStyle = "hsl(24,40%,26%)"; g.beginPath(); g.ellipse(x, y, 11, 46, 0, 0, 7); g.fill(); g.fillStyle = "hsl(24,35%,36%)"; g.beginPath(); g.ellipse(x - 3, y - 6, 4, 34, 0, 0, 7); g.fill(); }
    else leaf(g, ...P(0.4), (r() - 0.5) * 220, 160, 5, `hsl(${hue - 4},38%,${30 + r() * 10}%)`);
  }
};
const flowers = (g: G, k: number, hue0: number, bloom: string) => {
  const r = rng(907 + k * 5);
  grass(g, k + 9, hue0);
  for (let i = 0; i < 9; i++) {
    const x0 = 40 + r() * 432, top = 220 + r() * 360, P = (t: number): [number, number] => [x0 + (r() - 0.5) * 4, 1024 - (1024 - top) * t];
    stem(g, P, 1, [[5, `hsl(${hue0 + 6},38%,28%)`]]);
    const [x, y] = P(1);
    for (let p = 0; p < 6; p++) { const a = (p / 6) * Math.PI * 2; g.fillStyle = bloom; g.beginPath(); g.ellipse(x + Math.cos(a) * 18, y + Math.sin(a) * 18, 16, 10, a, 0, 7); g.fill(); }
    g.fillStyle = "#f2c840"; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  }
};

/** the painted clump texture for a crop kind, variant k (0..2), its base hue and bloom colour */
export const cropTex = (kind: string, k: number, hue: number, bloom = "#e0567a") =>
  ctex(`crop_${kind}_${k}_${hue}_${bloom}`, 512, 1024, (g) => {
    g.clearRect(0, 0, 512, 1024);
    if (kind === "corn") corn(g, k, hue); else if (kind === "grass") grass(g, k, hue); else if (kind === "reeds") reeds(g, k, hue);
    else if (kind === "flowers") flowers(g, k, hue, bloom); else wheat(g, k, hue);
  });
/** per kind: card [width, height] in metres, base hue, spacing (m) and how much a trail flattens it */
export const CROP: Record<string, { w: number; h: number; hue: number; step: number; flat: number }> = {
  wheat: { w: 0.46, h: 1.0, hue: 38, step: 0.26, flat: 0.62 },
  corn: { w: 0.9, h: 2.3, hue: 92, step: 0.55, flat: 0.5 },
  grass: { w: 0.5, h: 0.45, hue: 78, step: 0.3, flat: 0.55 },
  reeds: { w: 0.55, h: 1.6, hue: 70, step: 0.32, flat: 0.5 },
  flowers: { w: 0.5, h: 0.55, hue: 88, step: 0.32, flat: 0.55 },
};
