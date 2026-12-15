# Install diorama-studio

A Claude Code skill that turns a topic into a 9:16 narrated video in a miniature 3D look (about 40 s, about
15 to 20 minutes of agent time, about 0.10 USD of fal calls). Everything runs on your own PC.

## 1. What you need first

- **Claude Code**, signed in with your own account.
- **Node 20 or newer** and **ffmpeg** on your PATH (`node -v`, `ffmpeg -version`).
- About 20 GB of free disk and a GPU that runs WebGL in Chrome.

## 2. Copy the skill

Clone it into your Claude Code skills folder (on Windows, `~` is your user folder):

```
git clone https://github.com/arpityadav-bst/diorama-studio ~/.claude/skills/diorama-studio
```

For brand videos, clone its sibling skill too:

```
git clone https://github.com/arpityadav-bst/brand-integration ~/.claude/skills/brand-integration
```

## 3. Install the engine

Open a terminal in that folder, then:

```
cd engine
npm ci
```

This installs Remotion and three.js from the lock file (a few minutes, once).

**Remotion licence:** Remotion is free for individuals and small teams, but a company needs a company licence.
We use it under the company licence; check with your lead that you are covered before you render for work.

## 4. Your own fal key

Voice and the transcript check run on fal.ai, billed to the key you set. Use your own key, never someone else's.

- Get one at https://fal.ai/dashboard/keys.
- Set it as an environment variable named `FAL_KEY`, or put the line `FAL_KEY=<your key>` in
  `~/.diorama-studio/.env`. Never put the key inside the skill folder or in a chat.
- The skill stops at 5 USD per video unless you say otherwise.

## 5. Check the PC

```
node doctor.mjs
```

It checks Node, ffmpeg, the engine and the key, picks the WebGL backend and measures render speed, then writes
`~/.diorama-studio/config.json`. Fix anything it prints as FAIL and run it again.

## 6. The dog (optional)

Videos with the Labrador need its model, which is licensed to each user and is not in this package. Sign in at
https://www.fab.com with your own Fab account, get the free "Labrador" by FeralMotion (Standard licence), copy
`Labrador_AllAnimations.glb` to `~/.diorama-studio/assets/labrador.glb`, then run `node doctor.mjs --animals`.

## 7. Brand videos (optional)

For a video that carries a brand, also install the sibling skill **brand-integration** from
https://github.com/arpityadav-bst/brand-integration so it sits at `~/.claude/skills/brand-integration/`.
diorama-studio calls it for the brand brief and the two blind reviews.

## 8. Make a video

In Claude Code, ask: "Make a 40 s video about <topic>, diorama look." Claude shows you a brief card to approve,
then a preview sheet, then renders. Read `SKILL.md` for the steps and `examples/fernleaf/` for a finished plan.
