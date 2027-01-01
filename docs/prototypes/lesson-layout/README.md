# Lesson layout: rules for every chapter

Status: approved by the owner on 2026-12-29, with the "Clear blur" glass, and built into Light and Mirrors. The rules now live in section 9 of `docs/simulation-design/xr-school-design-language.md`; this mock-up stays as the picture of what was approved. Open `index.html` to try it.

## The rules

1. **Two sides, one clear middle.** Left is "what to do": chapter, stop, question, the five steps, the current instruction, Pixi's words, repeat, sound, restart. Right is "your turn": choices or controls, the child's notes, what the markers mean, Back and Go on.
2. **Nothing else sits over the scene.** Only the arrow, the ring or highlight, and the science itself (rays, charge) may show there. No text.
3. **The sides are margins.** Everything the child looks at or handles stays between them. Each activity states its width and the camera pulls back and slides until all of it fits.
4. **One short pop-up, always there** (changed by the owner after the mock-up, 2026-12-29). At the top of the middle, with a yellow edge, it says what to do now and how to go on. What Pixi says or finds takes its place for a moment, then slides into the side it belongs to. The mock-up still shows the earlier note that goes away.
5. **Same places in every chapter.** A chapter supplies words, choices, notes and markers. It never supplies its own panels.
6. **Small windows.** The scene still fills the window. One slim glass bar floats along the bottom: progress, one line of words, the choices side by side, and Go on. "More" swaps in the question, notes, marker key and tools in the same space. No scrolling. The pop-up stays at the top.
7. **The 30% limit.** Cards or bar never cover more than 30% of the lesson, at any size, open or folded.
8. **Headset.** The two sides are boards standing left and right of the work, turned to face the child. They stay in the world and are never fixed to the head. The pop-up is a small third board above the work.

## The cards

- **Width:** 14.2% of the window, between 184 and 236 px. The scene runs edge to edge behind them.
- **Folding:** they fold to the essentials while the child works, and open again to read. The width never changes, so the camera does not move.
- **Glass:** dark, never light. The tint and text colour come from the chapter's scene (deep green outdoors, violet in the classroom, deep night blue in space). The glass also dims what is behind it so white text stays readable.
- **Two looks were offered:** "Clear blur" (shapes behind still show), which was chosen, and "Frosted" (only soft colour shows).
- **Less on the cards:** findings sit inside the buttons, notes appear only once there is one, and the marker key shows only in the first step and the hands-on steps.
- **When the bar is used:** windows under 1100 px wide, or squarer than 14:10.
- **Headset:** a plain see-through tint, without blur. Live blur is likely to be costly on a Quest and has not been tested there.

## One side, one glow (opt-in, waiting for the owner)

Asked for by the owner on 2026-12-31, and built into Plant Pollination first. Other chapters look as before until the owner has approved it. Where these two rules differ from the rules above, they win in a chapter that is `guided`.

1. **One side.** The left card holds the whole task, from top to bottom: question, step dashes, what to do, choices, feedback, Back and Go on. The right card holds only things to look back at: My notes, a meter, a key to the markers. It is absent until it has something to show, and then stays small.
2. **One glow.** At any moment one thing leads, and it alone has the bright, softly beating border.

| Kind of step | What leads | What the rest does |
| --- | --- | --- |
| By hand | The pop-up. Only it says what to do | The left card shrinks to a question to find out (`aim`), the choice buttons and Back / Go on, in a calmer tint. The buttons still work |
| Question | The left card | No pop-up, no arrow |
| Finished | Go on, with an arrow, and the result just above it | After work by hand, a small quiet pop-up points to Go on |
| Reason | The left card, until there was time to read it; then Go on | No pop-up |

The beat is one every 1.5 seconds, three times when the lead changes, then a steady border; again after 8 seconds with nothing done. With reduced motion the border is steady. The lead also has a thicker border and a denser card, so it does not depend on colour alone. Quiet panels keep a text contrast of at least 4.5.

On a small window the bar already has question, choices and Go on together; there the glow moves between pop-up, bar and Go on. In a headset the left board carries the whole task, the right board appears only with notes, and the glow is one extra mesh.

**To switch a chapter on:**

- Return `guided: true` from its layout function, and an `aim` for each step by hand: a short question to find out, never the instruction again.
- Leave out `markers` that the pop-up already names. Then the right card can stay away.
- Pass `true` as the third argument wherever the chapter calls `frameFor(width, height, true)` itself. The cards are 18% and 12.5% of the window wide, so the clear part is not in the middle.
- Call `boards.setContent(layout, asking, reducedMotion)` every frame in a headset, so that the glow can beat.
- Put `lessonTest.arrow()` to use: it must be null in questions. Keep Pixi off the work and the arrow (`pixiPlace` in `PlantPollinationViewer.tsx`).
- `checkMoment` then also checks for exactly one glow, no pop-up beside a question, and Pixi clear of the work. Add `[1671, 467]`, a wide but very short window, to the sizes.

## Notes

- Scene pictures come from the running chapters, with a wider camera. The Compare question in Light, and the guess and notes in Electric Current, are samples written for this example.
- It replaced sections 9.1, 9.2, 9.3 and 9.3a of `docs/simulation-design/xr-school-design-language.md`, which had put panels at the bottom and a caption bar in the middle.

## How to move a chapter over

Light and Mirrors is the worked example. The shared files know nothing about it.

### The shared files

| File | What it is |
| --- | --- |
| `apps/web/lib/lesson-layout/lessonLayout.ts` | The data a chapter supplies (`LessonLayout`), the sizes (`frameFor`) and the 30% limit |
| `apps/web/lib/lesson-layout/lessonCamera.ts` | Keeps the work inside the clear part: `createLessonCamera` |
| `apps/web/components/simulation-experience/LessonGlass.tsx`, `LessonGlass.module.css` | The cards, the bar and the pop-up |
| `apps/web/components/simulation-experience/LessonGlass.stories.tsx` | Samples, with one for live meters and six buttons |
| `apps/web/components/simulation-experience/SimulationExperienceShell.tsx`, `SimulationExperienceShell.stories.tsx` | The opt-in: the `glass` prop |
| `apps/web/lib/vr/lessonBoards.ts` | The two boards and the pop-up strip in a headset |
| `tests/e2e/lessonLayoutChecks.ts` | The 30% test, for any chapter |
| `tests/unit/lesson-layout.test.ts` | Unit tests of the sizes and the fitting |

### 1. Write one function from the chapter's state to a `LessonLayout`

Keep it pure, and use it for both the page and the headset. Then pass it to the shell; every older panel goes away by itself:

```tsx
<SimulationExperienceShell ... glass={{ layout, onChoice, onBack, onNext, onRestart, confirmRestart: 'Start again from Step 1?', onEnterVr, onClearArea }}>
```

| The chapter has | Use |
| --- | --- |
| Something to do now (always) | `guide: { now, how }`: at most 40 letters for what to do, then how, or how to go on. Change it as things are taken, brought and done. Never leave it empty |
| A question about My notes | `compare`: the question, short. A bar has no room for the table, so it says the notes in one line and then asks this; they stay after a wrong answer. On a phone only the first sentence of the reply fits beside them, so put the point there |
| Steps or stations | `stops`, `stop`, and `unit: 'Step'` or `'Station'` |
| Question, Try, Compare, Why, Use it | `phases` and `phase`. No such parts: `phases: []` |
| A number that is always in view | `meter`: label, value, coloured parts, one short detail. It stays when the cards fold and in the bar |
| Pieces to pick up and places to put them | `choices`, at most six at a time, with `state: 'held'` for the one in the hand and `'done'` once placed |
| Buttons with a live amount | `note` for the words and `fill` from 0 to 1 for the level |
| Reset, pause, clear | More `choices`. Do not add a panel |
| A quiz | `kind: 'choice'`; mark the answer `'good'` or `'bad'`, put the reason in `host`, set `settled`, and let the child press Go on |
| Hint and Show me | The hint goes in `host`. Show me is `next: { label: 'Show me', on: true, help: true }` with `onHelp` |
| Results | `notes`. `columns` are for two short numbers to compare, such as angles |
| A finish screen | `kind: 'end'`, no `next`, and up to a few `choices` such as Play again |

Things to know:

- `step` starts a new step: the cards fold or open again. When a hands-on step is `settled`, the right card opens by itself with the notes. Keep it the same while numbers change.
- `host.words` take the pop-up's place for a moment when they change and `host.said` is true. Put live numbers in `meter` or `note`, never in `host`.
- On a headset each change redraws the boards. Round live numbers and pass them a few times a second at most.
- On the bar, the meter shows only its number and its colours. Its label and detail are on the card and, without the detail, on the board.
- On a phone, long labels do not fit six buttons. Use one or two words.

Start every stop with something to do, not with a quiz, and let the scene point: an arrow on the thing to take, then on where it goes.
In Light, each stop has one `guide()` that says both, and `lightView.ts` turns it into the words.

### 2. State what must stay clear

For each step, list the world places the child looks at or handles, usually the corners of a box measured from the scene. Then:

```ts
const view = createLessonCamera(camera, mount, { reducedMotion });
view.stand(from, lookAt);                 // when the stage changes
view.setClear(area);                      // from onClearArea
view.frame({ step, work, wide: 56, back: 0.4 });  // every frame outside VR
view.update(delta);                       // then add the child's own looking round to view.base
view.release();                           // when VR starts; stand and frame again with jump after it
```

Watch the lesson's own box with a `ResizeObserver` and call `frame(..., true)`: the window tells of a change before the page has made
it. Pointing and dragging need no change as long as they use the same camera and the size of the same box.

### 3. The headset

`createLessonBoards(scene)`, then `place(eyes, facing, { left, right, far })` once for each stage, `setContent(layout, asking)` and
`show(true)`. Choose the angles so that neither board hides the work or stands inside a table. `hit(ray)` gives the button pointed
at: `answer:<id>`, `again`, `nav:next`, `nav:back`, `nav:help`, `nav:restart`, `nav:exit`, and `yes` or `no` while `asking`. A thing
nearer than the board must win the trigger. Hands-on steps leave the buttons out, unless `pressInVr` is set. The boards do not follow
the head. Place them again when the child has turned away for about a second.

### 4. Run the 30% test

Under `navigator.webdriver` only, put `work`, `pixi` and `settled` on `window.lessonTest`, as told at the top of
`tests/e2e/lessonLayoutChecks.ts`. Then call `checkMoment(page, name)` at every step, result and hint, for every size in `SIZES`.
`tests/e2e/light-and-mirrors-layout.spec.ts` shows how. It also tests that things can be dragged where they are seen. Run it with no sound:

```sh
LESSON_SHOTS=some-folder npx playwright test tests/e2e/<chapter>-layout.spec.ts
```

Look at the pictures too. The test cannot tell whether a step is clear to a child.
