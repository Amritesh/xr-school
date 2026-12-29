# Light and Mirrors Headset Trial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable trial of two stops (the lake and the blind bend) that the owner can try on a Quest before the other five stops are built.

**Architecture:** A pure optics module decides where light goes. A scene module draws it on one baked, unlit world. A small viewer hosts both in the shared lesson shell at `/labs/light-and-mirrors`. The other five stops, quiz, voice and registration get their own plan after the trial passes.

**Tech Stack:** Next.js 15, React, three.js 0.170 (WebXR), Blender 5.2 for models, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-light-and-mirrors-chapter-design.md` (section 9, step 1)

## Global Constraints

- Quest Baseline: 72 FPS, at most 120 draw calls, at most 250,000 visible triangles; aim for 100 and 200,000. No post-processing.
- No stop draws the scene a second time per frame. One cube capture on arrival is allowed.
- The child stands on grass at the bend; the sun disc is never drawn.
- No sound at all in the trial: captions only, no browser speech.
- Pixi is the only host. Beams use `sci-light` `#FFF4D6`, halo `#FFD36B`.
- Not listed in the catalogue, search or curriculum. Nothing is committed or pushed until the owner asks (this replaces the usual commit step).
- World axes: Blender (x, y, z) becomes three.js (x, z, -y). Ground at the stops is 1.2 m above the water.

## Review Focus

1. A handle dragged off its track, or a ray that misses the plane: it stays at its last valid setting, never NaN (Task 1, Task 3).
2. The child leaves VR in the middle of a drag: the handle is let go (Task 3).
3. A model fails to load: the lesson still opens with plain shapes and a message (Task 3).
4. Restart after both stops: float, mirror and progress all return to the start (Task 3).
5. A tall or crouching child: the "bus is visible" check uses the real eye position, so it matches what they see (Task 1).

**As built (2026-12-23), where it differs from the text below:** the boat and jetty share one node, `LakeProps`; the float's track is 0.2 to 0.9; the road mirror stands 4 m nearer the child than in the approved picture; the wheel leans back 45 degrees and can be held in the hand; the ambulance is left out of this trial. `tests/e2e/fakeHeadset.ts` runs the VR code without a headset. Results: `docs/releases/light-headset-trial.md`.

**Later the same day:** the owner said to go on, and the trial files (`lightTrial*`) were replaced by the whole chapter: `docs/releases/light-chapter.md`.

---

### Task 1: Optics and lesson rules

**Files:** Create `apps/web/lib/optics/rays.ts`, `apps/web/lib/lightTrialLesson.ts`. Test `tests/unit/light-optics.test.ts`, `tests/unit/light-trial-lesson.test.ts`.

**Interfaces, produces:**

- `type Vec3 = readonly [number, number, number]`
- `reflect(direction: Vec3, normal: Vec3): Vec3`
- `bounce(source: Vec3, eye: Vec3, t: number): { hit: Vec3; end: Vec3; miss: number; angleIn: number; angleOut: number }`. The float is at share `t` of the way from source to eye over water at y = 0. `miss` is ray height minus eye height at the eye.
- `bouncePoint(source: Vec3, eye: Vec3): number`, the right `t`.
- `convexShows(eye: Vec3, mirror: Vec3, yaw: number, target: Vec3, cap: { curvature: number; radius: number }): boolean`
- `mirrorYawFor(eye: Vec3, mirror: Vec3, target: Vec3): number`
- `LightTrialState`, `createLightTrialState()`, `reduceLightTrial(state, action)`, `lightTrialPrompt(state)`. Stages `lake`, `bend`, `done`. Actions `guess-bounce`, `move-float`, `release-float`, `turn-road-mirror`, `release-mirror`, `cross-or-wait`, `show-me`, `continue`, `back`, `restart`.

- [x] Write failing tests: angles equal to 1e-9 for t from 0.1 to 0.9; `miss` is 0 at `bouncePoint`, above 0 nearer the source, below 0 nearer the eye; non-finite input throws `RangeError`; the bus is not shown at the start yaw or the rock yaw, and is shown at the right yaw; continuing without evidence changes nothing; crossing gives an `error` notice; two misses offer Show me; restart equals a new state.
- [ ] Run `npx vitest run tests/unit/light-optics.test.ts tests/unit/light-trial-lesson.test.ts`, expect failure (modules missing). *Not done: tests and code were written together, here and in Task 3.*
- [x] Implement, run again, expect all to pass.

### Task 2: Headset-ready world

**Files:** Modify `scripts/blender/build_light_world.py` (a `--kit` low-detail switch). Create `scripts/blender/export_light_world_kit.py`, `scripts/blender/build-light-world-kit.sh`. Output `apps/web/public/models/light-and-mirrors/*.glb`. Test `tests/unit/light-world-models.test.ts`.

**Interfaces, produces:** `light-world.glb` with one mesh each for `World_Near` (ground, road, rocks, stall, grass), `World_Far` (far shore, village, ridges, clouds; also drawn flipped as the lake's reflection), `Boat`, `Bus`. Lighting and sun shadows are baked into vertex colours (`COLOR_0`), material `MAT_VC_Baked`, no textures.

- [x] Write a failing model test: the four nodes exist, all have `COLOR_0`, and total triangles with `World_Far` and `Boat` counted twice are at most 200,000.
- [x] Build the kit with the script, compress with `scripts/optimize-model.mjs`, run the test, expect it to pass.

### Task 3: The two stops

**Files:** Create `apps/web/lib/optics/lightBeam.ts`, `apps/web/lib/optics/mirrorEffects.ts`, `apps/web/lib/lightTrialScene.ts`, `apps/web/lib/lightTrialHandles.ts`, `apps/web/components/simulations/LightTrialViewer.tsx`, `apps/web/app/labs/light-and-mirrors/page.tsx`. Test `tests/unit/light-trial-scene.test.ts`.

**Interfaces, produces:**

- `createLightBeam(): { object; setPath(points: Vec3[]); dispose() }`
- `createLakeReflection(parts: Object3D[]): { object; dispose() }`, `createWaterMaterial()`, `createConvexMirror({ curvature, radius }): { object; capture(renderer, scene); dispose() }`
- `floatShareFromRay(ray, source, eye): number | null`, `wheelAngleFromRay(ray, centre): number | null`
- `createLightTrialScene(scene, assets, options): Promise<LightTrialScene>` with `apply(state, eye)`, `update(dt, viewer)`, `spotFor(stage)`, `focusFor(stage)`, `handles`, `reset()`, `dispose()`.

- [x] Write failing tests: a ray parallel to the plane returns null; a ray past either end is clamped to 0.1 to 0.9; the flipped copy of a point at height h is at -h; a failed model load still gives both stops with a diagnostic; `reset()` returns both handles to the start; `dispose()` empties the scene.
- [x] Implement the scene, then the viewer: grab or point and drag on Quest, drag with a mouse or finger, arrow keys, and buttons in the tray. A session end releases the handle.
- [x] The VR panel's small top line shows the live frame rate, so the owner can read it out.
- [x] Run the tests and `npm --workspace apps/web run type-check`, expect both to pass.

### Task 4: Browser check and headset steps

**Files:** Create `tests/e2e/light-trial.spec.ts`, `docs/releases/light-headset-trial.md`.

- [x] Browser test: open the page, finish both stops with the buttons, drag the float once with the mouse, see the red message for "cross", restart, no page errors, and `data-render-draw-calls` at most 120 and `data-render-triangles` at most 250,000 at each stop.
- [x] Run on a free port with `XR_BASE_URL`, expect it to pass. Look at a screenshot of each state against the approved stills.
- [x] Write the one-page Quest steps: how to open it, what to try, what to report (frame rate, depth, comfort, reach).
