# Light, for Classes 7 and 8

Playable at `/labs/light-and-mirrors`, outdoors by the hill lake, on a screen or in VR. The page is not in the catalogue, search
or curriculum. Pictures: [on a screen](light-chapter/all-stops.jpg) and [both eyes in the stand-in headset](light-chapter/headset.jpg). The words are on
screen, and Pixi says them in the school's recorded voice (Neerja): 189 lines, recorded on 2026-12-29 from
[the narration script](../../narration/light-and-mirrors.srt).

The owner chose the outdoor world again on 2026-12-24 and asked for clearer explanations and real hands-on VR activities. The
classroom version is kept in commit `e713f6e`. Both classes play the same chapter.

## What each stop teaches

Every stop opens with something to do. Its question is the heading, then it goes Try, Compare, Why, Use it. At every moment a short pop-up says what
to do now and how to go on, an arrow and a ring mark what to take, and a dashed ring marks where to bring it.
A finished step stays in view until the child presses Go on. Trying, letting go and choosing the wrong tool are never mistakes.

| Stop | What the child does | What it shows |
|---|---|---|
| 1 Light and Shadow | Holds a clear sheet, a leaf and an umbrella in a sunbeam; aims a hand mirror at a sunflower | Straight lines; transparent, translucent, opaque; reflection |
| 2 Bounce Light Off the Lake | Casts a float to choose where light bounces, and reads both angles | Angle in equals angle out, from the normal |
| 3 See Round the Bend | Hangs a flat, then a bulging mirror on a pole and turns it by a wheel | Convex mirrors show more, smaller |
| 4 Read the Backwards Word | Touches the strange word; tilts a scooter mirror until AMBULANCE reads right; finds the school board painted for a mirror | Why a word looks reversed in a mirror |
| 5 Boil Tea with Sunlight | Swings a dish, finds the hot spot with a card, boils a kettle; looks in both sides of a ladle | Concave mirrors and the focus |
| 6 Look Through a Water Drop | Looks at an ant and at Pixi through a thick and a thin glass | Refraction; convex and concave lenses |
| 7 Make a Rainbow | Turns until their shadow is ahead and sprays an arch; spins a colour wheel | Dispersion; where the sun must be |
| 8 Light Pixi's Lamps | Chooses a mirror, a dish or a drop for each of three lamps | Uses all of it |

What is seen in mirrors, lenses and drops is worked out from the laws of light, and the same sums decide whether a task is done.

For the reviewer: the colours inside the drawn drop are spread about ten times wider than in life, and the lesson says so. In stop 8
one drop throws the colours onto a lamp as a neat band, which is simplified. A ladle rolls over in the hand after a twist of the
wrist, because no wrist turns half way round.

## The lesson layout

Since 2026-12-29 this is the first chapter on the shared glass layout (design language, section 9): two folding cards of dark glass
with a clear middle, one slim bar on a small screen, and two standing boards in a headset. It replaced the panel at the top, the
results board, the button tray, the caption bar, the evidence drawer and the end card. Panels cover 28.2% of the lesson at most (a
phone on its side) and the camera keeps each step's work in the clear part. The end of the lesson stays in the same cards.

## In the hand

- Reach for a thing or point at it, with either hand, by trigger or grip. It sits in the hand by its handle and turns with the wrist.
- No task turns the wrist more than about 30 degrees from relaxed. Tables, wheels and cards follow the height of the child's eyes.
- Snap turns bring along what is held. The room keeps one front, so looking at a board never turns the lesson round a chair.
- What is put down behind the child or under the table comes back by itself. Help is offered after 25 seconds.

## Checked

- 1,966 unit tests, the simulation contracts, the drift check, types and the production build.
- Every step on a screen in a browser: 8 of 8 stops.
- Every step, reply and hint at seven window sizes, from 390 × 844 to 1440 × 860: how much the panels cover, that the work is clear, that
  nothing scrolls or is cut off, and text contrast of 4.5 against the real picture. Things can be dragged where they are seen.
- Every step by hand on a stand-in headset, 38 tests: standing, a small child off centre using the left hand, and a low seat; reaching
  and pointing; trigger and grip; a lost controller, passing between hands, turning, leaving things about, sitting down part way.
- With normal motion, on a wide window and a phone: the pop-up and the arrow move on after each part, and things left behind a panel come back.
- Two critic agents, one for looks and teaching and one for the headset activities, sent the new layout back until it passed. Both
  passed it on 2026-12-29.

| Limit, for one eye | Busiest, in the browser |
|---|---|
| Draw calls, 120 | 73 (114 for both eyes together) |
| Triangles, 250,000 | about 189,000 |

## Not checked or not done

- **Not tried on a real Quest.** Wrist comfort, reading size, tracking and 72 frames a second are not proven.
- Not tested with children. No sound effects, not registered as a lesson.
- The recorded voice was checked by machine (every clip is there and plays in turn), not listened to. In a headset there is no
  button to mute it or hear a line again.
- Known and left: the finished rainbow is half out of view on an upright phone; the first progress dash shows done when a stop opens; after
  a wrong answer a small window shows the notes but not the question; the words can flicker in a headset when a hand trembles at the edge
  of the light in `find-focus` and the mission; at a low seat the top line of the pop-up in stop 4 is near the edge of the view.
- Not in the lesson: rays and normal in one plane, scattering by rough surfaces, real and virtual images (Class 8).
- Sticks turn only on the right hand, and hand tracking without controllers is not supported.

## Where things are

- `lib/lightLesson.ts`: steps, words, answers, help. `lib/lightPlaces.ts`: where everything stands. `lib/light-stops/`: one file for each stop, and the drawn cards.
- `components/simulation-experience/LessonGlass.tsx` and `lib/lesson-layout/`: the shared layout. `lib/lightView.ts`: this chapter's words for it.
  `lib/lightFocus.ts`: what must stay clear at each step.
- `lib/hands/handTools.ts`: holding things. `lib/optics/`: light. `lib/vr/`: the two lesson boards and where the child stands.
- `scripts/blender/build-light-world-kit.sh`: rebuild the world.
- `tests/e2e/lightHands.ts`: how the stand-in child does each step by hand.
