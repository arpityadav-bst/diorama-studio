---
name: diorama-studio
description: Makes a narrated vertical 9:16 short video (30 to 90 s) in a miniature 3D diorama or sculpted look, from a topic to a finished MP4, with Remotion and three.js on this PC plus fal for the voice. Use when the user asks for a short or reel about a topic in the diorama or sculpted look, or asks to resume, fix or re-render a diorama-studio video.
---

# diorama-studio

The user asks for "a 40 s video about <topic>", approves **one brief card** (stop 1) and gets a finished, checked
9:16 video (stop 2). Everything between is yours. Target: a 40 s video in 10 to 15 minutes of your time. Read only
what a step points to, when you reach it.

Paths are relative to this skill's folder; a video lives in `videos/<slug>/`, and every tool takes it as its first
argument. Heavy jobs (any render, the preview, the probe, the mix, encode and QA) run one at a time on the machine:
on a shared PC wrap them in its heavy lock.

## Quick start (the whole flow)

0. **Doctor**, only when `~/.diorama-studio/config.json` is missing or older than `doctor.mjs`: `node doctor.mjs`.
1. **Brief card.** Copy `templates/brief.md` to `videos/<slug>/brief.md` and fill it (facts with sources, the
   script, builds, sound). `node checks/all.mjs videos/<slug> --light` until PASS; copy the cost and times it prints.
2. **Stop 1.** Show the card (fields, script lines, cost, time). Nothing paid runs before the user's yes.
3. **Voice.** `node providers/run.mjs videos/<slug> audio`, then `node engine/mix.mjs videos/<slug>`. The pace is fixed by `config/pace.json` (about 3 words a second, pauses cut to 0.28 s, 120 bpm score). After a re-voice of an already timed plan, `node engine/retime.mjs videos/<slug> <old words.json>`.
4. **Builds.** Only what the Builds list names (below).
5. **Plan.** Write `plan.json` from `examples/fernleaf/plan.json` and `PLAN-REFERENCE.md`. Then the **engagement
   pass**: answer the 40 questions in `ENGAGEMENT.md` against the plan in one pass and edit it. Then
   `node checks/all.mjs videos/<slug> --light` (brief, voice, engagement, assets) until PASS.
6. **Preview.** `node engine/render.mjs videos/<slug> preview` writes `work/stills/sheet.jpg` (one small still per
   shot). Look at it once: subject clear, hero readable, text inside the frame. Fix the plan here, never after the
   render.
7. **Checks.** `node checks/all.mjs videos/<slug>` (adds the scene probe) until PASS.
8. **One render.** `node engine/render.mjs videos/<slug> video`, `node engine/encode.mjs videos/<slug>`,
   then `node checks/all.mjs videos/<slug>` (adds render QA).
9. **Stop 2.** Give the user `out/final.mp4` (the one output), `cost.csv`'s total and anything in
   `accepted.json`, in a few lines. With a brand, add the review notes (Brand, step 4). Apply their notes from the
   step they touch. When they are happy, `node engine/clean.mjs videos/<slug>` frees the work files.

`all.mjs` stops at the first failing check and prints only the FAIL lines and their fixes; a check that passed after
its inputs last changed is kept. A flag that is a deliberate choice goes into `videos/<slug>/accepted.json` as
`{ "check": "<checker>", "id": "<the FAIL id, word for word>", "reason": "<why a reviewer would accept it>" }`.

## Hard rules

- **9:16 only** (1080x1920): every plan, still, sheet and output is vertical; nothing above 1080p.
- **One output, light but crisp:** `out/final.mp4`, under 70 MB at any length and never pixelated (no phone or share
  copies). encode.mjs caps the bitrate from the length and refuses below about 4 Mbps (split or shorten instead);
  render_qa fails a file of 70 MB or more, any size but 1080x1920, or SSIM under 0.97 against the render master.
- **No em dashes** (the long dash) anywhere: script, titles, captions, files.
- **Every fact cited.** Every number, name and date said or shown has a Facts row with URLs and the date read; a
  brand's own claim may cite `bi/brief.json`. Quotes are word for word.
- **Free assets only:** CC0, CC-BY 4.0 (credited), OFL, MIT, our own, or generated on the user's own fal account. A
  per-user licence (the Fab Labrador) stays in `~/.diorama-studio/assets/` and is never copied anywhere.
- **Cost cap:** the card states the estimate; the provider stops at 5 USD per video unless the user says more.
- **People and animals:** no children, no real people's faces. Cast figures are the engine's stylised cards.
- **Logos:** only those the colleague supplies for their own brand; another company's name on a screen is covered.

## Details, on demand

**Brief (step 1).** Length: brief_check prints the word budget from the voice's measured words per second (run
`node providers/run.mjs videos/<slug> rate` once per voice, about 0.01 USD). Scene budget: about 4 places and 6
builds a minute. Every build names its route: `world:`, `fetch:`, `kit:`, `fal3d:` or `sculta:`. A short read is
padded by the mix with a held end and music, never re-voiced.

**Voice (step 3).** `audio` voices the script, makes the free score and synth sfx (or fal ones the Sound section
names) and transcribes the voice (fal whisper, about 0.01 USD) for vo_check. The mix puts the voice on top, music
18 dB under and ducked, sfx on their words, loudness -14 LUFS. A brand name the transcriber hears as a homophone is
accepted with that reason; a name the voice says wrong is respelled in `say` (`I'm pause`) and kept in `show`.

**Builds (step 4).** In this order: (1) world helpers drawn from the plan (rooms with furniture, streets with
pavements, kerbs and crossings, cars that `drive`, buildings, towns, terrain, water, canals, forests, products in
brand colours); (2) a free model: `node engine/fetch.mjs videos/<slug> <name>`; (3) a fal hero prop (about 0.45
USD): `node providers/run.mjs videos/<slug> hero <name> "<object>"`; (4) sculpted props:
`videos/<slug>/sculta/<name>.sculta`, built by `node engine/looks/sculpted/build.mjs videos/<slug> <name>`. The
sculta syntax, placement on a desk, and the plant helper are in `SCULTA.md`.

**Plan (step 5).** One shot per framing, 1.5 to 3 s each, anchored on the voice timings in `words.json`. Give every
shot a `place`; at 30 s and over use at least 3 places (rooms, a street, a bench close set). Pick a transition per
beat (`trans`: cut, push, whip, match, glide; ENGAGEMENT.md 21 to 26). Moving subjects go in `subjects` and are
framed with `cam.frame.on`; fixed views use `cam.look`; a named prop at a set spot and size uses `cam.place`. Set
`engage` (hero id, its height, the turn frame). Everything else (units, ids, every field) is in `PLAN-REFERENCE.md`;
`ENGINE.md` says what each engine part does.

**Checks (steps 5 to 8).** brief_check (card, length, facts, claims, glyphs), vo_check (what is heard against the
script; number words equal digits), engage_check (pace and camera, `ENGAGEMENT.md`), asset_check (licences, scale,
budget), scene_probe (floating, overlaps, blocked or cut subjects, the lens, text safe areas, holds, stalls, the end
card, any two solid objects passing into each other, the post chain and light rig against the polish baseline),
render_qa (specs, loudness, black, frozen and unplanned cuts, held text that moves). Each FAIL line carries its fix.
After a change to the engine or the checks, all.mjs reruns the two heavy checks.

**Looks.** `diorama` (default): a garden-scale miniature world with low sun moods. `sculpted`: code-built solid
props with weathered surfaces. Both inherit one polish baseline (`engine/core/baseline.json`, the tank video's light,
contact occlusion, depth of field, bloom, grade, grain, haze, tilt-shift; blur only on whips): `plan.polish` tunes it
inside its ranges, never below. Every placed prop is seated on what is under it and rides what it rests in. Moods: day, heat, dusk, night and the look's own. Captions: phrase style, the spoken
word highlighted, the Script's `show` form on screen. The Labrador (optional, the user's own Fab download, steps in
`config/animals.json`): acts `loco`, `stop`, `look`, `lieDown`, `getUp`, `lie`, `curl`, `clip`, `calm`.

## Brand (with the brand-integration skill)

When the user names a brand, brand-integration's work folder is `videos/<slug>/bi/`.
1. **Brand brief.** brand-integration step 1 writes `bi/brief.json` (brand, provable claims, identity). With it
   present, brief_check checks the claims and the naming.
2. **Story first.** The card's `want`, `stakes` and `turn` rows: the story stands before the brand enters, and the
   product **visibly causes the turn** (the water window drains while the fern stands). Naming the brand follows
   one shared rule, kept in one place so the copies cannot drift: brand-integration's `knowledge/PRINCIPLES.md`,
   section "The narrator and the name". brief_check applies it. With a brand the turn lands at 35 to 55% of the
   length (gated at 60%, ENGAGEMENT.md q36).
3. **After the plan:** `node engine/brand.mjs videos/<slug> identity bi/brief.json` (colours, fonts, supplied
   logos; no logo file means the name in type) and `node engine/brand.mjs videos/<slug> take` (the in-world end
   card: the name and at most 2 provable claims, after the last caption, held 2.5 s).
4. **Review notes, once, at the end.** `node engine/brand.mjs videos/<slug> review` writes a neutral pack (no brand
   in any path). Give it to one fresh agent as seat C (the blind viewer) and the video, brief and plan to another as
   seat D (marketing), per brand-integration's `reviews/REVIEWS.md`; `brand.mjs videos/<slug> verdict` prints their
   gate answers. They run once, with one fix round on their notes, and then the result is reported to the user, at
   stop 2. No second round.

A colleague who wants brand-integration's full integration plan can still run `brand.mjs story` (writes
`bi/story-in.md`), its steps 2 and 3, `brand.mjs retime <plan>` after the voice and `brand.mjs take <plan>`.

## Resume after a crash

`videos/<slug>/run.json` records each finished stage. Rerun the first missing one; paid results are cached by their
inputs, render chunks are kept when they match the current plan and engine (`--fresh` starts over), and `all.mjs`
keeps every check that already passed.

## Providers

fal is the default (`providers/fal.mjs`, models and prices in `FAL.md`); it needs `FAL_KEY` in the environment or
in `~/.diorama-studio/.env`. Every call is logged to the video's `cost.csv`.

## Before shipping a change to the skill itself

`node checks/release_check.mjs` must print PASS: allowlisted files only, no absolute paths, keys, per-user files or
em dashes, every code file under 300 lines.
