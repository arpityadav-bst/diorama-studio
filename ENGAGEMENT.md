# The engagement pass: 40 questions a director asks before rendering

Run it once, right after the plan is written (SKILL.md step 6): answer all 40 against `plan.json` and the Script in
one pass, edit the plan where an answer is "no", then run `node checks/all.mjs <videoDir> --light`. No extra agents,
no render to find out. Each question carries its default: when unsure, do the default. A **(check)** mark means
`checks/engage_check.mjs` fails the plan when the answer is wrong; the rest are judgment, answered here.

`plan.engage = { "hero": "<id>", "size": <hero height in m>, "turn": <frame> }` names the hero object and the
turn, so the checks can find them.

## Hook: the first 1.5 s

1. **Does the first frame show the problem, not the setting?** Default: open close on the thing at stake (the fern,
   the bag at the door), never a slow wide of an empty set.
2. **Does the voice start by 0.4 s?** (check) No silent intro; the mix's head is 0.4 s.
3. **Does the framing change by 2 s?** (check) A fast push, a whip or a cut inside the hook.
4. **Is the hook line 12 words or fewer, done by about 5 s?** (check) One concrete line: who, what goes wrong.
5. **Is there a question the viewer wants answered?** Default: the hook names two outcomes and withholds which wins
   ("one comes through, one does not").

## Every line

6. **Is each line worth its seconds?** Cut any line the picture already says. Default: 2 to 3 s a line.
7. **Can it be shorter or punchier?** Default: cut adjectives first, then "you", "just", "really"; concrete nouns.
8. **Does the picture add what the words do not?** Default: the voice says the time ("Day nine"), the picture shows
   the change (the water line lower, the leaves down). Never narrate what is plainly on screen.
9. **Is every named thing on screen when it is named?** (scene_probe `prop`) Move the cut or the line.
10. **Is the brand kept out of the voice's announcements?** (brief_check `announce`) A label, the product's face or
    the end card carries the name.

## Shots

11. **Does the angle or the distance change at least every 2 to 3 s?** (check) A framing holds at most 3.2 s, or 5 s
    when the move itself changes distance or angle; on average a change every 2.6 s or sooner.
12. **Are there enough distinct framings?** (check) At least one per 5 s, and 5 minimum: place, side, height, distance.
13. **Is any framing repeated back to back?** (check) Never, except a deliberate match cut.
14. **Does the video leave the first set?** (check) From 30 s, at least 3 places (`shots[].place`): a street, a
    second room, a close set on a bench. Never one table for the whole video.
15. **Is there a wide that sets the place before its first close-up?** Default: one establishing beat per new place,
    at most 1.5 s, then go close.
16. **Is the hero close at every key beat?** (check, at the turn) Wide to close, then macro on the hero at the turn
    (`cam.place` size 0.35 or more, or a `cam.look` a hand's length away).
17. **Is there a reveal?** Default: once per video, start on a detail and pull back, or move past a foreground object,
    to reveal the state of things (the clay pot limp beside the full one).
18. **Is there a low angle and a high angle?** Default: low (pitch under 8 degrees) to make the hero heroic, high or
    top (over 35 degrees) to show time passing or a whole place.
19. **Is there a macro detail shot?** Default: the product's working part fills the frame (the water window, a dial,
    a seal), at least once, 1 to 2 s.
20. **Is the subject off centre where it helps?** Default: thirds for wides, centre for macro; never under the
    caption band (the lower third of a 9:16 frame).

## Transitions

21. **Is a transition chosen per beat, not one default?** (check) At least 3 kinds when there are 6 or more; never
    more than 4 of one kind in a row.
22. **Cut** inside a scene and between places: the default.
23. **Push** (`trans: "push"`) into a detail or onto the turn: the lens closes fast on the shot before and the cut
    lands inside the move (the tank video's push-ins). Default at the turn.
24. **Whip** (`trans: "whip"`) on a time jump or a mood change ("Day nine"). Never with a word starting on it
    (scene_probe `whip.caption`).
25. **Match cut** (`trans: "match"`) between two framings that line up: same hero, same spot, new time or place
    (the full pot at noon, the same pot at dusk). Default for "time passes" and for the return.
26. **Glide** inside one place, between two framings of the same moment. Never across a wall (it becomes a cut).

## Motion

27. **Does something visibly change in every shot?** (check) The camera travels 10% of its distance or turns, or
    something keyed moves (a water line, a door, a walk, a car).
28. **Is the camera move motivated?** Default: push in when the stakes rise, pull out to reveal, orbit to show
    shape, track with a walker; drift (0.15 to 0.3) on any hold.
29. **Does time passing read in picture?** Default: light changes (moods day, heat, dusk, night), a level drops, a
    shadow sweeps, a card (`Day 4`) in the caption's show form.
30. **Is there one bigger motion per place?** Default: an actor crossing, a car pulling away, a door closing.

## Payoff and loop

31. **Does the ending pay off the hook's question?** Default: show both outcomes side by side, then the winner close.
32. **Is the payoff seen, not said?** Default: the person back, acting on it (touching the full fern, lifting the
    pot), with a smile (`face`).
33. **Does the last frame lead back to the first?** Default: the echo shot (`cam.match: "first"`) or the same object
    from the opening angle, so the loop feels seamless.
34. **Does the end card hold 2.5 s after the last caption, over a moving frame?** (scene_probe) A drift behind it.

## Pacing curve

35. **Is the pace fast-slow-fast?** Default: quick cuts in the hook (1 to 2 s), longer moves in the middle (3 to
    5 s), quick again into the turn, one held beat (2 s) on the payoff.
36. **Is the turn at 55 to 70% of the length?** Default: the turn lands there; the setup never runs past 40%.
    With a brand (a plan in `videos/<slug>/bi/`), brand-integration's window wins: 35 to 55%, gated at 60%, so
    more viewers see the product work (its `knowledge/PRINCIPLES.md`, "Turn timing with a render skill").
    engage_check warns outside the window that applies and fails a brand turn after 60%.

## Sound

37. **Does a sound land on each place change and on the turn?** Default: a whoosh (synth) on whips and pushes, a
    chime or tick on a time card, a soft thud on the turn; brief Sound section, `at:` the word.
38. **Does the music lift at the payoff?** Default: the score's warm or curious mood; sfx gain -10 to -14 dB.

## Retention traps

39. **Any static hold, repeated framing or talking over nothing?** (check, scene_probe `stall`, `static`) A line over
    an empty, still frame is where viewers swipe: put the hero or an action under every line.
40. **Would a viewer feel sold to?** Default: the product works inside the story (the window drains while the
    fern stands), never a held, lit product shot; the name stays out of the voice's announcements.
