# Light, for Classes 7 and 8

Playable at `/labs/light-and-mirrors`, in the Chalk & ink classroom. The page is not in the catalogue, search or curriculum.
Pixi speaks in the recorded Neerja voice, and the words are always on screen. Pictures: [classroom.jpg](light-chapter/classroom.jpg) and [classroom-vr.jpg](light-chapter/classroom-vr.jpg).

It follows the owner's reference PDF (activities, equipment and success checks for Classes 7 and 8). Two earlier versions, an outdoor
lake and flat boards on benches, were dropped on 2026-12-23. All eleven activities and the final mission
are one chapter: the owner asked for the same activities in both classes, so nothing is marked as Class 7 or Class 8.

## What each activity teaches

Every activity asks one question and answers it in the same parts: Question, Try, Compare, Why, Use it. The light is off until the
child has guessed. Trying is never marked wrong. What the child tried fills a results board. Then a new puzzle uses the rule, and
a chalk drawing of the rule appears on the board behind the bench.

| Activity | Try | New puzzle | Rule |
|---|---|---|---|
| 1 How light travels | Slide the middle of three cards | Line up all three holes; sort lamp, book and toy | Straight lines |
| 2 Which sheets let light through | Put a clear, a frosted and a wooden sheet in the holder | Sort four sheets into three named trays | Transparent, translucent, opaque |
| 3 The shadow detective | Move the torch | Biggest shadow, smallest shadow, then fit one by moving the screen | An opaque thing blocks light |
| 4 Build a pinhole camera | Put in the hole and the paper screen | Move the tree until its picture fits | Light crosses at the hole |
| 5 Discover reflection | Turn the mirror | Light three targets; find a toy in the mirror | Light bounces off |
| 6 The law of reflection | Swing the light box along a protractor | Set 30 degrees; predict, then set, 45; hit a target | Angle in equals angle out, from the normal |
| 7 Smooth and rough surfaces | Put a mirror, white card and rough panel under three rays | Sort four surfaces into two trays | Regular and diffused; both are reflection |
| 8 Mirrors and a kaleidoscope | Close two mirrors and count the toys | Make three patterns | Smaller angle, more pictures |
| 9 The colours of white light | Turn a prism | Put seven colours in order | White light is made of many colours |
| 10 Explore the human eye | Build the eye; change the light | Open the pupil in a dark room | Light goes through the pupil to the retina |
| 11 Eye care and Braille | Sort four habits | Feel raised dots, match five letters, read a word | Safe habits; reading by touch |
| 12 The Light Explorer mission | | Safe light, opening, two mirrors, prism, then five short questions | Uses all of it |

Things can be picked up and put down with the mouse, by pointing in VR, by reaching for them in VR, or with buttons.

For the reviewer: in activity 4 the tree stands turned towards the child so that they can see it, and the camera's side is open from
the start instead of having a panel to take off. In activity 6 light is drawn straight and 0 degrees is at the normal; the PDF's
picture shows a curved beam and 90 there, which is wrong. In activity 9 and the mission the colours are spread wider than real glass
spreads them, and the lesson says so. The eye model is cut open at the side and is not graphic. Pupil sizes (7, 5 and 3 mm) are
typical values, not measurements. The six benches are used twice.

## Checked

- `tests/unit/light-*.test.ts`: the light itself, that the drawn shadow falls where the light says, the lesson, that buttons alone
  can finish every step, every step drawn with no models loaded, and the room and equipment models with their licences.
- `tests/e2e/light-and-mirrors.spec.ts`: every step by mouse, by buttons, and in VR with one controller on a stand-in headset.
  Wrong answers, help after two misses, dropping a thing in the wrong place, restart.

| Limit | Browser, busiest | Stand-in headset, busiest |
|---|---|---|
| Draw calls, 120 | 34 (46 in the opening view) | 92, both eyes |
| Triangles, 250,000 | about 38,000 (47,000 in the opening view) | about 76,000, both eyes |

## Not checked or not done

- Not tried on a real Quest. Comfort, reading size and 72 frames a second are not proven.
- Not tested with children. No sound effects, not registered as a lesson.

## Where things are

- `lib/light-lab/setups.ts`: each experiment, and whether it worked. `lib/optics/bench.ts`: follows light.
- `lib/lightLesson.ts`: steps, words, answers, help. `lib/light-lab/lessonView.ts`: what each step shows, and the results board.
- `lib/light-lab/apparatus.ts`, `props.ts`, `chalk.ts`, `lib/lightScene.ts`: drawing.
- `scripts/blender/build-light-lab.sh`, then `build-light-room.sh`: rebuild the room. `build-light-props.sh`: rebuild the equipment.

## Voice

- 459 lines in the Neerja voice (`en-IN-NeerjaExpressiveNeural`, −8%, −2 Hz), 42 minutes and about 14 MB, recorded on 2026-12-23 with the owner's approval. A child hears only the lines that match what they do.
- Pixi says the reply first, then what to do next. Doing the next thing cuts the old line short.
- Numbers that change with the knob, and "Press Continue", are shown but not spoken.
- Changed wording needs a new clip: `NARRATION_PYTHON=python node --import tsx scripts/generate-light-narration.mjs` records only what is missing. `tests/unit/light-narration.test.ts` fails while a clip is missing.
- Every clip was decoded and checked for length and loudness without playing it. Nobody has listened to them yet.
