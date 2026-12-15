# Brief: <working title>

The one card the user approves (stop 1). Fill every field; `brief_check` reads this file. Videos are 9:16.

| field | value |
|---|---|
| topic | <what the video is about, one line> |
| kind | fact / how-to / story |
| angle | <the one idea the video argues or shows> |
| hook | <the opening line or fact> |
| audience | <who it is for> |
| want | brand videos only: <what the character wants> |
| stakes | brand videos only: <what is lost if it goes wrong> |
| turn | brand videos only: <what the product visibly does that turns the story> |
| look | diorama / sculpted |
| animal | none / labrador |
| language | en |
| length | 60 |
| voice | <stock voice: Chris (default, US male, warm), Brian (US male, deep), George (UK male), Daniel (UK male, news), Sarah (US female), Laura (US female, bright), Charlotte (UK female), Alice (UK female); any ElevenLabs stock name works> |
| cost | <USD: brief_check computes it and fails a wrong number> |
| render time | <brief_check prints the estimate> |
| total time | <brief_check prints it: plan, preview and checks, plus one render> |

## Script

One row per beat. `say` is what the voice reads (spoken forms: "thirty tonnes"); `show` is the caption form when it
differs ("30 t"), else leave it blank. `picture` names what is on screen as `key: value` pairs separated by `;`:
`set` (a kit set or a build), `props`, `cast`, `animal`, `action` (always). `facts` lists the fact ids the line rests on.

| # | say | show | picture | facts |
|---|---|---|---|---|
| 1 | <spoken line> | | set: garden; props: wooden_bucket_01; cast: owner; action: <what happens> | F1 |

## Facts

Every number, name or date in the script cites a row here. `sources` holds one or more URLs separated by spaces;
a number with only one source is marked `single` in `note`. `quote` holds text copied word for word from the source,
and only text in this column may appear in quote marks in the script.

| id | claim | sources | read | quote | note |
|---|---|---|---|---|---|
| F1 | <claim> | <https://...> | <YYYY-MM-DD> | | |

## Builds

Every set and prop the kit does not have, one per line, as `- name: route: what`. The routes, in order of preference
(ENGINE.md "World sets" has the full list):

- `world: <helper>`: drawn by the engine from plan.json, free. Helpers: terrain, water, canal, river, road, building,
  town, forest, ship, boat, tug, loco, car, truck, train, anim (moving, rising, opening).
- `fetch: <catalogue name | polyhaven:id | kenney:pack/model | quaternius:url/model>`: a free model downloaded into
  the video's cache by `node engine/fetch.mjs`, licence row written (config/catalogue.json lists named ones).
- `kit: <model>`: one of the 14 CC0 kit props.
- `world: pavement`, `crossing`, `bench` (object close-ups), `product` (phone, box, tub, bag, bottle, can, card),
  `decal`, `harness`: street and product helpers (PLAN-REFERENCE.md).
- `fal3d: <one object, described>`: a paid hero prop (about 0.45 USD), re-skinned in diorama materials.
- `sculta: <file>`: sculpted look only; the source is the video's own `videos/<slug>/sculta/<file>.sculta`. When
  one file holds several parts, list each part with its file: `greenpot: sculta: pots` (SCULTA.md).

- <name>: world: <helper, what it shows>

## Sound

The music and the sound effects. `music: score` is the free synthesised score (moods curious, warm, tense);
`music: fal: <prompt>` is paid (0.60 USD a minute). Each sfx is `- sfx <name>: <prompt or synth:<kind>>; <seconds> s;
at: <words or seconds, comma separated>; gain: <dB>`. Free synth kinds: water, gate, whoosh, chime, thud, wind, tick (a watch or clock, 5 a second).

- music: score, curious
- sfx <name>: synth:whoosh; 1 s; at: <word>; gain: -10

## Titles

On-screen titles and labels, one per line (checked for banned phrases, dashes and glyphs).

- <title text>
