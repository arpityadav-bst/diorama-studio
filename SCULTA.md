# Sculpted props: sculta syntax and placement

The sculpted look's props are code: `videos/<slug>/sculta/<name>.sculta`, built by
`node engine/looks/sculpted/build.mjs videos/<slug> <name>` into `props/sculpted/<name>.glb` (with its assets.json
row). The full operator list prints with `node engine/node_modules/sculta-3d/bin/sculta.mjs spec`. Worked files:
`examples/fernleaf/sculta/pots.sculta` (pots, a water window, ferns) and `engine/looks/sculpted/sculta/` (house,
truck, windmill, plants).

## Syntax in one screen

- One part per line: `name = expr | op | op`. Continue a part on the next line with a leading `|`.
- Source units are metres and **Z is up**; a part is modelled at its own origin with its base at z = 0.
- Prims: `box(sx, sy, sz)` (centred), `cyl(r, h, segs=32)`, `cone(r0, r1, h)`, `sphere(r)`, `torus(R, r)`,
  `revolve([(r, z), ...], segs=48)` (pots, vases, lamps), `tube([(x, y, z), ...], r=)` (stems, pipes),
  `sheet([[(x, y, z), ...], ...], t=0.002)` (leaves, cloth, paper), `extrude2d`, `loft`, `text3d`.
- Ops: `add(b, at=(x, y, z))`, `cut(b, at=)`, `radial(n, r=)`, `mirror(x)`, `move(x, y, z)`, `rot(rx, ry, rz)`
  (degrees), `scale(sx, sy, sz)`, `bevel(all, w)`, `smooth()`, and `mat("name", color=(r, g, b), roughness=)`.
- `def f(a=1) = expr` makes a helper; `[expr for i in range(n)]` makes lists. sculta counts every `def` call (at
  most 2048 a file): write a curve inline inside a comprehension rather than calling a `def` per point.
- One file can hold several parts (`pots.sculta` holds the pot, its water bar, soil and three ferns). On the brief's
  Builds list, name each part with its file: `greenpot: sculta: pots`.

## Surfaces

The part's name picks the weathered shader: `wood_`, `st_` (galvanised steel), `body_` (worn paint), `stone_`,
`glass_`, `lamp_` (lit); anything else is a rough surface in the colour given to `mat`.

## Placing a part in plan.json (`solids`)

```json
{ "id": "greenpot", "glb": "props/sculpted/pots.glb", "part": "greenpot", "at": [-0.22, 0.85, -1.3], "yaw": 0.3 }
```

| Rule | Detail |
|---|---|
| Axes | sculta's Z-up source becomes the plan's Y-up world: source `+z` is up, source `-y` faces `+z` (the camera side at yaw 0). |
| `at` | metres in the world: where the part's own origin (its base centre) lands. Each part keeps its height; its x and z are reset to `at`. |
| `yaw` | **radians** about the vertical (0.3 is about 17 degrees). `scale` multiplies the part. |
| Heights | a room's floor top is the room's `y` (0.1); a desk top is floor + 0.75; a `bench` top is its `top`; a pot's soil sits on the pot's own height. |
| `id` | makes the part a node: `anim` moves it (`y` up and down; `r` turns it about its own vertical axis; `p` `k` tip it and `s` scales it about its base when it is modelled standing on its base, else about its own centre), cameras frame it, `subjects` judges it. |
| Seating | every part is seated once the models load (world/seat.ts): sunk into what is under it, it rises onto it; floating up to 3 cm, it is lowered; a plant (fern, frond, leaf, flower, vine, grass, cloth, rope) still passing through its pot is bent up over the rim, with the clearance its `p` or `k` keys need. A part resting in another rides it (lower, tip or move the pot and the soil and fern follow). Parts with `x` `y` `z` keys keep their keyed path (a water bar sliding in its window); `"seat": false` leaves a part exactly at `at`. scene_probe fails any two solids that still pass into each other. |
| Children | anim on a child node counts for its parent's checks (static hero, stall, the name beat) when its id starts with `<parent id>_`: `greenpot_water` belongs to `greenpot`. |
| Ground | a file used only as parts needs no ground: each part is placed by its own `at` (asset_check skips it). |

## Plants (natural leaves and stems, never combs)

`engine/looks/sculpted/sculta/plants.sculta` holds two helpers to copy to the top of your file:

- `frond(L, W, a, b, k)`: a fern frond of length `L` m, width `W`, rising at slope `a` and falling by `b`
  (`a` > `b`: arches up and over; `b` > `a`: droops below its base), with `k` lobes notching the edge into leaflets.
- `leaf(L, W, a, b)`: a broad leaf with a raised rib.

Build a plant from 6 to 8 fronds of different lengths, rises and turns (`| rot(0, 0, deg)`), never `radial` copies
of one: identical copies read as a comb. Three ready states show a plant drying: `fern_up`, `fern_tired`,
`fern_limp`. Swap them with `anim` `vis` spans at cuts, or tilt one with `anim` `p` keys inside a shot.

## A part the viewer must read (a gauge, a water window, a dial)

Make it at least a fifth of the object's height and in a colour far from the body (bright blue water in a sage
pot), and give it its own macro shot at the turn (ENGAGEMENT.md 16 and 19): `cam.place` on the part's id with size
0.35 or more. A small part is legible only in close shots.
