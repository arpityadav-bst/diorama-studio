// The brand end card (plan.text kind "endcard", SKILL.md "Brand handoff"): the brand name or its lockup plus at most
// two provable claim lines word for word, last in the video, never a URL (DRYRUN-4 rows 14, 23). It owns its own safe
// zone (layout.json `endcard`, shares of the frame): captions stop when it appears, and every line is auto-fitted to
// the zone's width, so a long name or claim shrinks instead of spilling. The ground is the brand's primary colour;
// with `inworld` (brand-integration end_card.in_world) the card sits over the last story frame: no ground, the claims
// on primary-colour pills. Fades in over 8 frames and holds at least 2.5 s (checked by render_qa and scene_probe).
import React from "react";
import { Img } from "remotion";
import { TextSpec, vfile, PLAN } from "../core/plan";
import LAYOUT from "./layout.json";
import { lay, brandStyle, NAVY } from "./style";

/** type size that fits `text` into `w` pixels on one line (Nunito Black is about 0.62 em per character) */
const fit = (text: string, w: number, max: number) => Math.round(Math.min(max, w / Math.max(1, text.length * 0.62))); // whole pixels: held text never re-rasterises

export const EndCard: React.FC<{ t: TextSpec; f: number }> = ({ t, f }) => {
  const P = PLAN!, L = lay(P.width, P.height), k = L.k, S = brandStyle(), B = S.B, LT = LAYOUT, Z = t.zone === "top" ? LT.endcardTop : LT.endcard; // zone: "top" when the subject is low (scene_probe endcard.subject)
  const ground = B.primary ?? NAVY, dark = S.lum(ground) < 0.45, lock = B.lockup;
  const W = !!t.inworld, needPanel = !!lock && (W || (lock.on === "light" && dark) || (lock.on === "dark" && !dark));
  const panel = lock?.on === "light" ? (B.accent && S.lum(B.accent) > 0.6 ? B.accent : "#ffffff") : B.text ?? "#1c1c1c";
  const ink = dark ? "#ffffff" : B.text ?? "#1c1c1c", fade = Math.min(1, (f - t.a) / 8);
  const zw = (Z.x1 - Z.x0) * L.W, name = t.name ?? B.name ?? "", claims = (t.claims ?? []).slice(0, 2);
  const pill = W ? 68 * k : 0, nameSize = fit(name, zw - pill, 150 * k), claimSize = Math.round(Math.min(...claims.map((c) => fit(c, zw - pill, 64 * k)), 64 * k));
  return (
    <div style={{ position: "absolute", inset: 0, background: W ? "transparent" : ground, opacity: fade }}>
      <div style={{ position: "absolute", left: Math.round(Z.x0 * L.W), width: Math.round(zw), top: Math.round(Z.y0 * L.H), height: Math.round((Z.y1 - Z.y0) * L.H), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34 * k }}>
        {lock ? (
          <div style={{ background: needPanel ? panel : "transparent", borderRadius: 40 * k, padding: `${40 * k}px ${56 * k}px` }}>
            <Img data-zone="endcard" src={vfile(lock.file)} style={{ width: Math.min(zw * 0.8, 0.62 * L.W), display: "block" }} />
          </div>
        ) : (
          <div data-zone="endcard" style={{ fontFamily: S.headline, fontSize: nameSize, color: W ? "#ffffff" : ink, whiteSpace: "nowrap", lineHeight: 1,
            ...(W ? { background: ground, borderRadius: 36 * k, padding: `${26 * k}px ${44 * k}px`, boxShadow: `0 ${8 * k}px ${30 * k}px rgba(0,0,0,0.35)` } : {}) }}>{name}</div>
        )}
        {claims.map((c, i) => (
          <div key={i} data-zone="endcard" style={{ fontFamily: S.body, fontSize: claimSize, whiteSpace: "nowrap", color: W ? (dark ? "#ffffff" : B.text ?? "#1c1c1c") : ink, background: W ? "rgba(10,14,24,0.72)" : "transparent", borderRadius: 999, padding: W ? `${14 * k}px ${34 * k}px` : 0, textAlign: "center", lineHeight: 1.15 }}>{c}</div>
        ))}
      </div>
    </div>
  );
};
