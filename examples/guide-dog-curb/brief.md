# Brief: How a guide dog learns to stop at a curb

The one card the user approves (stop 1). Fill every field; `brief_check` reads this file.

| field | value |
|---|---|
| topic | how a guide dog learns to stop at every curb |
| kind | how-to |
| angle | the dog finds the edge, the person makes the call |
| hook | A guide dog stops at every curb, even when nobody tells it to. |
| audience | curious general viewers on Shorts and Reels |
| look | diorama |
| animal | labrador |
| aspect | 9:16 |
| language | en |
| length | 40 |
| voice | Chris |
| cost | 0.05 |
| render time | about 3 min |
| total time | about 44 min |

## Script

| # | say | show | picture | facts |
|---|---|---|---|---|
| 1 | A guide dog stops at every curb, even when nobody tells it to. | | set: street; props: road_side, traffic_light; cast: handler; animal: labrador; action: dog and handler walk along the pavement and the dog halts at the curb | F2 |
| 2 | That habit is built in formal training, which lasts about four months. | about 4 months | set: street; props: road_side; cast: trainer; animal: labrador; action: trainer and dog walk toward the street edge, title card | F1 |
| 3 | An instructor walks the dog toward the street edge, again and again. | | set: street; props: road_side; cast: trainer; animal: labrador; action: the dog walks up to the edge a second time | F3 |
| 4 | When it halts right at the curb, it earns praise, and the stop gets stronger every time. | | set: street; props: road_side; cast: trainer; animal: labrador; action: the dog stops at the edge and sits | F3 |
| 5 | Soon the stop comes on its own, and the dog waits at the edge. | | set: street; props: road_side; animal: labrador; action: low close view of the dog sitting at the curb | F2 |
| 6 | Then the person listens to the traffic and decides when to cross, with one word: forward. | | set: street; props: road_crossing, traffic_light; cast: handler; animal: labrador; action: the dog looks left and right, a car passes | F4 |
| 7 | If a car is coming, a trained dog can refuse. Trainers call it intelligent disobedience. | | set: street; props: road_crossing; cast: handler; animal: labrador; action: a car rolls past and the dog holds its ground | F5 |
| 8 | The dog finds the edge. The person makes the call. | | set: street; props: road_crossing; cast: handler; animal: labrador; action: high wide of the pair crossing together | F2 F4 |

## Facts

| id | claim | sources | read | quote | note |
|---|---|---|---|---|---|
| F1 | Formal guide dog training with an instructor lasts about four months | https://seeingeye.org/puppies-dogs/seeing-eye-dogs/ https://animals.howstuffworks.com/animal-facts/guide-dog4.htm | 2026-12-14 | | Seeing Eye: four months with one instructor; HowStuffWorks: at least four months (read via search snippet, the page blocks fetching) |
| F2 | Guide dogs are trained to stop at curbs on their own; a kerb is a cue to stop | https://www.guidedogs.org.uk/getting-support/guide-dogs/training-with-a-guide-dog/ https://animals.howstuffworks.com/animal-facts/guide-dog4.htm | 2026-12-14 | | |
| F3 | Training relies on repetition and reward: praise (and in some schools food) | https://seeingeye.org/puppies-dogs/seeing-eye-dogs/ https://www.guidedogs.org.uk/getting-support/guide-dogs/training-with-a-guide-dog/ | 2026-12-14 | | |
| F4 | The handler listens to the traffic and gives the command to cross, such as "forward" | https://www.akc.org/expert-advice/lifestyle/7-things-you-probably-didnt-know-about-guide-dogs/ https://www.guidedogs.org.uk/getting-support/guide-dogs/training-with-a-guide-dog/ | 2026-12-14 | | |
| F5 | A guide dog may refuse a forward command when a vehicle approaches (intelligent disobedience) | https://www.guidedogs.org.uk/getting-support/guide-dogs/training-with-a-guide-dog/ https://en.wikipedia.org/wiki/Intelligent_disobedience https://seeingeye.org/puppies-dogs/seeing-eye-dogs/ | 2026-12-14 | | |

## Builds

- street: world: terrain, flat town ground with a road and low buildings behind
- road_side: fetch: kenney:city-kit-roads/road-side
- road_crossing: fetch: kenney:city-kit-roads/road-crossing
- traffic_light: fetch: kenney:city-kit-roads/traffic-light
- car: world: car, one car passing on the road

## Sound

- music: score, warm
- sfx car_pass: synth:whoosh; 2 s; at: coming; gain: -8
- sfx praise: synth:chime; 1 s; at: praise; gain: -12

## Titles

- How a guide dog learns the curb
- About 4 months of training
- Forward
- Intelligent disobedience
