# Combustion and Flame — FX and XR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the six-station Blender lab into a playable, Quest-ready web XR lesson, "The Mystery of the Dancing Flame", with runtime flames, light particle effects, sound cues, narration and a short quiz.

**Architecture:** Same shape as the force lab (`forceLabLesson.ts` / `forceLabScene.ts` / `ForceMotionViewer.tsx`):
- A pure reducer holds all lesson state.
- A scene module turns that state into Three.js objects. It loads GLBs exported from the master `.blend`.
- A viewer wires the shared runtime, HUD, interaction system, VR rig and narration.
- Flames are not exported meshes. They are rebuilt at runtime from the same teardrop profile as the Blender asset, with one shader and `InstancedMesh` per (variant, zone). That lets the fire triangle fade them, lets the cutaway highlight them, and keeps draw calls flat.
- Particles are one pooled `THREE.Points` system.
- Sounds are synthesised with Web Audio, so there are no audio licences.

**Tech Stack:** TypeScript, React, Three.js (WebXR), Vitest, Playwright, Blender 5.2 headless + `scripts/optimize-model.mjs` (meshopt), edge-tts via `npm run narration:author`.

**Spec:** `docs/superpowers/specs/2026-12-02-combustion-and-flame-brief.md` (brief text) and `docs/releases/combustion-flame-blender-scene.md` (what the Blender scene contains, its collection and object names).

## Global Constraints

- Route slug: `c8-ch06-a01-combustion-and-ignition-temperature` (existing catalog entry, topic "Combustion and Flame"). Viewer key: `combustion-lab`. Experience id: `experience-combustion-lab`.
- Quest budget for every scene while running: ≤ 120 draw calls, ≤ 250,000 triangles (`QUEST_BASELINE` in `apps/web/lib/world-builder/renderBudget.ts`). Total GLB triangles in `SOURCES.json` ≤ 150,000.
- Learner stays in one place: spawn at Three.js (0, 0, 1.8) facing −Z (Blender (0, −1.8) facing +Y). Station turns use the existing `createGuidedCamera` / VR spots. No continuous locomotion; `boundedTeleport` only, inside the room.
- No time pressure, no scoring beyond the quiz, every scene has **Reset** and **Show me**.
- Fire is always simulated and enclosed. Children never ignite, handle fuel or fight fire. The extinguisher is never something the learner uses.
- Scientific wording, verbatim from the brief, wherever the lesson states it:
  - Inner zone: "dark", "unburnt wax vapour", "coolest". Middle: "luminous yellow", "glowing soot". Outer: "non-luminous", "more oxygen", "generally the hottest".
  - Complete combustion of a hydrocarbon → "carbon dioxide and water". Incomplete → "carbon monoxide and/or soot". "Carbon monoxide is poisonous and cannot be seen or smelled."
  - Never claim blue colour alone proves complete combustion. Never claim every combustion has a visible flame.
- Narration: the six scene lines are the brief's text, word for word (Task 7 lists them).
- No canvas-texture text sprites (they render black through the presentation pipeline, see `docs/releases/force-motion-claude.md`). Labels are text meshes baked in Blender.
- Flashing: nothing pulses faster than 1 Hz (alarm beacon included). The alarm sound peak is ≤ −12 dBFS (gain ≤ 0.25).
- `prefers-reduced-motion`: no particles, flame sway amplitude × 0.3, camera moves without animation.
- Every GLB has a `SOURCES.json` record (licence ∈ `CC0-1.0`, `XR-School-original`). Poly Haven assets: author and URL from `tmp/combustion-lab/sources/SOURCES.json`.

## Review Focus

1. **Token removed again mid-fade, or Reset pressed during the fade-out.** The flame must end in the state the reducer says, with no stuck half-bright flame. Pinned in Task 4: `flame settles to reducer state after interrupted fades`.
2. **VR session ends while a token is held.** The token must return to its slot (if not yet past the removal distance) or to its tray. It must never float in mid-air. Pinned in Task 6: `drops a held token back into a valid place when the grab is cancelled`.
3. **Back/Continue while particles or the alarm are running.** Leaving a scene stops its emitters and sounds. Pinned in Task 6: `leaving a scene stops its emitters and alarm`.
4. **Seated learner.** Every interactive target sits between 0.7 m and 1.5 m above the floor and within 1.2 m horizontally of that scene's VR spot. Pinned in Task 6: `every target is within seated reach of its VR spot`.
5. **Wrong answers repeated.** Wrong choices in zones, types, uses, safety and quiz only give the hint. They never lock the scene, and the right answer still completes it. Pinned in Task 1: `wrong answers never block completion`.

---

## File map

| File | Responsibility |
| --- | --- |
| `apps/web/lib/combustionLabLesson.ts` (create) | Pure reducer, scene ids, actions, prompts, quiz, show-me scripts |
| `apps/web/lib/combustionFlame.ts` (create) | Flame profile, geometry, shader, instanced flame field with per-instance intensity |
| `apps/web/lib/combustionParticles.ts` (create) | Pooled particle emitters (soot, steam, smoke wisp, air inflow, embers) |
| `apps/web/lib/combustionLabSounds.ts` (create) | `soundsFor(before, after)` plus Web Audio synth cues and the burner hum or alarm loops |
| `apps/web/lib/combustionLabScene.ts` (create) | Loads GLBs, places flames/particles, `apply(state)`, `update(dt)`, targets, foci, VR spots |
| `apps/web/components/simulations/CombustionLabViewer.tsx` (create) | React viewer: runtime, HUD, interaction, VR grab, action tray, narration, render stats |
| `scripts/blender/export_combustion_kit.py` + `build-combustion-kit.sh` (create) | Decimate, merge, name and export station GLBs from the master `.blend` |
| `apps/web/public/models/combustion-lab/*.glb` + `SOURCES.json` (create) | Exported kit |
| `packages/simulation-content/src/modules.ts`, `src/implemented/existing.ts`, `apps/web/lib/simulations/viewerRegistry.ts`, `apps/web/app/simulations/c8-ch06-a01-combustion-and-ignition-temperature/page.tsx`, `apps/web/app/page.tsx`, `tests/unit/simulation-viewer-registry.test.ts` (modify/create) | Registration, following every place `force-motion` / `FORCE_MOTION_MODULE` appears |
| `tests/unit/combustion-lab-*.test.ts`, `tests/e2e/combustion-lab.spec.ts` (create) | Tests |

---

### Task 1: Lesson reducer

**Files:**
- Create: `apps/web/lib/combustionLabLesson.ts`
- Test: `tests/unit/combustion-lab-lesson.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const COMBUSTION_SCENES = ['intro', 'triangle', 'zones', 'types', 'uses', 'safety', 'quiz'] as const;
  export type CombustionSceneId = (typeof COMBUSTION_SCENES)[number];
  export type IntroTarget = 'wax' | 'air' | 'flame';          // fuel, oxygen, heat
  export type Token = 'fuel' | 'oxygen' | 'heat';
  export type Zone = 'inner' | 'middle' | 'outer';
  export type Display = 'blue' | 'yellow';
  export type Use = 'cooking' | 'transport' | 'heating' | 'electricity';
  export type CombustionAction =
    | { type: 'continue' } | { type: 'back' } | { type: 'reset-scene' }
    | { type: 'select-intro'; target: IntroTarget }
    | { type: 'remove-token'; token: Token } | { type: 'restore-tokens' }
    | { type: 'inspect-zone'; zone: Zone } | { type: 'answer-zone'; question: 'hottest' | 'luminous'; zone: Zone }
    | { type: 'choose-complete'; display: Display } | { type: 'reveal-products' }
    | { type: 'select-use'; use: Use } | { type: 'match-use'; use: Use; purpose: Use }
    | { type: 'safety-choice'; scenario: number; option: number }
    | { type: 'answer'; option: number };
  export interface CombustionState {
    readonly scene: CombustionSceneId;
    // one readonly sub-state per scene; the two fields other modules read are:
    readonly safety: { current: number; answered: readonly boolean[] }; // current = index into SAFETY_SCENARIOS
    readonly uses: { selected: readonly Use[]; matched: readonly Use[]; last: Use | null };
    readonly feedback: string | null;
  }
  export function createCombustionState(): CombustionState;
  export function reduceCombustion(state: CombustionState, action: CombustionAction): CombustionState;
  export function combustionCanContinue(state: CombustionState): boolean;
  export function combustionPrompt(state: CombustionState): string;
  export function flameBurning(state: CombustionState): boolean;   // triangle: all three tokens present
  export function showMeScript(state: CombustionState): CombustionAction[]; // the actions "Show me" plays, in order
  export const SAFETY_SCENARIOS: readonly { prompt: string; options: readonly string[]; correct: number; hint: string }[];
  export const QUIZ: readonly { question: string; options: readonly string[]; correct: number; hint: string }[];
  ```

**Rules the tests pin:**
- intro: complete when `wax`, `air` and `flame` have all been selected (any order). The prompt names what is still missing ("Find the fuel", "…the oxygen", "…the heat").
- triangle: tokens start present. `remove-token` removes that token (removing an absent token is a no-op). `restore-tokens` puts all back. Complete when each token has been removed at least once **and** tokens were restored after the last removal. While one token is out, removing another is allowed and the flame stays out.
- zones: complete when all three zones are inspected, `answer-zone hottest` = `outer` and `answer-zone luminous` = `middle`. A wrong answer sets the hint feedback and changes nothing else.
- types: `choose-complete blue` is correct. Its feedback must mention the air holes or oxygen supply, never "because it is blue". `reveal-products` is allowed only after the correct choice. Complete after both.
- uses: complete when all four uses have been selected and each matched to itself (`match-use use === purpose`).
- safety: three scenarios, complete when all three are answered correctly. The correct options are always the move-away / alert-adult / evacuate / call-emergency choice.
- quiz: the brief's five assessment questions, in order. A wrong answer gives the hint. Complete after all five are correct.
- `back` and `continue` move between scenes. `continue` works only when `combustionCanContinue`. `reset-scene` restores only the current scene's sub-state.

**Copy (exact):**
```ts
export const SAFETY_SCENARIOS = [
  { prompt: 'You see smoke coming from a dustbin in your classroom.',
    options: ['Try to put it out yourself', 'Move away and tell an adult', 'Keep working and ignore it'], correct: 1,
    hint: 'Do not fight a fire yourself. Move away and tell an adult straight away.' },
  { prompt: 'The fire alarm is ringing.',
    options: ['Go back for your school bag', 'Hide under your desk', 'Walk calmly to the exit with your class'], correct: 2,
    hint: 'Leave your things. Follow your teacher and the exit signs.' },
  // Scenario index 1 is "the alarm scenario" for loopsFor and the beacon in Tasks 3 and 5.
  { prompt: 'A fire is growing and there is no adult nearby.',
    options: ['Get to a safe place and call emergency services', 'Throw water on it', 'Open the windows wide'], correct: 0,
    hint: 'Your safety comes first. Get away from the fire, then call for help.' },
] as const;
export const QUIZ = [
  { question: 'What are the three parts of the fire triangle?',
    options: ['Fuel, oxygen and heat', 'Wood, water and smoke', 'Light, heat and ash'], correct: 0,
    hint: 'Think of the three tokens you removed.' },
  { question: 'Which candle flame zone is generally the hottest?',
    options: ['Inner dark zone', 'Middle luminous zone', 'Outer non-luminous zone'], correct: 2,
    hint: 'The outer zone gets the most oxygen.' },
  { question: 'Which zone appears bright yellow and luminous?',
    options: ['Inner zone', 'Middle zone', 'Outer zone'], correct: 1,
    hint: 'Glowing soot particles make it bright.' },
  { question: 'What can incomplete combustion produce that is dangerous?',
    options: ['Carbon monoxide', 'Oxygen', 'Pure water'], correct: 0,
    hint: 'It is poisonous and cannot be seen or smelled.' },
  { question: 'What should you do when you see an uncontrolled fire?',
    options: ['Fight it with an extinguisher', 'Move away and alert an adult', 'Take a photo first'], correct: 1,
    hint: 'Fire fighting is for trained adults.' },
] as const;
```

- [ ] **Step 1: Write the failing tests.** In `tests/unit/combustion-lab-lesson.test.ts`, structured like `tests/unit/force-lab-lesson.test.ts`, write one `it` per bullet above, plus these:
  - `wrong answers never block completion`: for zones, types, uses, safety and quiz, dispatch every wrong option twice and then the right one, and expect `combustionCanContinue` to be true.
  - `show me completes every scene`: for each scene before `quiz`, reducing `showMeScript(state)` from a fresh scene state yields `combustionCanContinue === true`.
  - `types feedback never credits colour alone`: after `choose-complete blue`, `feedback` contains neither "because it is blue" nor "blue means", and contains "oxygen" or "air".
- [ ] **Step 2: Run `npx vitest run tests/unit/combustion-lab-lesson.test.ts`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement `combustionLabLesson.ts`** with the interfaces and copy above. State is readonly sub-objects per scene, like `ForceLabState`.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combustion): lesson reducer for six stations and quiz` (add the brief spec file in the same commit).

---

### Task 2: Runtime flame

**Files:**
- Create: `apps/web/lib/combustionFlame.ts`
- Test: `tests/unit/combustion-flame.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FlameVariant = 'candle' | 'gas' | 'sooty' | 'green' | 'yellow';
  export function flameProfile(t: number, peak?: number, sharp?: number): number; // same maths as build_combustion_lab.py flame_profile
  export function createFlameGeometry(height: number, radius: number, z0: number, peak: number, sharp: number, segments?: number, rings?: number): THREE.BufferGeometry; // Y up
  export interface FlameHandle { id: number; setIntensity(target: number, seconds?: number): void; intensity(): number; }
  export interface FlameField {
    object: THREE.Group;                              // add to scene once
    add(variant: FlameVariant, position: THREE.Vector3, scale?: number): FlameHandle;
    update(dt: number): void;                         // advances time, sway and intensity fades
    setReducedMotion(on: boolean): void;
    dispose(): void;
  }
  export function createFlameField(options?: { reducedMotion?: boolean }): FlameField;
  ```
- Zone specs: copy the Blender `library_flame` calls, converting Z up to Y up:
  - candle (height 0.034): outer h×1.08, r 0.0085, z0 −0.006, peak 0.30, sharp 0.55 / luminous h×0.95, r 0.0072, z0 −0.001, peak 0.36, sharp 0.6 / inner h×0.34, r 0.0036, z0 −0.004, peak 0.45, sharp 0.7.
  - gas (0.07): outer r 0.012 peak 0.32 sharp 0.5 / inner cone h×0.45, r 0.0075 peak 0.18 sharp 0.45.
  - sooty (0.12): body r 0.022 peak 0.34 sharp 0.75 / base h×0.3, r 0.019 peak 0.4 sharp 0.6.
  - green and yellow: as in the script.
  - Colours: the hex values of the matching `flame_material` calls.
- Shader: one `ShaderMaterial` per (variant, zone). Uniforms: `uTime`, `uBase`/`uMid`/`uTip`, `uAlpha`, `uRim`, `uSoft`, `uSway`. Settings: `transparent`, `depthWrite: false`, additive blending for luminous zones and normal blending for the inner dark zone. Sway happens in the vertex shader (sin-based, amplitude ∝ height²). Per-instance intensity comes from an `InstancedBufferAttribute('aIntensity')`. Intensity 0 must hide the instance (scale to 0 in the vertex shader).
- One `InstancedMesh` per (variant, zone), created on first `add`, capacity 32. This keeps the stove's 14 tongues at 2 draw calls.

- [ ] **Step 1: Write the failing tests:**
  - `flameProfile matches the Blender script`: `flameProfile(0) === 0`, `flameProfile(1) === 0`. Max over t ∈ [0,1] is at t within 0.25–0.45 for `peak = 0.38`. Plus these spot values, computed from the Python formula and pasted in at 1e-6 precision: `flameProfile(0.2, 0.38, 0.55)` and `flameProfile(0.6, 0.38, 0.55)`.
  - `geometry is a tapered teardrop, not a cone`: the radius at the widest ring > the radius at 10% height × 1.3, and the radius at 90% height < 0.5 × max.
  - `intensity fades over the given time and settles exactly`: `setIntensity(0, 0.6)`, then `update(0.3)` gives an intensity in (0.3, 0.7). `update(0.4)` gives `0`.
  - `flame settles to reducer state after interrupted fades`: `setIntensity(0, 0.6)`, `update(0.2)`, `setIntensity(1, 0.6)`, `update(1)` gives `1`. Then `setIntensity(0, 0.6)`, `setIntensity(0, 0.6)` again, `update(1)` gives `0`.
  - `fourteen gas flames cost two draw calls`: after 14 × `add('gas', …)`, `object.children.length === 2`.
  - `reduced motion lowers sway`: the `uSway` uniform is 0.3× the default after `setReducedMotion(true)`.
- [ ] **Step 2: Run `npx vitest run tests/unit/combustion-flame.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `combustionFlame.ts`.** Intensity fades are linear. `setIntensity` while fading restarts from the current value.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combustion): instanced runtime flame matching the Blender asset`.

---

### Task 3: Particles and sound cues

**Files:**
- Create: `apps/web/lib/combustionParticles.ts`, `apps/web/lib/combustionLabSounds.ts`
- Test: `tests/unit/combustion-particles.test.ts`, `tests/unit/combustion-lab-sounds.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type EmitterKind = 'soot' | 'steam' | 'wisp' | 'air' | 'ember';
  export interface EmitterConfig { kind: EmitterKind; origin: THREE.Vector3; rate: number; bounds?: THREE.Box3; direction?: THREE.Vector3 }
  export interface ParticleSystem {
    object: THREE.Points;
    addEmitter(id: string, config: EmitterConfig): void;
    setActive(id: string, active: boolean): void;   // inactive emitters stop spawning; live particles finish
    burst(id: string, count: number): void;         // e.g. smoke wisp when a flame goes out
    update(dt: number): void;
    liveCount(): number;
    dispose(): void;
  }
  export const PARTICLE_POOL = 600;
  export function createParticleSystem(options: { reducedMotion: boolean }): ParticleSystem;

  export type CombustionSound = 'select' | 'token' | 'flame-off' | 'flame-on' | 'magnify' | 'reveal' | 'correct' | 'hint' | 'stage';
  export type CombustionLoop = 'room' | 'candle' | 'burner' | 'kitchen' | 'engine' | 'power' | 'alarm';
  export function soundsFor(before: CombustionState, after: CombustionState): CombustionSound[];
  export function loopsFor(state: CombustionState): CombustionLoop[];
  export function createCombustionAudio(): { play(s: CombustionSound): void; setLoops(l: CombustionLoop[]): void; dispose(): void };
  ```
- Per-kind behaviour:
  - `soot`: dark, rises 0.15 m/s, life 1.6 s.
  - `steam`: white, rises 0.25 m/s, grows, life 2.5 s.
  - `wisp`: grey, burst only, life 1.2 s.
  - `air`: pale cyan, moves along `direction` 0.2 m/s, life 1.5 s.
  - `ember`: orange, rare (rate ≤ 0.5/s), life 0.8 s.
- Particles never leave `bounds` when given (clamp position, kill on top-face contact). This keeps soot inside the sealed cylinder.
- Loops by scene:
  - always `room`;
  - intro and zones add `candle`;
  - types adds `burner`;
  - uses adds `kitchen`, `engine` or `power` only for the exhibit the learner selected last;
  - safety adds `alarm` only while a safety scenario mentioning the alarm is the current one.
  - Alarm: two-tone, gain ≤ 0.25, tone period ≥ 1 s.

- [ ] **Step 1: Write the failing tests:**
  - `pool never exceeds 600` (5 emitters at rate 100 for 20 s).
  - `soot stays inside its bounds` (every live particle is inside the box after 10 s).
  - `inactive emitters drain to zero`.
  - `reduced motion spawns nothing`.
  - `soundsFor`: token removal gives `['token', 'flame-off']`. Restore gives `['token', 'flame-on']`. A correct zone answer gives `['correct']`. A wrong answer gives `['hint']`. A scene change gives `['stage']`.
  - `loopsFor`: covers each scene, and the alarm loop appears only in safety.
- [ ] **Step 2: Run both test files.** Expected: FAIL.
- [ ] **Step 3: Implement both modules.**
  - Particles: one `BufferGeometry` with position/size/alpha attributes; a small `ShaderMaterial` with round, soft points and per-kind colour; `depthWrite: false`.
  - Audio: mirror `createRainwaterAudio` in `apps/web/lib/rainwaterSounds.ts`. Synthesise with oscillators and filtered noise, with no files.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combustion): pooled particles and synthesised sound cues`.

---

### Task 4: Export the station kit from Blender

**Files:**
- Create: `scripts/blender/export_combustion_kit.py`, `scripts/blender/build-combustion-kit.sh`
- Modify: `scripts/blender/build_combustion_lab.py` (only if a node name below is missing)
- Create: `apps/web/public/models/combustion-lab/{lab-room,s1-bench,s2-triangle,s3-zones,s4-types,s5-uses,s6-safety}.glb`, `SOURCES.json`
- Test: `tests/unit/combustion-lab-models.test.ts`

**Interfaces:**
- Consumes: `tmp/combustion-lab/combustion_lab.blend` (from `build-combustion-lab.sh`).
- Produces: GLBs, Y up, metres, with these **node names kept as separate nodes** (the scene module looks them up):
  - `s1-bench`: `S1_Wax`, `S1_AirVents`, `S1_FlameAnchor`, `S1_TubeFlameAnchor0..2`, `S1_SpiritFlameAnchor`.
  - `s2-triangle`: `S2_Token_Heat`, `S2_Token_Oxygen`, `S2_Token_Fuel`, `S2_TokenTray`, `S2_CentreFlameAnchor`, `S2_ResetButton`.
  - `s3-zones`: `S3_Zone_Outer`, `S3_Zone_Luminous`, `S3_Zone_InnerDark` (with caps merged in), `S3_Label0..2`.
  - `s4-types`: `S4_Display0`, `S4_Display1`, `S4_FlameAnchor0..1`, `S4_Card0..1`, `S4_COWarning`, `S4_SootBounds` (empty whose scale is the soot box).
  - `s5-uses`: `S5_Cooking`, `S5_Transport`, `S5_Heating`, `S5_Electricity`, `S5_StoveFlameAnchor`, `S5_BoilerFlameAnchor`, `S5_SteamAnchor0..1`, `S5_Arrow_<Use>` (energy arrows, hidden until selected).
  - `s6-safety`: `S6_Choice0..2`, `S6_TrainingFlameAnchor`, `S6_AlarmBeacon`, `S6_ExitSign`.
- Rules the export applies:
  1. Delete the Blender flame instances and glow lights. Leave an empty `<...>FlameAnchor` at each flame base.
  2. Hide the `LIB_FlameAssets` collection.
  3. Decimate Poly Haven meshes to these triangle caps: plants 6k each, books 4k per set, chemistry set 12k total, everything else ≤ 3k each.
  4. Join meshes by material inside each station, except the named nodes above.
  5. Convert text curves to mesh.
  6. Glass: export `alphaMode BLEND`, opacity 0.12, no transmission.
- `build-combustion-kit.sh` runs Blender, then `scripts/optimize-model.mjs` for each GLB with `--group combustion-lab`, source = the Blender script or the Poly Haven URL, and licence `XR-School-original` (custom) or `CC0-1.0` (mixed files list each Poly Haven author in `author`).

- [ ] **Step 1: Write the failing test.** Copy `tests/unit/force-lab-models.test.ts` with `GROUP = .../combustion-lab` and a triangle cap of `150_000`. Add `required nodes exist`, which parses each GLB's JSON chunk (bytes 20…20+chunkLength) and checks every node name listed above.
- [ ] **Step 2: Run `npx vitest run tests/unit/combustion-lab-models.test.ts`.** Expected: FAIL (no files).
- [ ] **Step 3: Implement the export script and wrapper, then run `BLENDER="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" sh scripts/blender/build-combustion-kit.sh`.**
- [ ] **Step 4: Run the test again.** Expected: PASS. Note the per-file triangle counts in the commit message.
- [ ] **Step 5: Commit** `feat(combustion): export Quest-budget station kit with licence register`.

---

### Task 5: Scene module

**Files:**
- Create: `apps/web/lib/combustionLabScene.ts`
- Test: `tests/unit/combustion-lab-scene.test.ts`

**Interfaces:**
- Consumes: Task 1 state and actions, `createFlameField` (Task 2), `createParticleSystem` (Task 3), the Task 4 node names, `GlbAssetLoader` / `disposeObjectTree` (`apps/web/lib/world-builder/glbAssets.ts`), `createStylizedLighting` (as `forceLabScene.ts` uses it).
- Produces:
  ```ts
  export type CombustionTargetId =
    | `intro-${IntroTarget}` | `token-${Token}` | 'triangle-reset' | `zone-${Zone}`
    | `display-${Display}` | 'products' | `use-${Use}` | `safety-${number}`;
  export async function createCombustionLabScene(scene: THREE.Scene, assets: GlbAssetLoader, opts: {
    reducedMotion: boolean; onEvent: (a: CombustionAction) => void; onDiagnostic?: (m: string) => void;
  }): Promise<{
    apply(state: CombustionState): void;         // visibility, flame intensities, highlights, emitters
    update(dt: number): void;
    targets: Record<CombustionTargetId, THREE.Object3D>;
    tokenSlot(token: Token): THREE.Vector3;       // world position of the token's slot
    tokenTray(token: Token): THREE.Vector3;       // where a removed token rests
    REMOVE_DISTANCE: number;                      // 0.25 m: farther than this from the slot counts as removed
    focusFor(scene: CombustionSceneId): { position: THREE.Vector3; target: THREE.Vector3 };
    vrSpotFor(scene: CombustionSceneId): THREE.Vector3;
    flameIntensity(where: 'triangle' | 'intro' | 'display-blue' | 'display-yellow'): number;
    emitterActive(id: string): boolean;
    dispose(): void;
  }>;
  ```
- What `apply` drives:
  - **intro:** selected targets get a persistent highlight. The `air` emitter at the lid vents is active.
  - **triangle:** the centre flame goes to intensity 1 when `flameBurning(state)`, otherwise 0 over 0.6 s, plus a wisp `burst(…, 12)` at the moment it goes out. Removed tokens sit on the tray.
  - **zones:** inspected zones get emissive ×1.6 and their label is shown. Labels start hidden.
  - **types:** both flames burn. Soot is active in display 1, clamped to `S4_SootBounds`. Cards and the CO warning show only after `reveal-products`.
  - **uses:** the selected exhibit's energy arrow is visible and its UV scrolls. Steam is always on at the power station. Stove and boiler flames always burn.
  - **safety:** the training flame burns. The beacon pulses at 0.8 Hz only while scenario 1 (the alarm) is current.
  - **Every scene:** emitters belonging to other scenes are set inactive.

- [ ] **Step 1: Write the failing tests** with the `fallbackOnly` loader pattern from `tests/unit/force-lab-scene.test.ts`. Fallbacks must create the named targets so tests run offline. Tests:
  - `removing any one token puts the triangle flame out, restoring relights it` (for each token, `apply`, `update(1)`, then check `flameIntensity('triangle')` is 0 or 1).
  - `labels appear only for inspected zones`.
  - `soot never leaves the sealed display` (10 s of `update`).
  - `product cards hidden until revealed`.
  - `leaving a scene stops its emitters and alarm` (types → uses: `emitterActive('soot') === false`; safety scenario 1 → back: beacon intensity 0).
  - `every target is within seated reach of its VR spot`: for each scene's targets, `0.7 ≤ y ≤ 1.5` and horizontal distance to `vrSpotFor(scene)` ≤ 1.2.
  - `whole lab stays inside the Quest budget`: render the scene once with a `THREE.WebGLRenderer` stub is not possible in Node, so assert the **triangle sum of all meshes in `scene` (including instanced flames × count) ≤ 250,000** and the **visible mesh and points object count ≤ 120**.
- [ ] **Step 2: Run `npx vitest run tests/unit/combustion-lab-scene.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `combustionLabScene.ts`.** Blender coordinates map to Three.js as x → x, z → y, y → −z. Use the same foci and VR spots as the Blender cameras `CAM_S1`…`CAM_S6`, converted.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combustion): scene module driving flames, particles and station state`.

---

### Task 6: Viewer, VR input and registration

**Files:**
- Create: `apps/web/components/simulations/CombustionLabViewer.tsx`, `apps/web/app/simulations/c8-ch06-a01-combustion-and-ignition-temperature/page.tsx`
- Modify: `packages/simulation-content/src/modules.ts` (add `COMBUSTION_LAB_MODULE`), `packages/simulation-content/src/implemented/existing.ts` (`createExistingDefinition(COMBUSTION_LAB_MODULE, { experienceId: 'experience-combustion-lab', gradeTone: 'class6To8', stages: combustionStages })`), `apps/web/lib/simulations/viewerRegistry.ts`, `apps/web/app/page.tsx`, `tests/unit/simulation-viewer-registry.test.ts`
- Test: `tests/unit/combustion-lab-viewer-input.test.ts`

**Interfaces:**
- Consumes: everything above. Shared pieces exactly as `ForceMotionViewer.tsx` uses them: `createWebSimulationRuntime`, `createVrPlayerRig`, `createGlbAssetLoader`, `createGuidedCamera`, `createVrHudPanel`, `createInteractionSystem`, `createVrLocomotion`, `publishRenderStats`, `playNarration`.
- Produces: `export default function CombustionLabViewer()` with `data-testid="combustion-lab"`, `data-ready`, render-stat attributes, `data-scene` and `data-triangle-flame="on" | "off"` (from `flameBurning(state)`), and an action tray `aria-label="Combustion lab actions"`. The tray holds **Reset**, **Show me**, the current choices, and one button per selectable target (fallbacks with the same lesson logic, like the force lab tray).
- Pure helper, exported for the unit test: `export function tokenReleaseResult(distanceFromSlot: number, cancelled: boolean): 'slot' | 'tray'`. Result is `'tray'` when the token is past `REMOVE_DISTANCE` and not cancelled, `'slot'` when cancelled before the threshold. A cancel after crossing the threshold also gives `'tray'` (the removal already happened).

**Input rules:**
- Ray select (desktop pointer and controller trigger) on any registered target dispatches its action. Every target is registered with `highlightColor` for hover.
- Tokens can also be grabbed: on `selectstart` / `squeezestart`, follow the controller or pointer on a plane through the slot. Dispatch `remove-token` once the distance exceeds `REMOVE_DISTANCE`. Release snaps to the tray. Session end or `selectend` without movement uses `tokenReleaseResult(…, true)`.
- **Show me** plays `showMeScript(state)` with 1.2 s between actions (0 s under reduced motion). Any learner input cancels it.
- `gripExits: false` (tokens invite squeezing).
- The module record mirrors `FORCE_MOTION_MODULE`, with brief-derived text:
  - Fields: `viewerKey: 'combustion-lab'`, `subjects: ['chemistry']`, `stages: 7`, `expectedDurationMinutes: 10`, `comfortRiskLevel: 'low'`.
  - `safetyNotes` include: "All fire is simulated and enclosed; learners never ignite, handle fuel or fight fire."
  - The instructor script uses the narration lines.

- [ ] **Step 1: Write the failing tests:**
  - `drops a held token back into a valid place when the grab is cancelled`: `tokenReleaseResult(0.1, true) === 'slot'`, `tokenReleaseResult(0.3, false) === 'tray'`, `tokenReleaseResult(0.3, true) === 'tray'`.
  - In `simulation-viewer-registry.test.ts`, add the `'combustion-lab'` entry (`fileName: "CombustionLabViewer.tsx"`).
- [ ] **Step 2: Run `npx vitest run tests/unit/combustion-lab-viewer-input.test.ts tests/unit/simulation-viewer-registry.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement the viewer and registration.** Find every registration point with `grep -rn "force-motion\|FORCE_MOTION_MODULE" apps/web/lib apps/web/app packages/simulation-content/src tests/unit` and add the matching combustion entry at each.
- [ ] **Step 4: Run `npm run build:packages && npm run test && npm --workspace apps/web run type-check`.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(combustion): playable viewer with VR grab, show me, reset and registration`.

---

### Task 7: Narration

**Files:**
- Modify: `apps/web/components/simulations/CombustionLabViewer.tsx` (`NARRATIONS` + key map)
- Create: `tmp/combustion-lab/narration-manifest.json` (input only), `apps/web/public/narration/<key>.mp3`
- Test: `tests/unit/combustion-lab-narration.test.ts`

**Narration lines (the first six are word for word from the brief; done lines are new):**
1. intro: "Welcome to the combustion lab. This candle is burning because wax provides fuel, oxygen comes from the air, and heat helps the reaction continue. This process is called combustion."
2. triangle: "A fire needs three things: fuel, oxygen and enough heat. These are the three parts of the fire triangle. Remove any one of them, and the fire cannot keep burning."
3. zones: "A candle flame has different zones. The inner dark zone contains unburnt wax vapour. The bright middle zone contains glowing soot particles. The outer zone receives more oxygen and is generally the hottest."
4. types: "When a fuel has enough oxygen, complete combustion can occur. When oxygen is limited, incomplete combustion may produce carbon monoxide or soot. Carbon monoxide is poisonous and cannot be seen or smelled."
5. uses: "Combustion is used in many places. It can cook food, power some engines, provide heat and help generate electricity. It is useful, but it must be controlled safely."
6. safety: "If you see a fire, do not try to fight it. Move away, alert an adult and follow the emergency plan. Never play with matches, lighters or fire."
7. safety-done: "Putting out fires and using extinguishers is a job for trained adults. Your job is to stay safe and get help."
8. quiz: "Let's check what you found out. Choose the best answer."
9. quiz-done: "Well done! You found the fire triangle, explored the zones of a flame, compared complete and incomplete combustion, and learned how to stay safe around fire. Remember, not every kind of combustion makes a visible flame."
10. intro-done … uses-done: one short line each. Each must restate the scene's verified fact and introduce no new claim.

- [ ] **Step 1: Write the failing test.**
  - `brief lines are verbatim`: lines 1–6 equal the brief text exactly. Import `NARRATIONS` from the viewer module, or move them to `combustionLabLesson.ts` as `COMBUSTION_NARRATIONS` if importing the viewer pulls React into the test.
  - `every line has an audio file`: `apps/web/public/narration/${narrationKey(line)}.mp3` exists for each line.
- [ ] **Step 2: Run it.** Expected: FAIL on the audio files.
- [ ] **Step 3: Generate the audio.** Write the manifest as `{ "id": "combustion-lab", "cues": [{ "id": narrationKey(line), "text": line }, …] }`, then run `npm run narration:author -- --manifest tmp/combustion-lab/narration-manifest.json --provider edge-tts --output-dir apps/web/public/narration`.
- [ ] **Step 4: Run the test again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(combustion): narration lines and audio`.

---

### Task 8: Browser acceptance, previews and release notes

**Files:**
- Create: `tests/e2e/combustion-lab.spec.ts`
- Modify: `docs/releases/combustion-flame-blender-scene.md` (rename the section to cover the playable chapter)

- [ ] **Step 1: Write the browser tests,** modelled on `tests/e2e/force-lab.spec.ts` (`ROUTE = '/simulations/c8-ch06-a01-combustion-and-ignition-temperature'`, testid `combustion-lab`):
  - `removes a fire-triangle token with the pointer and the flame goes out`: drag the Fuel token from its slot to the tray at 1280×800, then expect the caption to mention the fire going out and `data-triangle-flame="off"` on the lab element. The viewer publishes that attribute.
  - `can be finished with only a keyboard and reduced motion, inside the budget`: walk all seven scenes using only the action tray. Use **Show me** on intro and triangle, and the explicit choices elsewhere. Run `expectInsideBudget` in every scene.
- [ ] **Step 2: Run `npx playwright test tests/e2e/combustion-lab.spec.ts`.** Expected: PASS. If the budget fails, the per-file triangle counts from Task 4 show which station to decimate further.
- [ ] **Step 3: Add a "Playable chapter" section to the release doc** with the same headings as `docs/releases/force-motion-claude.md`:
  - What the child does (per scene)
  - Rulings (runtime flames instead of exported flames, Web Audio cues, alarm limits)
  - Measured draw calls and triangles per scene from the e2e run
  - Not tested: a Meta Quest headset, children, the science review.
- [ ] **Step 4: Run `npm run verify`.** Expected: PASS.
- [ ] **Step 5: Commit** `test(combustion): browser walkthrough inside the Quest budget; release notes`.

---

## Not in this plan (needs a decision or hardware)

- Testing on a Meta Quest headset and with children: needs the device and a class.
- Subject-expert science review of the on-screen and spoken text: required by the brief before final delivery.
- The other four catalog entries (`c8-ch06-a02` … `a05`) could later deep-link into the matching scene of this lab. That is out of scope here.
