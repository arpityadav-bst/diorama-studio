# fal models for diorama-studio

Read on fal's model pages on 2026-12-14. No calls were made.

- **Auth:** the `FAL_KEY` environment variable.
- **Endpoint pattern:** `https://fal.run/<id>` (queue at `https://queue.fal.run/<id>`).
- **Prices:** fal's list prices in USD. Re-check them at https://fal.ai/pricing before budgeting, because they change.
- **[unconfirmed]** marks anything the page did not state clearly.

| Job | Model id | Key inputs | Output | Price | Source |
|---|---|---|---|---|---|
| Voice (default) | `elevenlabs/tts/eleven-v4` | `text` (up to 5,000 chars, audio tags, IPA in slashes), `voice` (name, e.g. "Chris"), `stability`, `similarity_boost`, `language_code` (ISO 639-1), `apply_text_normalization`, `timestamps: true`, `output_format` (mp3 or pcm_48000) | `audio.url`, `timestamps` list | $0.08 per 1,000 chars | https://fal.ai/models/elevenlabs/tts/eleven-v4/llms.txt |
| Voice (needs a speed control) | `fal-ai/elevenlabs/tts/multilingual-v2` | as above, plus `speed` 0.7 to 1.2 | `audio.url`, `timestamps` (per word) | $0.10 per 1,000 chars | https://fal.ai/models/fal-ai/elevenlabs/tts/multilingual-v2/llms.txt |
| Word timings fallback | `fal-ai/elevenlabs/forced-alignment` | `audio_url`, `text` | `words`, `characters`, `loss` | $0.22 per hour of audio, rounded up (so $0.22 per video) | https://fal.ai/models/fal-ai/elevenlabs/forced-alignment/llms.txt |
| VO check (transcribe the VO, diff against the script) | `fal-ai/whisper` | `audio_url`, `language`, `chunk_level: "word"` | `text`, `chunks`, `inferred_languages` | page shows "$0 per compute second" [unconfirmed] | https://fal.ai/models/fal-ai/whisper/llms.txt |
| Music | `elevenlabs/music/v2` | `prompt`, `music_length_ms` (3,000 to 600,000), `force_instrumental`, or `composition_plan` + `seed` | `audio` (mp3, default 48 kHz 192 kbps) | $0.60 per output minute, rounded up | https://fal.ai/models/elevenlabs/music/v2/llms.txt |
| Sound effects | `fal-ai/elevenlabs/sound-effects/v2` | `text`, `duration_seconds` (0.5 to 22), `loop`, `prompt_influence` | `audio.url` (mp3) | $0.002 per second | https://fal.ai/models/fal-ai/elevenlabs/sound-effects/v2/llms.txt |
| Image (reference, image-to-3D input) | `fal-ai/nano-banana-pro` | `prompt`, `aspect_ratio` (incl. 9:16, 16:9, 1:1), `resolution` 1K, 2K or 4K, `num_images` 1 to 4, reference images for edits | `images[].url` | $0.15 per image; 4K is double | https://fal.ai/models/fal-ai/nano-banana-pro/llms.txt |
| Image (cheap) | `fal-ai/bytedance/seedream/v4.5/text-to-image` | `prompt`, `image_size` (each side 1,920 to 4,096; 9:16 preset [unconfirmed]) | `images[].url` | $0.04 per image | https://fal.ai/models/fal-ai/bytedance/seedream/v4.5/text-to-image/llms.txt |
| Image to 3D (default) | `tripo3d/h3.5/image-to-3d` | `image_url`, `face_limit`, `texture`, `pbr`, `texture_quality`, `geometry_quality`, `orientation`, `auto_size` (real-world metres) | `model_mesh` (GLB or FBX), `rendered_image`, `task_id` | $0.30 untextured, $0.40 standard texture (default), $0.50 detailed, $0.60 extreme; detailed geometry +$0.15 | https://fal.ai/models/tripo3d/h3.5/image-to-3d/llms.txt |
| Image to 3D (cheap) | `fal-ai/hunyuan-3d/v3.1/rapid/image-to-3d` | `input_image_url`, `enable_pbr`, `enable_geometry` | `model_glb` (GLB "if available", else OBJ), `texture` | $0.225; PBR +$0.15 | https://fal.ai/models/fal-ai/hunyuan-3d/v3.1/rapid/image-to-3d/llms.txt |
| Rig (animals and others) | `fal-ai/hyper3d/rigging` | `model_url` (GLB, FBX, OBJ...; +Y up, +Z forward), `bone_template` (`human`, `quadruped`, `bird`...), `animation_presets` (up to 10), `in_place`, `geometry_file_format` `glb` | `model_mesh` with clips, `rigged_character_glb`, `animations` | $0.20 per request | https://fal.ai/models/fal-ai/hyper3d/rigging/llms.txt |
| Rig (humanoids only) | `fal-ai/meshy/rigging` | `model_url` (GLB, humanoid only), `height_meters`, `enable_animation`, `animation_action_id` (0 to 696) | rigged GLB and FBX, basic walk and run | $0.20; +$0.12 with an animation | https://fal.ai/models/fal-ai/meshy/rigging/llms.txt |

## Rough cost of one 60 s video

| Item | Basis | Cost |
|---|---|---|
| Voice | about 900 characters | $0.07 |
| Music | one minute | $0.60 |
| Sound effects | about 10 effects of 3 s | $0.06 |
| **Typical total** | | **about $0.75** |
| Each new AI hero prop | image $0.15 + 3D $0.40 | $0.55 |
| AI animal (optional) | image + 3D + rig | about $0.75 |

The free synthesised score and SFX in the kit bring the base cost down to the voice alone.

## Not confirmed

- **Timestamps format:** both TTS pages type `timestamps` as an untyped list. The eleven-v4 page calls it character-level in one place and per-word in another. The adapter must normalise and validate it (`vo_check`).
- **Forced alignment:** the word fields beyond `text` (start and end names) are not on the page.
- **Whisper:** the word-chunk timestamp field names and the real price are not on the page.
- **Voice IDs:** whether `voice` accepts ElevenLabs voice IDs, or only names, is not stated. The language list for each TTS model is not stated either.
- **Rigging on fal:**
  - No Tripo rig or animate endpoint on fal was found. The Tripo `task_id` output says it "can be passed to rig endpoints", but no fal id was given.
  - Hyper3D quadruped rig quality is untested; it needs the legs check before use.
- **Output URLs:** how long fal output URLs live is not stated, so download them at once.
- **Commercial terms:** the commercial-use terms for fal-hosted ElevenLabs music and voice are not on the model pages; read fal's and ElevenLabs' terms.
- **Other multilingual voices** (not checked in depth, kept as candidates):
  - `fal-ai/minimax/speech-02-hd`: a fal blog says $0.10 per 1,000 chars and 30+ languages.
  - `fal-ai/chatterbox/text-to-speech/multilingual`.
