// Text beats from plan.text, drawn over the world: titles (white lead-in, sized down when long so its pop stays in the safe area, big keyword line), callouts pinned to a
// spot in the world (at, or keys [f, x, y, z]) and drawn OFF the spot with a leader line to it (DRYRUN-3 row 13),
// label chips, and the brand end card (EndCard.tsx). Each pops in at its start frame and unmounts at its end. Sizes
// scale by the short side and positions follow text/layout.json, so the text sits inside the safe area.
import React from "react";
import * as THREE from "three";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { PLAN, TextSpec, lerpKey } from "../core/plan";
import { camAt, applyCam } from "../core/camera";
import { NAVY, YEL, lay, brandStyle } from "./style";
import { EndCard } from "./EndCard";

// the pop-in: a quick overshoot that lands on exactly 1 at SETTLE frames and stays there (the old damped cosine never
// reached 1, so held titles and chips kept wobbling by sub-pixels: LESSONS 63)
const SETTLE = 9;
const pop = (age: number) => (age < 0 ? 0 : age >= SETTLE ? 1 : 1 + 0.14 * Math.sin((2 * Math.PI * age) / SETTLE) * (1 - age / SETTLE));
const tf = (s: number, pre = "") => (s === 1 ? pre || "none" : `${pre} scale(${s})`.trim());
const px = Math.round;
const cam = new THREE.PerspectiveCamera(40, 9 / 16, 0.05, 1500);
const live = (t: TextSpec, f: number) => f >= t.a && f < t.b;
type Co = { i: number; x: number; y: number; ax: number; ay: number; lines: string[]; age: number };

export const Overlay: React.FC = () => {
  const f = useCurrentFrame(), P = PLAN;
  if (!P?.text?.length) return null;
  const L = lay(P.width, P.height), { W, H, k, safe } = L, S = brandStyle();
  applyCam(cam, camAt(f));
  const title = P.text.find((t) => t.kind === "title" && live(t, f));
  const callouts = P.text.filter((t) => t.kind === "callout" && live(t, f)).map((t, i) => {
    const at = t.keys ? lerpKey(t.keys, f) : t.at!;
    const p = new THREE.Vector3(at[0], at[1], at[2]).project(cam);
    if (p.z > 1) return null;
    const ax = (p.x * 0.5 + 0.5) * W, ay = (0.5 - p.y * 0.5) * H;
    // the box sits up and to the open side of its anchor, kept inside the safe area (half its width from the text)
    const half = ((80 + 31 * (t.lines?.[0]?.length ?? 0) + 25 * (t.lines?.[1]?.length ?? 0)) * k) / 2, off = (t.off ?? [ax < W / 2 ? 1 : -1, -1]) as number[];
    const x = Math.max(safe.x0 * W + half, Math.min(safe.x1 * W - half, ax + off[0] * (half + 40 * k))), y = Math.max(safe.y0 * H + 50 * k, Math.min(safe.y1 * H - 60 * k, ay + off[1] * 150 * k));
    return { i, x: px(x), y: px(y), ax, ay, lines: t.lines ?? [], age: f - t.a };
  }).filter(Boolean) as Co[];
  const chips = P.text.filter((t) => t.kind === "chip" && live(t, f));
  const end = P.text.find((t) => t.kind === "endcard" && live(t, f));
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        {callouts.map((c) => <g key={c.i} opacity={Math.min(1, c.age / 4)}><line x1={c.x} y1={c.y} x2={c.ax} y2={c.ay} stroke="#fff" strokeWidth={5 * k} strokeLinecap="round" /><circle cx={c.ax} cy={c.ay} r={9 * k} fill={S.key} stroke="#fff" strokeWidth={3 * k} /></g>)}
      </svg>
      {title && (
        <div style={{ position: "absolute", top: px(L.titleTop), width: "100%", textAlign: "center", transform: tf(pop(f - title.a)), transformOrigin: "50% 60%" }}>
          <div style={{ fontFamily: S.headline, fontWeight: 800, fontSize: px(Math.min(70, 1500 / Math.max(1, (title.small ?? "").length)) * k), color: "#fff", WebkitTextStroke: `${px(11 * k)}px ${S.plate}`, paintOrder: "stroke fill", lineHeight: 1.05 }}>
            <span data-zone="title">{title.small}</span>
          </div>
          <div style={{ fontFamily: S.headline, fontSize: px(150 * k), color: S.B.primary ? "#fff" : YEL, WebkitTextStroke: `${px(15 * k)}px ${S.plate}`, paintOrder: "stroke fill", lineHeight: 1.0, textShadow: `0 ${10 * k}px 0 ${S.plate}, 0 ${18 * k}px ${24 * k}px rgba(0,0,0,0.35)` }}>
            <span data-zone="title">{title.big}</span>
          </div>
        </div>
      )}
      {callouts.map((c) => (
        <div key={c.i} data-zone="callout" style={{ position: "absolute", left: c.x, top: c.y, transform: tf(pop(c.age), "translate(-50%, -50%)"), display: "flex", alignItems: "center", gap: 14 * k,
          background: S.B.primary ?? NAVY, borderRadius: 18 * k, padding: `${12 * k}px ${26 * k}px`, boxShadow: "0 8px 22px rgba(0,0,0,0.35)", border: `${4 * k}px solid #fff` }}>
          <div style={{ fontFamily: S.headline, fontSize: 50 * k, color: S.B.primary ? S.ink : "#fff", lineHeight: 1 }}>{c.lines[0]}</div>
          {c.lines[1] && <div style={{ fontFamily: S.headline, fontSize: 40 * k, color: S.B.primary ? S.ink : YEL, lineHeight: 1 }}>{c.lines[1]}</div>}
        </div>
      ))}
      <div style={{ position: "absolute", left: px(L.chipX), top: px(L.chipY), display: "flex", flexDirection: "column", gap: px(18 * k) }}>
        {chips.map((c, i) => (
          <div key={i} data-zone="chip" style={{ display: "flex", alignItems: "center", gap: 16 * k, background: S.B.primary ?? NAVY, borderRadius: 16 * k, padding: `${14 * k}px ${28 * k}px ${14 * k}px ${18 * k}px`,
            transform: tf(pop(f - c.a)), transformOrigin: "0% 50%", boxShadow: "0 8px 20px rgba(0,0,0,0.35)" }}>
            <div style={{ width: 12 * k, height: 48 * k, borderRadius: 6 * k, background: S.key }} />
            <div style={{ fontFamily: S.headline, fontSize: px(48 * k), color: S.B.primary ? S.ink : "#fff", letterSpacing: 1 }}>{c.text}</div>
          </div>
        ))}
      </div>
      {end && <EndCard t={end} f={f} />}
    </AbsoluteFill>
  );
};
