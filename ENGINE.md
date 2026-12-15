# diorama-studio engine

One Remotion + three.js package (`engine/`, installed once with `npm ci`, the same versions as ghost-army).
A video is data, not code: `videos/<slug>/plan.json` plus `audio/mix.wav` and `words.json`.

## Render

```
node doctor.mjs [--animals]                          # once per PC: writes ~/.diorama-studio/config.json
node engine/render.mjs videos/<slug> preview        # one low-res frame per shot + work/stills/sheet.jpg
node engine/render.mjs videos/<slug> stills 149,569  # chosen stills into videos/<slug>/work/stills
node engine/render.mjs videos/<slug> video           # full render into videos/<slug>/work/raw.mp4
```

- `render.mjs` links the video folder to `engine/public/v` and `~/.diorama-studio/assets` (licensed per-user files such as the Labrador) to `engine/public/user`.
- It bundles once, renders, and deletes the bundle.
- On our PCs, wrap it in the heavy lock.

## plan.json

The full schema is `engine/plan.schema.json`; units, ids and every field with an example are in `PLAN-REFERENCE.md`,
and `examples/` holds three complete 9:16 videos. Frames count from 0. Keys are `[frame, ...values]` rows.

| Field | What it holds |
|---|---|
| `fps`, `width`, `height`, `frames`, `look` | Format, and `diorama` or `sculpted` |
| `audio`, `words`, `captions` | The mix, the word timings `[{w,s,e,g?}]`, and the caption style: `word` (one at a time) or `phrase` (spoken word in yellow) |
| `moods` | Mood name to a preset (`day wind heat rain frost dusk night snow warm`; sculpted adds `wheatbelt`), plus `sunEl`, `sunAz` or any field override |
| `shots` | `{id, a, b, mood, cam}`. `cam.look` = `[f, eye3, target3, fov]` rows eased by `cam.ease` (write this by hand); `cam.frame` = computed framing on actors and world nodes in `on`, followed every frame, with a slow push-in (`drift`, default 0.06; 0 holds still). `on` frames the UNION of what it lists: a passing car in it drags the shot off the hero, so list passers in `subjects` with `pass` instead; `cam.place` = a node at a screen spot `at` and a share `size` of the frame height, seen from `yaw`, `pitch` (brand shot notes, label close-ups); `cam.match: "first"` = the first shot's camera again (the echo); `cam.keys` = `[f, pos3, quat4, fov]`; `tweak`; `fit`. A mood change is entered by a whip, anything else by a glide |
| `set` | `kind: world` (any topic, see World sets below) or `kind: garden` (lawn tints, tree rings: a line of n trees, `treeScale`; far houses, near clutter, placed CC0 models) |
| `anim` | Node id to motion: `keys` rows eased by `ease`, `axes` (`x y z`, `r` yaw, `p` pitch, `k` roll in degrees, `s` scale, `g` glow of screens and decals, `u` along `path`), `face` (turn along the move), `float` (ride the water level: a ship in a lock), `snap` (ride the ground), `follow` + `offset` (a mule beside the ship), `vis` spans. Works on world nodes and on glTF nodes by name |
| `subjects` | `[{id, min, max, shots, words, pass, at, size, hold, label}]`: judged only in its `shots` (or the shots under its `words`, so a line that names a car needs the car); cut by the frame edge, missing, or under `min` / over `max`; `pass` for a passer (seen at least `hold` s); `at`, `size`, `hold` for a brand shot note; `label` for a readable label (at least `min`, default 15% of the height) |
| `props` | One glTF; `mats` re-surfaces it by material name (scan + tint, or plain colour); `tracks` = step rows `[f, 12 matrix floats, visible]`; `hold` (hand targets); `boxes` (part groups for effects); `lamp` |
| `cast` | Bean characters: outfit, visible spans, and either `walk` rows `[f, x, y, z]` (the walking helper makes the landmarks) or keys `[f, pos, fwd, hips, head, hands, feet]`; `hold` a node id (a harness handle) and `hand` left or right |
| `animal` | Rig `kind`, `file`, `scale`, `tint`; `path` `[f, x, y, z, yaw]`; visible spans; `beats` (`loco stop look lieDown getUp lie curl clip`); `curls`; `chin`; `head`. Turns of 90 degrees or more become walked arcs (faster than 180 degrees a second fails); a sit to a stand is blended over 14 frames |
| `attach` | Props riding the animal or a node: `{id, to: "animal" or a node, bone, kind: "harness", color}`; a harness registers `<id>_handle` for a cast `hold` |
| `decals` | An SVG or PNG on any node: `{id, file, on, at, size [w, h or 0], yaw, pitch, glow, crop, cover}`; `cover` boxes hide other companies' names on a real screen |
| `solids` | Sculpted parts `{glb, part, at, yaw, scale, id, pivot}`; with an `id` the part is a node that `anim`, `cam` and `subjects` reach, turning about its own axle |
| `brand` | Written by `engine/brand.mjs identity`: name, primary, accent, text, headline, body, lockup, mark |
| `fx` | `glow ghostBox lift ribbons curve mark rain snow` |
| `text` | `title {small, big}`, `callout {lines, at or keys, off}` (offset from its anchor with a leader line), `chip {text}`, `endcard {name, claims, inworld}`, each with frames `a`, `b`. Sizes and spots scale by the short side and come from `engine/text/layout.json` per aspect |

**Defaults built in (LESSONS):**
- The polish baseline (`core/baseline.json`, applied by `core/polish.ts`, checked by `checks/polish_rules.mjs`): one
  for every look. Contact occlusion scaled to the subject distance, lens blur 12 (10 to 24) focused on the nearest
  subject, engage hero or person in view, the key light behind the cameras' shoulder per mood and place, tilt-shift
  and haze on every set kind, grade and static grain clamped, motion blur only inside whip pans.
- Seating (`world/seat.ts`): every solid and placed model rests on what is under it, rides what it rests in, and a
  plant is draped over its pot's rim; the probe's interpenetration check (`core/overlap.ts`) proves it.
- Held text is on whole pixels and still after its pop-in; caption font subsets load in a fixed order.
- No floor ripple rings.
- Fit: the camera dollies back, on a smoothed curve, whenever 2 or more actors in view would be cut.
- A one-shot clip finishes before the next transition (it moves earlier, or speeds up to at most 1.6x).
- The walk clip is capped at 1.25x, then the trot takes over.
- Marks fade out within 0.3 to 0.8 m of the lens.
- Weather is seeded.
- A frame is drawn only after every model and the textures those models asked for have landed.

## World sets: props and sets for any topic

Build a set in this order of preference. The brief's Builds section names the route per line; brief_check rejects any
other.

1. **World helpers (free, from plan.json, `engine/world/`).** `terrain`: noise, `hills`, `mountains` and `ranges`
   (ridged), `flats` (plateaus and terraces, and a flat under every placed model, product, solid and pavement, so
   bumps never bury them), an optional `heightfield` image; noise defaults to 0.04 m unless hills or mountains are set; textured ground (grass, dry straw, dirt,
   rock on slopes and tops, shore band, snow over `snowline`). `water`: box or polygon bodies with depth colour, edge
   foam, waves and soft edges; `carve` digs the bed with a wobbly shore. `canals`: a path of segments with walls,
   coping, stepped floors, keyed water `levels` per chamber and mitre `gates` keyed `open` 0 to 1. `rivers` (carved,
   with water), `roads` (draped, dashed), `pavements` (cobbled slab, granite kerb stones, nodes `<id>_kerb`),
   `crossings` (zebra). `buildings` and `towns` (storeys 3 m; a flat roof is the wall top). `vehicles`: ship
   (container stacks), boat, tug, loco, car, truck, train, forward +x, real lengths; `drive [{from, to, a, b}]` runs
   one through a shot. `bench` (an object close-up's table, `top` height), `products` (phone, box, tub, bag, bottle,
   can, card in brand colours; a tub's `<id>_lid` and a phone's `<id>_screen` are nodes). Everything is in metres
   (`set.unit`, default 1; a set drawn before 2026-12 at the old miniature scale says `unit: 9.4`). `forests` (broadleaf, conifer, palm; `mask`
   for natural clumps). Far ridges, rocks and near tufts are added on their own.
2. **Free catalogue (`config/catalogue.json`, `node engine/fetch.mjs <videoDir> <name | polyhaven:id |
   kenney:pack/model | quaternius:zipurl/model | url:...>`).** Downloads into `<video>/cache/assets/` and writes the
   assets.json row with the licence (Poly Haven and Kenney CC0; Quaternius under its own licence, fine for videos, raw
   files never shared). Place it in `set.models` with `surface` to re-skin it in diorama materials.
3. **fal hero prop (`node providers/run.mjs <videoDir> hero <name> "<object>" [--cheap]`).** One image then
   image-to-3D, about 0.45 USD (0.27 with `--cheap`), cached and under the cost cap; writes `props/<name>.glb` and
   its row. Use it for one or two props nothing else can make.
4. **Motion (`anim`).** Rise and lower, ships moving, gates opening: keys with easing, never per-frame rows.

**STYLE defaults for a world set (applied without asking, the bar is ghost-army STYLE.md):** at least three depth
layers (far ridges, mid forest, near tufts and stones in the focus area); textured ground, never flat colour; rock tops
on mountains (`rockline`), snow only over `snowline` (set `false` where it never snows); water with depth colour and
edge foam, no floor rings; fog haze to the horizon (`haze [near, far]`); tilt-shift on high wides (from the camera
pitch, `tiltShift` scales it).

## Living beings and any noun (2026-12-15)

**Creatures (`plan.creatures`, `engine/creature/`, `config/species.json`).** Any living being is an archetype built
from parameters: `quadruped`, `bird` (flyers fly and glide), `biped` (a full 3D body; the flat bean cast stays the
default for people), `swimmer` (a travelling-wave spine), `serpent` (each segment on the head's own trail) and
`crawler` (insects, spiders, crabs, sideways walkers). 16 presets (person, farmer, soldier, emu, chicken, duck,
sparrow, dog, cat, horse, cow, sheep, fish, snake, crab, ant) map a name to an archetype plus overrides; aliases and
keywords catch other names, and an unknown name falls back to the nearest archetype (a "gazelle" is a quadruped, a
"heron" a bird). Nothing fits: `node engine/resolve.mjs <video> <noun> --fal` prices a fal image-to-3D prop.
Gaits: walk, trot, run, gallop, hop, fly, glide, swim, slither, chosen from the speed. Acts: idle, graze, peck, eat,
look (at a point or the camera), sit, lie, sleep, playdead, startle, flee, scatter. A `count` over 1 is a group:
boids on a sunflower disc with wander, separation, obstacle steering (every solid and placed thing) and a hard
push-out, so no two members ever pass into each other. Everything is precomputed when the world is built
(`track.ts`, `feet.ts`), so out-of-order render tabs agree. Feet plant and stay planted (`feet.ts`: one lift per cycle
at the gait's phase, landing aimed ahead by the velocity), two-bone IK with a pole per leg (`rig.ts`), mammal legs
stand at 94% of their reach with the upper leg inside the body, chains (necks, tails) are tapered frustums with
ellipsoid joints so a bend never shows a ledge. Drawn with instancing, one mesh per part per species
(`herd.ts`), with a stable per-member tint. Nodes: `<id>` (the group's box, for `cam.frame.on` and subjects) and
`<id>:<k>` (one member). Coats: smooth, fur, shaggy, feather, scale, shell; marks spots, stripes, patch, bands.
The probe checks every creature (`checks/creature_rules.mjs`): planted-foot slide (3 cm on a 0.7 m dog, scaled),
legs stretched past their bones, joints folded flat, head pops between samples, group members passing through each
other, and the size against the species' real range.

**Things (`set.things`, `engine/world/things/`, `config/families.json`).** One resolver from a noun to a code-built
thing: vehicles (truck1930 with `mount: "gun"`, tractor, cart, bike, motorbike, plane, biplane, car, truck, boat,
ship, tug, loco, train), buildings (house, farmhouse, barn, shed, silo, hut, tent, water tank, windmill, fence along a
`path`, shop with an awning and a sign board), plants (tree, oak, conifer, palm, gum, deadtree, bush, cactus, flower,
pottedplant, haybale, stump, sheaf), furniture, food (apple to pizza and plate), tools, electronics (radio, tv,
camera, speaker, phone, laptop) and misc (rock, sign, flag, mailbox, well, lamppost, sandbags, campfire). Aliases
("army truck", "cafe", "smartphone") are in families.json. Every thing is registered by id, seated, overlap-checked
and given a flat pad; `drive` legs move it with rolling wheels and `bounce` for a rough ride. `set.crops` (wheat,
corn, grass, reeds) fill an area with cards that part along `trails` or along the creature paths
(`trailsFrom: "creatures"`). FX kinds `dust` (following a moving node), `smoke`, `fire`, `splash` (`core/fx2.ts`).
`node engine/resolve.mjs <video> [noun ...]` walks the order for any noun: a species, a procedural thing, the free
catalogue (Poly Haven CC0, Quaternius), then fal (priced, under the cost cap), and writes the licence row every time
(a procedural row is `own work`). A person riding a vehicle is a cast `walk` that follows the vehicle faster than
3 m/s: the feet stay still. Water bodies take `clear` 0 to 1 so fish show under the surface.

## Module map

| Folder | Files |
|---|---|
| `core/` | `polish` + `baseline.json` (the polish baseline), `overlap` (point-in-mesh, interpenetration), `plan` (types, loader, keys, easing), `timeline` (shots, transitions), `actors` (positions from the plan), `camera` (keyed or computed framing, fit, glide and whip), `world` (lights per mood, sky, fog, wiring), `props`, `fx`, `marks`, `Video.tsx` (post chain, overlay, captions, audio), `assets` and `load` (CC0 kit and plan glTF with render holds), `sky`, `post2`, `lensblur`, `paint`, `layers`, `Probe.tsx` (doctor) |
| `world/` | `keys` (types, easing, noise, SCALE), `registry` (nodes, child and moving nodes, ground and water lookups, anim poses), `height` (terrain heights), `terrain` (ground mesh and shader), `water`, `mats` (diorama surfaces), `canal`, `paths` (roads, rivers), `street` (pavements, kerbs, crossings), `product` (bench, products, decals), `town`, `vehicles` (and drive), `scatter` (forests, ridges, rocks, tufts), `build` (the set builder), `seat` (seating, carrying, draping placed parts) |
| `audio/` | `score.mjs` (free synthesised score and sfx) |
| tools | `fetch.mjs` (free assets), `mix.mjs` (the audio mix), `retime.mjs` (maps a plan to a new voice take, cuts snapped to the beat), `render.mjs`, `encode.mjs`, `clean.mjs` (after stop 2), `brand.mjs` (story, identity, take) |
| `text/` | `layout.json` (spots and sizes per aspect), `style` (layout, brand colours), `groups.mjs` (sense groups, show forms), `Overlay` (titles, callouts, chips), `EndCard`, `Captions` (word or phrase), `fonts` (brand fonts) |
| `cast/` | `walk` (the walking helper), Bean drawing kit (`pen`, `face`, `fxcards`, `pose`; barrel `toon`), cards and pool (`cards`, `cardshade`, `shade`, `cardlights`), `people` (placement from the plan), `inkhull` |
| `creature/` | `spec` (species to metres), `gait`, `track` (boids, acts, precomputed), `feet` (planted steps), `rig` + `rig2` (IK, neck and head, tail, wings, arms, spines), `coat`, `head`, `parts` (geometry), `herd` (instanced drawing, nodes, scan) |
| `world/things/` | `kit` (parts), `vehicles2`, `buildings2`, `plants`, `small`, `index` (the resolver), plus `world/crops` and `core/fx2` |
| `animal/` | `profiles` (rig facts per animal), `planner` (path, arcs, stops, gait, beats), `rig` (clip blending, additive layers, look and turn, centring), `attach` (harness and props on bones or nodes) |
| `looks/diorama/` | `moods` (base light moods), `presets` (the mood presets and `moodLook`), `pmats` (scan and plain materials), `mats2`, `garden` (the set builder) |
| `looks/sculpted/` | `presets` (wheatbelt), `wear` (weathering shader), `sculta/*.sculta` (prop sources) |

## Adding a look

1. Make `looks/<name>/` with a `presets.ts` that exports `Record<string, Look>` (the `Look` type is in `looks/diorama/presets.ts`).
2. Add the name to `Plan.look` (`core/plan.ts`) and the schema.
3. Merge its table in `moodLook` (`looks/diorama/presets.ts`), as `sculpted` does.
4. Put its materials and set builders in the folder.
5. Wire any new `set.kind` in `core/world.ts`.
6. Shared modules read the look's data; they never hard-code it.
