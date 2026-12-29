# Chapter Worlds and the Teacher-to-Chapter Pipeline

Status: **draft for the owner's review, 2026-12-22.** Not binding until approved. It adds to the
[design language](xr-school-design-language.md) and the [authoring standard](simulation-authoring-standard.md);
where they disagree, those two win. Worked example: Light and Mirrors at the hill lake
([previews](../releases/light-world-previews/contact-sheet.jpg), `scripts/blender/build_light_world.py`).

## 1. Which world does a chapter get?

Ask: **where would a child meet this in real life?** Put the chapter there. The lab is for things people really do
in a lab.

| World | Use it when | Scale | Examples |
| --- | --- | --- | --- |
| **Lab** (Chalk & ink classroom) | The science is an experiment with apparatus | True | Circuits, combustion, solubility, magnets on a bench |
| **Real place** | It happens outdoors, at home, in a street, farm or workshop | True; walk between stops | Rainwater, light and mirrors, plants, bees, soil, forces on a road |
| **Inside or tiny** | It is too small to see | Child shrinks; a "how big am I" cue stays visible | A leaf pore, a flower, blood, germs, particles |
| **Vast** | It is too big or too far to visit | Shrunk model, with one true-scale moment | Solar system, Earth's layers, water cycle |
| **Another time** | It is history or a slow process | True; time moves, the child stays | Fort, fossils, a seed growing over weeks |

- One main world per chapter. A stop may dip into a second one (look closely at a dewdrop, step to a test bench) and
  must return to the main world.
- A lab inside a real place is fine when it belongs there: a tea stall, a workshop, a field tent.

## 2. What never changes, and what each chapter chooses

| Always the same (the child always knows what to do) | Chosen per chapter (every place feels new) |
| --- | --- |
| Pixi: look, voice, greeting, where Pixi stands | The place, its weather, time of day and people's things |
| The arrow and glow on the next thing to touch | The real objects that carry the science |
| Buttons, captions, panels, mistakes in red | The order of the stops and the story |
| Science colours (light, force, heat, water, ...) | Surface colours, inside the ranges in the design language |
| Rounded, clean shapes; bright; no bloom or fog | Layout and landmarks |
| Lesson rhythm: see, guess, try, explain, use it | Which hands-on action each stop needs |

## 3. Rules for a real place

1. **Real object first.** Each idea is met in something a child could find or hear about. Apparatus comes second, if at
   all. At least one stop should be new to most children (a solar cooker, a mirror on a road bend).
2. **The world obeys the science.** One sun direction drives the light, shadows, beams, cooker and rainbow. Nothing is
   faked that the chapter teaches; anything exaggerated is said aloud by Pixi.
3. **True sizes**, with a landmark visible from every stop so nobody feels lost.
4. **Five to seven stops**, each a clear view with one hero, one action and one idea, joined by a visible path.
5. **One lesson lit at a time.** Rays, arrows and labels show only at the active stop.
6. **The place reacts.** Each stop has something to move, block, tilt, pour or open, and the world answers at once.
7. **Local and respectful.** Indian settings, homes, vehicles and plants by default; no real brands; religious places
   only as background.
8. **Safe to copy.** If a child might try it at home, the lesson says how to do it safely (never look at the sun; a
   solar cooker is for grown-ups).
9. **Quest budget from the start** (authoring standard): far things are simple, plants are instanced, only the current
   stop is detailed, moves are fades and not glides.

## 4. Worked example: Light and Mirrors at the hill lake

| Stop | In real life | Idea | What the child does | Was in the lab |
| --- | --- | --- | --- | --- |
| Grove | Sunbeams between trees | Light travels straight | Blocks a beam with an umbrella, then turns it with a hand mirror to wake a flower | Torch and cards |
| Lake | Village upside down in still water | Reflection, equal angles | Moves a fishing float until the light bounces to Pixi | Mirror and angle board |
| Road bend | Round mirror at a blind turn | Convex mirrors show more | Turns the road mirror until the hidden bus shows, then chooses to wait | Ray box |
| Ambulance | The word painted backwards | Mirrors swap left and right | Reads it directly, then tilts a scooter mirror to read it | Card with an R |
| Tea stall | Solar cooker heating a kettle | Concave mirrors gather light | Turns the dish until the rays meet on the kettle | Ray box |
| Dewdrop | The lake upside down in a drop | Curved water is a lens | Tips the leaf so the drop rolls, then leans in | Lens stand |
| Rainbow | Shower across the valley, sun behind | White light holds seven colours | Sprays water, turns round until the sun is behind, then looks inside one drop | Prism, colour disc |

These steps were approved on 2026-12-23. A kaleidoscope, a colour top and a concave lens are proposed as optional toys at
the tea stall: see the [chapter design](../superpowers/specs/2026-12-23-light-and-mirrors-chapter-design.md).

## 5. The pipeline: from a teacher's brief to a live chapter

| Step | Who | Input | Output | Stops for a person? |
| --- | --- | --- | --- | --- |
| 1. Brief | Teacher | [Chapter brief](templates/chapter-brief.md), about one page | Filled brief | |
| 2. Check | AI | Brief, curriculum, section 1 | Science check, chosen world, stops table like section 4, open questions | **Yes: teacher approves the stops** |
| 3. Look | AI | Approved stops, shared kit | Blender world and one picture per stop | **Yes: teacher approves the pictures** |
| 4. Lesson | AI | Approved pictures | Playable chapter in the shared shell, captions, quiz | |
| 5. Voice | AI, with permission | Final captions, as `narration/<chapter>.srt` | Recorded narration in the school's voice | **Yes: online voice service** |
| 6. Tests | AI | Chapter | Automatic checks, screenshots of every step, frame budget | |
| 7. Try it | Teacher | Private preview link | Change notes in plain words, tied to a stop | **Yes: loops to 2, 3 or 4** |
| 8. Headset | Person | Preview on a Quest | Comfort and speed signed off | **Yes** |
| 9. Live | Publisher | Everything above | Released chapter | **Yes: a named person publishes** |

AI never publishes, never signs off a headset or classroom test, and never decides disputed science alone.

### What exists and what is missing

| Part | State |
| --- | --- |
| Design rules, lesson rules, shared lesson shell, narration tools, automatic tests | In use |
| Lab kit (`xrs_lab.py`) | In use, Chalk & ink on the Light branch |
| Outdoor kit: terrain, water, sky, trees, grass, road, houses, vehicles | Works inside the trial script; must move to a shared `xrs_world.py` |
| Tiny, vast and time kits | Not started; the fungi, breathing and solar system chapters have parts to reuse |
| Brief template | Draft, below |
| Turning a brief into a checked stops table | Can be run in a Claude session by hand; not automated |
| A page where teachers fill the brief, see progress and send changes | Not started; needs a product decision, new API contracts and logins |
| Preview link per draft chapter | Not started |

**On "a few hours":** this is the target, not a measured time. It is realistic only once the world kits and the shared
interactions exist, because then a chapter is mostly arranging known parts. A chapter needing a new kind of world or
interaction will take longer, and waiting for approvals is extra. Measure it on the first two chapters built this way.

### Order to build it

1. Owner approves the outdoor look and section 1.
2. Finish Light and Mirrors this way; move the outdoor parts into `xrs_world.py` while doing it.
3. Run a plant chapter from a teacher's filled brief, by hand, timing each step. Fix the brief where questions came up.
4. Then build the teacher page around the steps that worked.
