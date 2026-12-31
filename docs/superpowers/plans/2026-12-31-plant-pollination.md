# Plant Pollination Implementation Plan

**Goal:** Build the Plant Pollination chapter in four parts (hello, explain, be the bee, quick notes), 4 to 6 minutes, on a page and in a headset. It was first built with six stops and a mission, about 11 minutes, and was cut on 2026-12-31.

**Architecture:** Blender bakes the garden's sunlight into a light model (`pollination-garden.glb`) and writes every place the lesson needs into `gardenAnchors.json`. Pure rules (`lib/pollen/`) decide what is asked and accepted; the scene only reports what the child did. The shared glass layout, hands, boards and lesson camera are used as they are.

**Tech stack:** Blender 5.2, Three.js, React/Next, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-31-plant-pollination-brief.md` and the approved pictures beside it. Carried out in one session by its author; the owner approved brief and pictures and asked for the build.

## Global constraints

- Under 250,000 triangles and 120 draw calls in both eyes; panels under 30%; the middle stays clear.
- Intro, explain, XR activity, quick notes. Nothing is asked before it was shown. At most 330 spoken words, 10 words a sentence, six science words. Arrow, ring and short pop-up at every hands-on moment.
- No sound while building or testing; nothing recorded until the owner agrees. Nothing committed or pushed until asked.
- The upstream `/simulations/pollination` lesson and the Light and Rainwater chapters are not changed.
- Page address: `/labs/plant-pollination`, not indexed.

## Review focus

- A brush with no pollen touches a stigma: nothing lands, and a hint says where pollen is.
- A child goes back a step: that step, and what it showed, starts clean.
- The tip of the tube is let go half way: a hint says to go on, and it stays where it is.

## Tasks

1. **Headset garden** (`scripts/blender/export_pollination_kit.py`, `build-pollination-kit.sh`, `--kit` in the garden script). Test `tests/unit/pollen-models.test.ts`: every named node is there, at most 200,000 triangles, licence record matches.
2. **Rules and words** (`lib/lesson/lessonRules.ts`: generic steps and reducer; `lib/pollen/pollenLesson.ts`, `pollenView.ts`, `pollenNarration.ts`; `narration/plant-pollination.srt`). Test `tests/unit/pollen-lesson.test.ts`: the whole lesson can be finished, wrong answers never move on, back starts clean, every line is in the script, pop-up at every moment.
3. **Scene** (`lib/pollen/pollenPlaces.ts`, `pollenScene.ts`, `pollenAngles.ts`, `pollenFocus.ts`, `stops/*.ts`). A stop has `enter` and `frame`; the activity also has `tools, guide, press, solve`, as in Light and Mirrors. The four pictures of the notes come from `scripts/make-pollination-notes.mjs`.
4. **Page** (`components/simulations/PlantPollinationViewer.tsx`, `app/labs/plant-pollination/page.tsx`).
5. **Browser checks** (`tests/e2e/plant-pollination*.spec.ts`): each part by buttons, by dragging, in a stand-in headset, and the shared layout checks at every window size.
6. **Look:** compare every step with the approved pictures and fix what is worse.
