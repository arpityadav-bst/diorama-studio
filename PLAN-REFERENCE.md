# plan.json reference: units, ids and every field

The schema is `engine/plan.schema.json`; ENGINE.md says what each part does. This page is what a plan writer needs
to get numbers right the first time. Complete plans, all 9:16: `examples/fernleaf/` (the reference for pace:
sculpted, branded, three places, pushes, whips and match cuts, a hero macro at the turn), `examples/guide-dog-curb/`
(a world street with a dog, people, cars and a harness) and `examples/fernleaf/` (a branded product in several places).

## Units and conventions

| Thing | Unit or rule |
|---|---|
| Distances | metres in world units (`set.unit`, default 1). A person is about 1.75 m, a car 4.4 m, a storey 3 m. |
| Frames | 0-based, at `fps` (30). `a` is the first frame of a span, `b` the frame after it. |
| `cam.*.yaw`, `cam.*.pitch` | radians. `yaw` 0 puts the camera on the +z side looking toward -z; pitch up from level. |
| `anim` angles (`r`, `p`, `k`) | degrees. `r` turns about the vertical axis; `p`, `k` about the node's own x and z. |
| `products[].yaw`, `pitch`, `decals[].yaw`, `pitch` | degrees. |
| Animal path yaw | radians; the dog faces (sin yaw, cos yaw): yaw 0 faces +z, pi faces -z. |
| Animal size | scale 1 is about 1.27 m to the head top; a Labrador is `scale` 0.6 to 0.7. |
| Cast keys | absolute landmarks in metres (hips about 0.98 m and head 1.62 m above the feet); prefer `walk` rows. |
| Ground height | the `y` in a path or walk row is the floor under the feet: a pavement top is its `height` (0.15). |
| Screen spots | shares of the frame, x from the left, y from the top (`at: [0.5, 0.45]`). |
| Sizes on screen | shares of the frame height (`subjects.min`, `max`, `size`, `cam.place.size`). |

## Ids every check and camera understands

`animal` (the dog), each `cast[].id`, every world node by its `id` (vehicles, buildings with an id, pavements and
`<id>_kerb`, `<id>_kerb2`, products and `<id>_screen`, `<id>_lid`, `bench`, `crossing0`), sculpted `solids` with
an `id` (a child named `<id>_<part>`, such as `greenpot_water`, counts as its parent's for the static, stall and
name-beat checks), glTF node names of `props.file` when they are in `anim`, decals by their `id`, and attachments
(`<id>`, and `<id>_handle` for a harness). Ids in `accepted.json` carry the shot, never a frame:
`frame.subject.escape.s5`, `hold.s3`, `label.card`.

## Top level

| Field | Example | Notes |
|---|---|---|
| `fps`, `width`, `height`, `frames` | `30, 1080, 1920, 1200` | always 1080x1920 (9:16). |
| `engage` | `{ "hero": "greenpot", "size": 0.2, "turn": 690 }` | the hero node, its height in m, the turn's frame (engage_check). |
| `look` | `"diorama"` or `"sculpted"` | |
| `audio`, `words` | `"audio/mix.wav"`, `"words.json"` | written by mix.mjs; words carry `show` forms. |
| `captions` | `{ "style": "phrase" }` | `top` (share of height, or legacy px), `size` only to override layout.json. |
| `moods` | `{ "night": { "preset": "night" } }` | presets day, golden, night and the look's own. |

## shots[].cam (one of)

| Form | Example |
|---|---|
| `look` | `[[413, -3.05, 1.6, -2.0, -5.75, 0.55, 0.6, 40], ...]` = `[f, eye x y z, target x y z, fov]`, `ease` |
| `frame` | `{ "on": ["animal", "handler"], "yaw": 2.07, "pitch": 0.28, "fill": 0.5, "drift": 0.06 }` |
| `place` | `{ "on": "card", "at": [0.5, 0.45], "size": 0.36, "yaw": 0, "pitch": 1.0, "fov": 30 }` |
| `match` | `"first"`: the first shot's camera, frame for frame (the brand echo) |

`shots[].trans` (how the shot is entered): `cut` (default between places), `push` (a fast lens push on the shot
before, into the cut), `whip` (a fast pan, default on a mood change), `match` (a cut between framings that line up),
`glide` (default inside one place). `place` names where the shot is; `h` sets a transition's half length in frames.

## set (kind world)

| Field | Example |
|---|---|
| `unit` | `1` (metres; `9.4` for a set drawn at the old miniature scale) |
| `terrain` | `{ "size": [140, 140], "base": -0.02, "noise": 0.02, "snowline": false }` |
| `roads` | `[{ "path": [[-70, -3.5], [70, -3.5]], "width": 7 }]` |
| `pavements` | `[{ "id": "pavement", "path": [[-70, 3], [70, 3]], "width": 6, "height": 0.15 }]` |
| `crossings` | `[{ "at": [0.3, -3.5], "yaw": 0, "width": 4, "length": 7 }]` (width along the road) |
| `vehicles` | `[{ "id": "car2", "kind": "car", "at": [50, 0, -1.8], "drive": [{ "from": [50, -1.8], "to": [-30, -1.8], "a": 860, "b": 1060 }] }]` |
| `bench` | `{ "size": [0.7, 0.5], "top": 0.6, "color": "#5a3d2b" }` (object close-ups) |
| `products` | `[{ "id": "phone", "kind": "phone", "at": [0, 0.6, 0.12], "colors": { "body": "#F3EBDD" } }]` |
| `things` | `[{ "id": "gunTruck", "kind": "army truck", "at": [-80, 0, 18], "yaw": 0, "mount": "gun", "bounce": 0.8, "drive": [{ "from": [-80, 18], "to": [-24, 18], "a": 400, "b": 586 }] }]`; any kind or alias in config/families.json; fences take `path`; `colors`, `scale`, `size`, `seat: false` |
| `crops` | `[{ "kind": "wheat", "area": [-78, 68, -82, 11], "trailsFrom": "creatures", "trails": [[[-24, 13], [-20, 2]]], "clear": [[x, z, r]] }]` |
| `water[].clear` | 0 to 1: how see-through deep water is (fish under the surface) |
| `buildings`, `towns`, `forests`, `models`, `water`, `canals`, `rivers` | see ENGINE.md World sets |

## Moving and dressing things

| Field | Example |
|---|---|
| `anim` | `{ "phone": { "axes": "yk", "keys": [[234, 0.609, 180], [246, 0.6, 0]] }, "card": { "axes": "g", "keys": [[244, 0], [256, 0.3]], "vis": [[244, 615]] } }` |
| `decals` | `[{ "id": "mark", "file": "brand/fernleaf-mark.png", "on": "phone", "at": [0, -0.0006, -0.03], "size": [0.04, 0], "pitch": 90 }]` (size `[w, 0]` keeps the image aspect; `crop` and `cover` are shares of the image) |
| `attach` | `[{ "id": "harness", "to": "animal", "kind": "harness", "color": "#2a2a2a" }]` |
| `solids` | `[{ "id": "escape", "glb": "props/sculpted/watch.glb", "part": "escape", "at": [1.25, 0, -0.55] }]`; seated, carried and draped by default (SCULTA.md "Seating"), `"seat": false` to opt out |
| `polish` | optional tuning of the polish baseline (`engine/core/baseline.json`), clamped to its ranges: `{ "maxCoC": 14, "nearScale": 0.9, "bloom": 0.45, "ao": 1.2, "tilt": 1.2, "keyBehind": false }` (`keyBehind: false` keeps each preset's sun azimuth) |

## Actors

| Field | Example |
|---|---|
| `cast[].hold` | a node id the near hand holds when it is within 1.1 m of the chest (about 1.3 m above the feet when standing): stand a person 0.5 m or closer from a desk prop to touch it. Without `hold`, hands reach the nearest holdable prop. |
| `cast[]` | `{ "id": "handler", "outfit": { "jacket": "#3b6ea5" }, "vis": [[0, 146]], "walk": [[0, 0.85, 0.15, 3.8], [112, 0.85, 0.15, 0.7]], "hold": "harness_handle" }` |
| `sheet` | `true` for a reference sheet of stills (one tile per shot, no story): the cutaway rule is off; seating, overlap and creature rules still run |
| `creatures[]` | `{ "id": "emus", "species": "emu", "count": 40, "seed": 11, "at": [-12, -22], "spread": 8, "vis": [[0, 972]], "acts": [{ "a": 0, "act": "graze" }, { "a": 36, "act": "look", "at": "camera" }, { "a": 666, "act": "scatter", "from": [-20, 6], "speed": 12 }] }` |
| `creatures[].path` | `[[f, x, z], ...]` the creature's (or the group's) anchor; the speed follows the rows; also wheat trails |
| `creatures[].acts` | idle, graze, peck, eat, walk, trot, run, gallop, hop, look (`at` [x, y, z] or "camera"), sit, lie, sleep, playdead, startle, flee and scatter (`from` [x, z]), fly and glide (`alt` [[f, m]]), swim (`alt` above the bed), slither |
| `creatures[]` other | `scale` (size times), `colors` { base, belly, tip, mark, markColor }, `avoid` [[x0, x1, z0, z1]], `yaw`; nodes `<id>` and `<id>:<k>` |
| `fx` | `{ "kind": "dust", "follow": "gunTruck", "a": 400, "b": 967 }`; also smoke, fire, splash (`at` or `follow`, `rate`, `size`) |
| `animal.path` | `[[0, 0.3, 0.15, 3.8, 3.14159], [110, 0.3, 0.15, 0.6, 3.14159]]` = `[f, x, y, z, yaw]` |
| `animal.beats` | `{ "at": 110, "act": "stop" }`, `{ "at": 735, "act": "look", "clip": "Look" }`, `{ "at": 442, "act": "clip", "clip": "Sit" }`, `{ "at": 476, "act": "clip", "clip": "Sit_Idle", "loop": true }` |
| clips | the 10 in `config/animals.json` (`clips`, with the pose each starts and ends in) |

## subjects and text

| Field | Example |
|---|---|
| `subjects` | `{ "id": "car2", "words": ["car"], "pass": true, "hold": 1 }`, `{ "id": "card", "label": true, "min": 0.3, "at": [0.5, 0.45], "size": 0.36, "hold": 2, "shots": ["s3"] }` |
| `text` | `{ "kind": "callout", "a": 875, "b": 1130, "lines": ["Escapement"], "at": [1.25, 1.0, -0.55] }`, `{ "kind": "endcard", "a": 558, "b": 615, "name": "Fernleaf", "claims": ["..."], "inworld": true }` |
