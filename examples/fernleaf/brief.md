# Brief: Two ferns, two weeks

The one card the user approves (stop 1). Fill every field; `brief_check` reads this file. Videos are 9:16.

| field | value |
|---|---|
| topic | two neighbours leave their ferns alone for a two-week holiday; one comes through, one does not |
| kind | story |
| angle | the green pot carries its own water, so its fern is still standing when you get home and the clay pot next door is not |
| hook | Two weeks away, two ferns, and nobody home to water either one. |
| audience | people with houseplants who travel, on Shorts, Reels and LinkedIn |
| want | you want to come home to a living fern after two weeks away |
| stakes | nobody can water it while you are gone; a fern left dry for two weeks wilts and dies |
| turn | on day nine the water window on the green pot drains a notch while its fronds stand up, and the clay pot's fern next door hangs limp |
| look | sculpted |
| animal | none |
| language | en |
| length | 40 |
| voice | Chris |
| cost | 0.05 |
| render time | about 2 min |
| total time | about 14 min |

## Script

| # | say | show | picture | facts |
|---|---|---|---|---|
| 1 | Two weeks away, two ferns, and nobody home to water either one. | | set: room; props: greenpot, fern_up, bag; cast: owner; action: close on the fern, then the owner drops a bag by the desk | F1 |
| 2 | You fill the green pot's hidden tank, grab your bag, and the taxi pulls away. | | set: street; props: greenpot, bag, taxi; cast: owner; action: the owner leans over the pot, then the taxi drives off down the street | F2 |
| 3 | Next door, your neighbour leaves the same day, with a clay pot on the desk. | | set: nextdoor; props: claypot, fern_up; cast: neighbour; action: the neighbour walks out past the clay pot | |
| 4 | Day four. The sun bakes both windows, and the flats go quiet. | Day 4. The sun bakes both windows, and the flats go quiet. | set: room; props: greenpot, claypot; action: high angle over both cutaway flats in hot light, then the clay fern tilting | |
| 5 | Day nine. The clay pot's fern is sagging over the rim. | Day 9. The clay pot's fern is sagging over the rim. | set: nextdoor; props: claypot, fern_tired; action: low close on the clay pot, fronds hanging | |
| 6 | Ours stands tall, while the little water window drains a notch. | | set: room; props: greenpot, fern_up; action: push into a macro of the water window, the blue line drops a notch | F2 |
| 7 | Day fourteen. You're home. The tank is nearly empty, and the fern is as green as the day you left. | Day 14. You're home. The tank is nearly empty, and the fern is as green as the day you left. | set: street; props: taxi, greenpot; cast: owner; action: dusk, the taxi pulls up, the owner walks in and leans over the green fern | F1 |
| 8 | Next door, a brown fern. Here, a green one, waiting for you. | | set: room; props: greenpot, claypot, fern_limp; cast: owner; action: the limp fern next door, then the green fern with the owner smiling | |

## Facts

| id | claim | sources | read | quote | note |
|---|---|---|---|---|---|
| F1 | The self-watering pot waters a plant for up to 2 weeks (the brand's provable claim) | bi/brief.json | 2026-12-15 | | single: the brand's own provable claim |
| F2 | The pot has a hidden water reservoir and a small water-level window on the front | bi/brief.json | 2026-12-15 | | single: the brand's product description |

## Builds

- room: world: rooms, our flat, a sunny cutaway room with a desk under a window
- nextdoor: world: rooms, the neighbour's flat beside it, cooler walls, a desk under a window
- street: world: road, a street with pavements, house fronts and a taxi at the kerb
- taxi: world: car
- bag: world: product, a travel bag
- greenpot: sculta: pots
- claypot: sculta: pots
- fern_up: sculta: pots
- fern_tired: sculta: pots
- fern_limp: sculta: pots

## Sound

- music: score, warm
- sfx day: synth:chime; 1 s; at: Day; gain: -14
- sfx taxi: synth:whoosh; 1 s; at: taxi; gain: -14
- sfx notch: synth:tick; 1 s; at: notch; gain: -12

## Titles

- Two ferns, two weeks
