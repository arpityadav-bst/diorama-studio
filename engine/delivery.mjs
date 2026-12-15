// The delivery rule (LESSONS 65, Appy 2026-12-15): every video is lightweight but crisp. final.mp4 is under 70 MB at
// any length, never pixelated, always portrait 1080x1920 (nothing above 1080p), and it is the only output (no phone or
// share copies). encode.mjs caps the bitrate from these numbers; checks/delivery_rules.mjs (in render_qa) proves them.
export const DELIVERY = {
  width: 1080, height: 1920,
  finalMB: 70,      // final.mp4 always under this, after the audio
  minKbps: 4000,    // below about 4 Mbps a 1080x1920 frame starts to pixelate: split or shorten instead
  audioKbps: 192,   // final.mp4's AAC
  ssim: { final: 0.97, frames: 8 }, // against the render master (work/raw.mp4)
};
/** the final's video bitrate cap (kbps) for a length in seconds: the file lands under finalMB with 5% headroom */
export const finalCapKbps = (sec) => Math.floor((DELIVERY.finalMB * 8 * 1024 * 0.95) / sec - DELIVERY.audioKbps);
