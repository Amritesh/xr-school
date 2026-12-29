# Light and Mirrors: playable chapter design

Status: approved by the owner (2026-12-23), including the stop 7 safety change and the toy shelf. Branch `claude/light-and-mirrors-d4c5f0`.

Inputs:

- The approved activity steps (owner, 2026-12-23): `docs/releases/light-world-steps/storyboard.jpg`.
- The world: `scripts/blender/build_light_world.py`, and `scripts/blender/light_world_steps.py` for each stop's
  start, try and result.
- The rules: `docs/simulation-design/simulation-authoring-standard.md` ("the standard" below) and
  `docs/simulation-design/xr-school-design-language.md`. Where this document disagrees with them, they win.

## 1. Intent

A Class 7 chapter, about 10 minutes, for the browser and Meta Quest. The child walks round a hill lake just after rain
and meets light in seven real places. At each stop they try something, see it miss for a real reason, then get it right.

**Why, in the owner's words:** "it should not be always a [torch] putting light through some glass or mirrors. Think
about some real life objects and experiments that even the children will be able to interact and relate to, or if they
don't know that something like this exists, they will be aware".

It is also the first chapter of the "Real place" kind, so its outdoor parts should be reusable by a plant chapter.

## 2. Goals, non-goals, anti-goals

**Goals**

- Every stop is a thing the child does with their hands, and light answers at once.
- A wrong setting misses because the optics say so. No scripted "wrong" pictures.
- Browser (mouse, touch, keyboard) and Quest reach the same actions, evidence and feedback.
- Quest Baseline: 72 FPS, at most 120 draw calls, at most 250,000 visible triangles.

**Non-goals**

- Lens and mirror formulas, focal length numbers, real and virtual images as terms, the eye, periscopes.
- Walking freely round the valley. The child moves from stop to stop.
- The lab version. It stays as a reference and is not built.

**Anti-goals** (failures even if it works)

- Anything that invites a child to look at the sun, or to stand on a road.
- Reflections that are painted on, or that look different in each eye for the wrong reason.
- Text that tells what the scene should show.

## 3. Approaches

1. **Own chapter modules on the shared outdoor parts, with optics kept separate (recommended).** Same shape as Rainwater
   and Electric Current: lesson, scene, guide, sounds and viewer files for this chapter. The ray maths and the mirror
   effects go in small shared modules. Released chapters are not touched. Cost: some repeated viewer setup.
2. **Build a general "real place" kit first**, then this chapter on it. Cleaner for later chapters, but it guesses what a
   plant chapter needs before one exists, and delays the headset test.
3. **Extend the Rainwater scene.** Least new code, but it ties two released lessons together, and that scene has no
   mirrors or light rays.

## 4. The seven stops

One stop is one stage. Each has a guess, a try, a result and one explaining line. Captions use the button name on screen.

| # | Stage id | Child's task | Try that misses | Result | Idea | Time |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `flower` | Block a sunbeam with an umbrella, then turn it with a hand mirror | Mirror tilt sends the beam past the flower | The flower opens | Light travels straight; a mirror turns it | 90 s |
| 2 | `lake` | Move the fishing float to where light must bounce | Too near the boat: light passes over Pixi. Too near Pixi: it passes below | Pixi sees the flag | The two angles are equal | 80 s |
| 3 | `bend` | Turn the wheel that turns the road mirror | Mirror shows the empty road, then only the rock | The hidden bus appears; the child chooses "wait" | A mirror that bulges out shows a wider view, smaller | 70 s |
| 4 | `ambulance` | Read the backwards word, then tilt the scooter mirror | Mirror shows sky | The word reads correctly | In a mirror, left and right look swapped | 60 s |
| 5 | `cooker` | Turn the solar dish | Rays cross in front of or above the kettle | The kettle boils | A mirror that curves in gathers light | 70 s |
| 6 | `dewdrop` | Tip the leaf, then look into the drop | Tipped too little: the drop stays | The lake is upside down in the drop | A clear, bulging drop bends light like a lens | 60 s |
| 7 | `rainbow` | Spray water, then turn round | Sun at the child's side: mist, no colours | A bow, then a look inside one drop | Sunlight is made of many colours | 90 s |
| 8 | `quiz` | Five questions | | | | 70 s |

**Gates** (evidence is recorded only after it is seen on screen):

| Stage | Actions | Evidence |
| --- | --- | --- |
| `flower` | `guess-beam:<goes-round\|stops>`, `move-umbrella`, `tilt-hand-mirror` | `beam-blocked`, `flower-lit` |
| `lake` | `guess-bounce:<near\|middle\|far>`, `move-float` | `bounce-tested`, `flag-seen` |
| `bend` | `turn-road-mirror`, `cross-or-wait:<cross\|wait>` | `bus-seen`, `chose-wait` |
| `ambulance` | `guess-reason:<option>`, `tilt-scooter-mirror` | `word-read` |
| `cooker` | `guess-meeting-point:<option>`, `turn-dish` | `kettle-boiled` |
| `dewdrop` | `tip-leaf`, `look-into-drop`, `answer-picture:<upright\|upside-down>` | `drop-rolled`, `picture-identified` |
| `rainbow` | `spray`, `turn-to-face:<side\|sun-behind>`, `look-inside-drop` | `no-bow-seen`, `bow-seen`, `split-seen` |
| `quiz` | `answer:<option>` | `quiz-complete` |

All stages also accept `show-me`, `hint` and `reset-stop`. After two misses Pixi offers "Show me", which plays the right
move and hands control back. It counts as completed, not as mastered.

**Quiz:** (1) What happens to a beam when something solid is in the way? (2) Where must the float go so the light reaches
Pixi's new spot? (a new layout, so it tests the idea) (3) Which mirror would you put at a blind corner: flat, bulging out
or curving in? (4) Which way must a solar dish face? (5) You want to see a rainbow. Where should the sun be?

## 5. Science and safety

- **One sun.** Altitude 26 degrees, behind the opening view. It drives light, shadows, sunbeams, cooker and rainbow.
- **Reflection:** the same law at stops 1 to 5. **The drop:** Snell's law, water at 1.33.
- **Rainbow:** a ring 40.6 to 42.4 degrees round the point opposite the sun, for each viewer, red outside.
- **Said aloud because it is exaggerated:** inside the big drop the colours spread about three times wider than in
  life. Sunbeams are drawn brighter than real ones. The tea boils in seconds; a real cooker takes much longer.
- **Wording:** Pixi says left and right "look swapped", because a mirror really swaps front and back.
- **Never look at the sun.** At stop 7 the first spray is with the sun **at the child's side**, not in front. The
  approved still shows the sun in view, and that is not safe to teach. The learning is the same: no colours until the
  sun is behind you. The sun disc is never drawn, and Pixi says the rule once.
- **Solar cooker:** Pixi says it is for grown-ups, because the meeting point is hot and bright. The child holds only the rim.
- **Road:** the child stands on the grass at the bend, and sits on a parked scooter at the roadside at stop 4.

## 6. How the mirrors work on a Quest

The ready-made three.js mirror draws the scene again for each mirror. That is too heavy for a Quest, so no stop uses it.

| Where | Method | Extra cost |
| --- | --- | --- |
| Lake | A flipped copy of the far shore, boat and Pixi below a see-through water surface | The copied shapes only |
| Scooter mirror | A flipped copy of the ambulance, shown only inside the mirror's outline, moved as the mirror tilts | One vehicle |
| Road mirror | The surroundings photographed once from the mirror into a cube picture, then looked up by the curved surface's reflection | One capture on arrival, none while turning |
| Dish, hand mirror, dewdrop | The same cube picture idea, with bending instead of reflecting for the drop | As above |

Copies and per-pixel lookups are worked out for each eye, so depth looks right. The bus stays parked until the child has
answered, because the cube picture is a still. **None of this has been tried on a headset yet**, so it is tested first
(section 9). If the road mirror fails, the fallback is a flipped, shrunken copy of the bus and rock.

**Budget plan:** 100 draw calls and 200,000 triangles at the worst stop, leaving room for the VR panel. Trees and grass
are instanced; the far shore is one merged mesh; only the current stop's detail is shown. Beams are plain unlit tubes.

## 7. Moving and controls

- **Quest:** a short fade to each stop's spot, as in Rainwater (`vrSpotFor`). No gliding across the valley.
- **Handles:** each hands-on object moves along one track or one hinge, so any input can drive it: grab or point and
  drag on Quest; drag with mouse or touch; arrow keys and plus or minus buttons in the "Or use a button" tray.
- **Snap help:** within a small margin the object settles on the right setting. The ray is always drawn from the real setting.
- **Stop 7:** on Quest the child turns their body or uses snap turn. In the browser a "Turn round" button does it.
- **Reduced motion:** no bobbing, spinning or camera travel; states change with a fade.
- Every task works seated and with one hand.

## 8. Files and reuse

| New file (`apps/web/lib/` unless shown) | Job |
| --- | --- |
| `optics/rays.ts` | Pure maths: reflect, refract, hit tests, bounce point, dish focus, rainbow angles. No drawing |
| `optics/lightBeam.ts`, `optics/mirrorEffects.ts` | Draw beams; the three mirror methods in section 6 |
| `lightLesson.ts` | Pure reducer: stages, gates, attempts, feedback |
| `lightScene.ts`, `lightGuide.ts`, `lightSounds.ts` | World, next-step arrow and Show me, quiet synthesised cues |
| `components/simulations/LightAndMirrorsViewer.tsx` | Page component in `SimulationExperienceShell` |
| `scripts/blender/export_light_world_kit.py` | Exports the light, headset-ready world as GLB files |

Reused as they are: Pixi, `guideArrow`, `selectionHighlight`, `interactionSystem`, `sessionInterruptions`, `vrHudPanel`,
`questVrControls`, `renderBudget`, `LessonNarrationControls`, `lessonAudioSettings`. The app's Pixi has three faces
(happy, curious, careful). The surprised and proud faces come from the Magnets chapter once it is merged; until then
happy and curious stand in.

**Narration:** Pixi, recorded Neerja voice, one or two short sentences per line. Lines are written and approved first;
recording uses an online service, so it waits for the owner's yes. No sound plays under browser automation.

**Beams** are near-white sunlight (`sci-light`), not the yellow used for electricity.

## 9. Build order

1. **Headset trial: stops 2 and 3 only**, at a preview address, not listed in the app. They have the hardest mirrors. The
   owner tries them on a Quest. Pass: steady 72 FPS, comfortable depth in the reflections, and handles that are easy to move.
2. The other five stops, the quiz and the opening view.
3. Narration, registration, full tests.
4. Owner's review, then commit and pull request when asked.

If step 1 fails, the mirror method or the scene detail changes before anything else is built.

## 10. Curriculum

- One class: `c7-ch18-a01-travelling-of-light`, shown as "Light and Mirrors", CBSE Class 7 Chapter 18 "Light". Viewer
  key `light-and-mirrors`, 8 stages, 10 minutes, `released` / `internalQA`.
- The catalogue lists six light topics for this chapter. The seven stops cover four fully: travelling of light, laws of
  reflection, convex mirror, concave mirror. **Two are only partly covered:** lenses (the drop is a convex lens; there is no
  concave lens) and Newton's disc (the drop splits light; nothing mixes it back). The app must not claim those two.
- **Proposed extra: a toy shelf at the tea stall**, optional, after the quiz, unscored: a kaleidoscope, a spinning
  seven-colour top (Newton's disc) and spectacles that make things look smaller (concave lens). It fills both gaps and gives the
  kaleidoscope a home. It would be built last and can be left out without changing the lesson.

## 11. Tests

- **Optics:** equal angles, bounce point, dish focus, rainbow angles, invalid and extreme input.
- **Lesson:** every gate, no skipping, two misses then Show me, reset, full restart, completion versus mastery.
- **Rainbow:** with the sun at the child's side, no part of the spray lies on the bow's ring.
- **Scene:** each stop's start, near miss and success agree with the optics; one stop's rays at a time; clean disposal.
- **Input:** mouse, touch, keyboard and Quest give the same action ids.
- **Browser:** launch, finish stops 2, 3 and 7, captions, restart, completion, and the budget at every stop.
- **Registration and narration checks**, then `npm run verify`. All runs are silent.
- **By a person:** Quest speed, comfort and reach. Automated tests cannot sign this off.

## 12. Left to the builder

Snap margins, fade length, exact handle ranges, tree counts, how the merged shore is split, final caption wording, and
whether a preview page under `app/labs/` or a query flag hosts the headset trial.
