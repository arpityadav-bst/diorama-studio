<img src="https://raw.githubusercontent.com/arpityadav-bst/arpityadav-bst/main/art/banner-diorama-studio.webp" width="100%" alt="Diorama Studio: any topic, told in a miniature 3D world" />

**[Watch the Emu War](https://appyships.pages.dev/#videos)** &nbsp; **[More of my work](https://appyships.pages.dev)**

A Claude Code skill that makes short narrated videos in a miniature 3D "diorama" look. You ask Claude for
"a 40 s video about <topic>, diorama look" (always portrait, 9:16); it researches the topic, shows you one brief card to approve, then
writes the script, records the voice, builds and renders the scene, checks every frame, and hands you one file:
`out/final.mp4`, portrait 1080x1920, under 70 MB at any length and never pixelated (light enough for any chat app).
A video too long to stay crisp under 70 MB (over about 2 minutes) is split into parts.

It runs on your own PC: Remotion and three.js for the picture, fal (your own key) for voice, music and sound.
A typical 40 s video costs about 0.10 USD in fal calls (voice and a transcript check) and about 15 to 20 minutes of agent time; the skill stops at 5 USD unless you say otherwise. It also needs about 20 GB of free disk.

## Install

1. Copy this folder to `~/.claude/skills/diorama-studio/` (on Windows, `~` is your user folder).
2. Install the engine once: open a terminal in that folder and run `cd engine` then `npm ci`.
3. Set your fal key: create `~/.diorama-studio/.env` containing the line `FAL_KEY=<your key>`, or set FAL_KEY
   in your environment. Get a key at https://fal.ai/dashboard/keys.
4. Needs Node 20 or newer and ffmpeg on your PATH. The first time you ask for a video, Claude runs `doctor.mjs`,
   which checks all of this and tells you what to fix.

## The dog (optional)

Videos with the Labrador need its model, which is licensed to each user and cannot be shipped with the skill:

1. Sign in at https://www.fab.com and get the free "Labrador" by FeralMotion (Standard licence).
2. Download the GLB pack and copy `Labrador_AllAnimations.glb` to `~/.diorama-studio/assets/labrador.glb`.
3. Run `node doctor.mjs --animals` to confirm it is found.

## Licence note: sculta-3d (GPL-3.0)

The engine installs sculta-3d 0.4.6 (by `npm ci`), the tool that builds the sculpted look's props. sculta-3d is
GPL-3.0-or-later. We only run it as a tool; the models it writes and the videos made with them are ours. Using the
skill with it inside the office, and publishing the videos, is fine. Do not publish or hand the skill outside the
company with sculta-3d bundled in `engine/node_modules` (or listed in `engine/package.json`) without first checking
the GPL terms.

## Example prompts

- "Make a 40 s video about how bees keep their hive warm in winter, diorama look."
- "A 45 s how-to on building a raised garden bed, sculpted look, 9:16."
- "90 s video about why old stone bridges last so long, with the dog, in Hindi."
- "Resume the bee video" (picks up after a crash or a closed session).
- "A 20 s video for Fernleaf, brief at <path to brand-integration brief.json>" (writes the story without the brand,
  hands it to brand-integration, then builds its beats, the logo decal, the product and the end card from the
  brand's own identity and logos).

`examples/` has three complete worked 9:16 videos (Fernleaf, the reference for pace; a street with a guide dog; a branded desk) and
`PLAN-REFERENCE.md` every plan field with its unit.

## What you will be asked

Once at the start: the brief card (topic, angle, script lines, facts with sources, look, length, cost and time).
Once at the end: a quick look at the finished video. Your notes go back in and only the affected steps rerun.
