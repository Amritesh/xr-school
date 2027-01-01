# Solar System: Gravity's Orchestra (Classes 8-10)

Page: `/simulations/c8-10-science-solar-system`. It replaces the older eight-stage mission.

## What the owner asked for
A gigantic XR experience made from the chapter sheet: a burning Sun, a turning Earth, moving gases on Jupiter, a hot Mercury. Flying close shows the general idea of what happens at each world, not tiny details. The child explores orbits and gravity by doing, and the lesson keeps rotation and revolution apart. It says that sizes and distances are a model.

## The four parts
1. **Intro** (plays by itself): the Sun, the eight planets, the model note, what comes next.
2. **Explain**: a visit to the Sun and every planet, then gravity, orbit, rotation and revolution, each shown before it is named.
3. **Activity**: pull a handle to push Earth slowly, fast and at medium speed, in any order; turn gravity off; three questions.
4. **Quick notes**: four lines. Afterwards the child may fly to any world.

## What each world shows
Sun: fire, dark spots, loops, sparks. Mercury: craters, a hot and a cold side. Venus: thick turning clouds. Earth: day and night, city lights, clouds, a storm. Mars: dust and a dust tornado. Jupiter: moving bands and the giant storm. Saturn: rings of ice and rock. Uranus: lies on its side. Neptune: fast winds and a dark storm. Also a comet, shooting stars and the asteroid belt.

## How it is built
- `lib/solar/`: places, lesson, words, orbit sums, scene. `lib/solar/worlds/`: the living surfaces, drawn by small programs on the graphics chip.
- Earth's path is worked out from gravity (velocity Verlet), not played back: each push has its real result.
- True in the model: order, tilt, direction of spin, order of years. Not true to scale: size, distance, speed. The page says so all the time.
- Pictures: `public/models/solar-system`, painted by `scripts/blender/paint_planets.py`. The light and dark areas of Mars follow a NASA/JPL map (`scripts/blender/maps`). Earth is NASA's own Blue Marble map, and its night lights are NASA's Black Marble, both made smaller by `scripts/blender/prepare_earth.py`.
- Screens: cards, buttons and the desk share one see-through night blue (`tint: 'space'`). On a flat screen Pixi keeps one corner of the view while the child turns, zooms or flies; in a headset they sit beside the child.
- Voice: 49 recorded lines in the school voice; script in `narration/solar-system.srt`.

## Facts checked against
NASA Science pages for the solar system, orbits and Kepler's laws, Mercury, Earth and Neptune; NASA Basics of Space Flight, chapter 2, for rotation and revolution.

## Not tested
A real headset, a slow school computer, real children, and how the recorded voice sounds to a listener.

## Changes after the owner's second look (2027-01-01)

- Everything that is only watched plays on by itself. The first stop is where the child has something to do.
- No part has a fixed length. Every line is followed by the same quiet second (half in the clip, `PAUSE` in `solarLesson.ts` for the rest).
- The narration explains, as a teacher does: 11 to 17 words in a part, with the reason, and at most 15 easy words in a sentence. About 760 words instead of 380; the talking takes at most six minutes, and a test holds that.
- The voice said Neptune and Uranus wrongly, and Venus and Jupiter unclearly. `say` in `narration/voice.json` tells it how they sound; the page keeps the real spelling. Record with `--even`.
- The voice read "Sun." as Sunday at the end of a sentence; it is now given "sun" in small letters.
- "Over a thousand Earths could fit inside" Jupiter is by volume: 1,321 Earths (NASA fact sheet; 1,000 to 1,300 in NASA's pages). Its mass is 318 Earths.
- Saturn's six-sided pole and the pole line of Uranus looked like faults, and are gone.
- Asteroids and the ice in Saturn's rings are broken rocks with grain and pits; no two are alike.
