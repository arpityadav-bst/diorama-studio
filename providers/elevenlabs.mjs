// ElevenLabs adapter: stub for phase A. Same job names as fal.mjs; the key is read from ELEVENLABS_API_KEY
// (environment or ~/.diorama-studio/.env). Phase B will port the existing tts_ts alignment path here.
import { readKey } from "./contract.mjs";

const notYet = (job) => async () => {
  if (!readKey("ELEVENLABS_API_KEY")) throw new Error(`elevenlabs.${job}: ELEVENLABS_API_KEY is not set, and the adapter is not implemented in phase A`);
  throw new Error(`elevenlabs.${job}: not implemented in phase A; set provider to "fal"`);
};

/** @returns {import("./contract.mjs").Provider} */
export function createProvider() {
  return { voice: notYet("voice"), music: notYet("music"), sfx: notYet("sfx"), image: notYet("image"), imageTo3d: notYet("imageTo3d") };
}
