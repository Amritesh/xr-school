# Electric Current Chapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a playable Grades 6–7 Electric Current chapter (six stations plus a quiz) in the browser and on Quest.
It is built on the approved Blender scene and GLB kit. Pixi guides the learner, and current is shown as moving
beads that stop together when a circuit opens.

**Architecture:** the chapter copies the Combustion lab's module shape. Each file has an electric-lab
counterpart:

| Combustion lab | Electric lab | Role |
| --- | --- | --- |
| `combustionLabLesson.ts` | `electricLabLesson.ts` | pure reducer |
| `combustionLabScene.ts` | `electricLabScene.ts` | scene adapter |
| `combustionLabInput.ts` | `electricLabInput.ts` | target → action mapping |
| `combustionLabGuide.ts` | `electricLabGuide.ts` | steps, arrow, Show me |
| `combustionLabSounds.ts` | `electricLabSounds.ts` | synthesised cues |
| `CombustionLabViewer.tsx` | `ElectricLabViewer.tsx` | viewer |

All of these use the same shared runtime parts:

- `SimulationExperienceShell` and `SimulationCanvasHost`;
- `createVrHudPanel`, `createVrPlayerRig` and `createVrLocomotion`;
- `createGlbAssetLoader`, `createInteractionSystem` and `renderBudget`;
- `narrationAudio`.

Two new shared pieces are written for reuse:

- `apps/web/lib/circuit/` holds the pure circuit domain and the bead-flow renderer;
- `apps/web/lib/pixi/` holds Pixi.

**Tech Stack:** TypeScript, React (Next.js app router), three.js and WebXR, Vitest, Playwright. The kit export
uses Blender 5.2 Python.

**Spec:** `docs/superpowers/specs/2026-12-08-electric-current-chapter-design.md` (read it first; section numbers
below refer to it). Also read `docs/superpowers/specs/2026-12-08-electric-current-brief.md` and
`docs/releases/electric-current-blender-scene.md`.

## Global Constraints

- **Science:**
  - Conventional current direction everywhere: beads and arrows run from + through the external circuit to −.
  - No numeric current or voltage values anywhere.
  - Brightness and the needle are qualitative only.
- **Safety:**
  - No shock effect, spark, arcing or harsh sound.
  - The socket and damaged cable are never interactable.
  - The safe choice is always a variant of "Stay away and tell an adult".
- **Design language:**
  - Pixi is the only guide; faces are `happy`, `curious` and `careful`.
  - The purple marker ring points at the next target.
  - The HUD is brand purple.
  - Current and light use `sci-energy` `#FFC300`; heat uses `sci-heat` `#FF6B00`.
  - No words in the 3D world.
  - Icons always accompany colour.
- **Budget (Quest Baseline):**
  - 72 FPS, at most 120 draw calls and at most 250,000 visible triangles.
  - The kit is 115 draws, so runtime additions may add at most 5.
  - Beads go in one `InstancedMesh` and arrow cones in one more; halos share one sprite material.
- **Station times:**

  | Station | Target |
  | --- | --- |
  | Current | 60–75 s |
  | Build | 90–120 s |
  | Materials | 90 s |
  | Resistance | 90 s |
  | Uses | 60–90 s |
  | Safety | 60–90 s |
  | Quiz | ~60 s |

  `expectedDurationMinutes: 10`.
- **Gates:** two wrong tries on a step always offer Show me. Unknown actions never advance a stage.
- **Narration:**
  - Speaker `Pixi`, locale `en-IN`.
  - Station openings are the brief's narration text verbatim.
  - Do not run `npm run narration:author`; audio generation needs the owner's approval. Captions and
    `browserTts` are the fallback.
- **Ids:**

  | Thing | Value |
  | --- | --- |
  | Slug | `c6-ch12-a01-electricity-and-circuits` |
  | Module id | `sim-c06-ch12-a01-electricity-and-circuits` |
  | Viewer key | `electric-current-lab` |
  | Canonical route | `/simulations/c6-ch12-a01-electricity-and-circuits` |
  | Preview route | `/labs/electric-current-lab` (redirects to the canonical route) |

- **Repository:**
  - Use `python`, not `python3`.
  - Keep `core.autocrlf=false` and `core.eol=lf`.
  - Commit only when the owner has asked; each task's last step lists what goes in its commit.
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never push to `main`.
- **Reduced motion:** beads stay still (the glow line alone shows current); Pixi cross-fades instead of moving;
  the fan steps instead of spinning. No action or evidence is removed.

## Review Focus

1. **A wire end dropped on a terminal that already holds another wire end.** Expected: the new end snaps and the
   old one stays. Two leads on one post is a valid real circuit, and the domain must treat it as a junction.
   Test: Task 2, "two wire ends on one terminal still conduct".
2. **The switch toggled before all three components are placed or wired.** Expected: it clicks and moves, the
   domain returns `open` with `gapAt` set, Pixi names the gap, and no crash or evidence occurs. Test: Task 3,
   "toggle-switch with an incomplete loop records no evidence".
3. **Reset station mid-wire (an end held in VR) or during the station 2 short.** Expected: the held end is
   released, every part returns to the tray, the cell tint clears and beads stop. Test: Task 6, "reset during
   short clears the tint and releases held ends".
4. **Leaving station 4 with the slider between stops, or a stop reached by keyboard.** Expected: the slider snaps
   to the nearest stop and each stop counts once. Test: Task 7, "slider snaps to nearest stop and keyboard
   reaches all three".
5. **Pause or hidden tab while beads are moving, then resume.** Expected: no bead jumps. Frame time resets as the
   standard requires. Test: Task 5, "a resume after 10 s hidden advances beads by at most one frame".

---

### Task 1: Pixi faces in the export

**Files:**

- Modify:
  - `scripts/blender/xrs_style.py` (the Pixi builder near line 470, face parts)
  - `scripts/blender/build_electric_current_lab.py` (Pixi hero pose builds all three faces)
  - `scripts/blender/export_electric_current_kit.py` (keep the faces as nodes)
- Test: `tests/unit/electric-current-lab-models.test.ts`

**Interfaces:**

- Produces: in `apps/web/public/models/pixi/pixi.glb`:
  - nodes `Pixi_Body`: everything that is not the face, in at most 3 primitives (shell, visor, outline);
  - nodes `Face_happy`, `Face_curious` and `Face_careful`: the glow parts of each face, using the same
    `MAT_VC_Glow` material.
  - The total stays at 5,000 triangles or fewer, and there are at most 4 distinct materials (4 draws when one
    face is visible).

- [ ] **Step 1: Write the failing test.** Add `it('pixi has a body and three face nodes sharing one glow
  material')` with these assertions:
  - the node names include `Pixi_Body`, `Face_happy`, `Face_curious` and `Face_careful`;
  - the count of distinct material indices across all primitives is at most 4;
  - `pixiEntries[0].triangles` is at most 5000.
- [ ] **Step 2: Run** `npx vitest run tests/unit/electric-current-lab-models.test.ts`. Expected: FAIL (the
  `Face_*` nodes are missing).
- [ ] **Step 3: Implement.**
  - In the build script, build the hero Pixi with each face, as `Pixi_Hero_Face_<face>_*` objects (brows,
    mouth, cheeks, tongue). Only `happy` stays visible in renders.
  - In the export:
    - join the hero's non-face meshes into `Pixi_Body`, and each face set into `Face_<face>`;
    - decimate the body to 5000 minus the sum of the faces' triangles;
    - set each `Face_*` origin to the body origin.
  - Keep the `face` extras on the `PixiSpot_*` empties.
- [ ] **Step 4: Rebuild and run the test.** Run
  `BLENDER="C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" bash scripts/blender/build-electric-current-kit.sh`,
  then the test again. Expected: PASS, and the build prints a total of 120 draws or fewer.
- [ ] **Step 5: Commit** the three scripts, `apps/web/public/models/pixi/*` and
  `apps/web/public/models/electric-current-lab/*` (the hashes change), and the test.

### Task 2: Circuit domain

**Files:**

- Create: `apps/web/lib/circuit/circuitDomain.ts`
- Test: `tests/unit/circuit-domain.test.ts`

**Interfaces:**

- Produces:

```ts
export type Terminal = 'battery+' | 'battery-' | 'switchA' | 'switchB' | 'bulbA' | 'bulbB';
export type Part = 'battery' | 'switch' | 'bulb';
export type WireId = 'A' | 'B' | 'C';
export interface WireLink { readonly wire: WireId; readonly ends: readonly [Terminal | null, Terminal | null] }
export interface BuildInput { readonly placed: readonly Part[]; readonly wires: readonly WireLink[]; readonly switchClosed: boolean }
export type CurrentLevel = 0 | 1 | 2 | 3;
export interface CircuitResult {
  readonly status: 'closed' | 'open' | 'short';
  readonly level: CurrentLevel;          // beads speed: 0 still … 3 fast
  readonly bulbLit: boolean;
  readonly flowingWires: readonly WireId[];  // wires whose beads move
  readonly gapAt: Terminal | 'switch' | Part | null; // first problem, for Pixi and the pulse
}
export function evaluateBuild(input: BuildInput): CircuitResult;
export type Sample = 'copper' | 'aluminium' | 'steel' | 'plastic' | 'rubber' | 'wood' | 'glass';
export const SAMPLES: readonly Sample[];
export function isConductor(sample: Sample): boolean;
export function evaluateTester(sample: Sample | null): CircuitResult;   // conductor → closed, level 2
export type Card = 'short-thick' | 'long-thick' | 'long-thin';
export const CARDS: readonly Card[];
export function evaluateCard(card: Card): CircuitResult;               // 3, 2, 1
export function evaluateBigLoop(on: boolean): CircuitResult;          // station 1 and the station 5 electromagnet
export class CircuitInputError extends Error {}
```

**Algorithm (not obvious from the types):**

- Build an undirected graph over the six terminals.
  - Each wire with both ends set adds an edge.
  - A placed and closed switch adds the edge `switchA`–`switchB`.
  - A placed bulb adds `bulbA`–`bulbB`, marked as the load.
  - The battery is never an edge.
- `short`: `battery+` reaches `battery-` by a path that avoids the load edge. Level 3; `bulbLit` false;
  `flowingWires` = the wires on that path.
- `closed`: `battery+` reaches `battery-` only through the load. Level 2; `bulbLit` true; `flowingWires` = all
  wires on the path.
- Otherwise `open`. Level 0; `gapAt` is the first of these that applies, in this order:
  1. a missing part, in order `battery`, `switch`, `bulb`;
  2. `'switch'` when only the open switch breaks the loop;
  3. the first terminal, in the order `battery+`, `switchA`, `switchB`, `bulbA`, `bulbB`, `battery-`, that has
     no wire end.
- Throw `CircuitInputError` for unknown terminals, unknown parts, duplicate wire ids, or a wire whose two ends
  are the same terminal.

- [ ] **Step 1: Write the failing tests** in `tests/unit/circuit-domain.test.ts`:
  - `closes for every valid loop orientation`: (A: `battery+`→`switchA`, B: `switchB`→`bulbA`, C:
    `bulbB`→`battery-`) and the mirrored terminal choices are all `status: 'closed', level: 2, bulbLit: true`.
  - `each missing wire opens the loop and names the gap`.
  - `open switch gives gapAt 'switch'`.
  - `missing part gives gapAt that part`.
  - `wire from battery+ to battery- is a short, bulb off, level 3, only that wire flows`.
  - `two wire ends on one terminal still conduct` (Review Focus 1).
  - `rejects unknown terminal and self-looped wire with CircuitInputError`.
  - `same input gives the same result` (run twice, `toEqual`).
  - `samples`: copper, aluminium and steel are conductors (closed, level 2); plastic, rubber, wood and glass are
    insulators (open, level 0); `null` → open.
  - `cards`: short-thick 3, long-thick 2, long-thin 1; all closed and lit.
- [ ] **Step 2: Run** `npx vitest run tests/unit/circuit-domain.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `circuitDomain.ts` per the interface and algorithm above.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** the domain file and its test.

### Task 3: Lesson reducer and narration

**Files:**

- Create: `apps/web/lib/electricLabLesson.ts`
- Test: `tests/unit/electric-lab-lesson.test.ts`, `tests/unit/electric-lab-narration.test.ts`

**Interfaces:**

- Consumes: Task 2 (`evaluateBuild`, `evaluateTester`, `evaluateCard`, `isConductor`, `Sample`, `Card`, `Part`,
  `Terminal`, `WireId`).
- Produces:

```ts
export const ELECTRIC_SCENES = ['current', 'build', 'materials', 'resistance', 'uses', 'safety', 'quiz'] as const;
export type ElectricSceneId = (typeof ELECTRIC_SCENES)[number];
export type Exhibit = 'lamp' | 'fan' | 'kettle' | 'magnet';
export type Effect = 'light' | 'movement' | 'heat' | 'magnetic';
export type ElectricAction =
  | { type: 'continue' } | { type: 'back' } | { type: 'reset-scene' } | { type: 'show-me' } | { type: 'goto'; scene: ElectricSceneId }
  | { type: 'toggle-big-cell' } | { type: 'trace'; target: 'cell' | 'lamp' | 'return' } | { type: 'answer-complete-path'; option: 0 | 1 }
  | { type: 'place'; part: Part } | { type: 'connect'; wire: WireId; end: 0 | 1; terminal: Terminal | null } | { type: 'toggle-switch' }
  | { type: 'test-sample'; sample: Sample | null } | { type: 'sort-sample'; sample: Sample; tray: 'conductor' | 'insulator' }
  | { type: 'predict-dimmest'; card: Card } | { type: 'select-card'; card: Card } | { type: 'answer-length'; option: 0 | 1 }
  | { type: 'toggle-exhibit'; exhibit: Exhibit } | { type: 'match-effect'; exhibit: Exhibit; effect: Effect }
  | { type: 'safety-choice'; scenario: 0 | 1 | 2 | 3; option: 0 | 1 | 2 }
  | { type: 'answer'; option: number };
export interface ElectricState { /* scene, per-station sub-state, wrongTries: number, offerShowMe: boolean,
  feedback: string | null, finished: boolean, freeExplore: boolean, evidence: readonly string[] */ }
export function createElectricState(): ElectricState;
export function reduceElectric(state: ElectricState, action: ElectricAction): ElectricState;
export function stationCircuit(state: ElectricState): CircuitResult; // the live domain result for the current scene
export function stageComplete(state: ElectricState): boolean;
export function showMeScript(state: ElectricState): ElectricAction[];
export const SAFETY_SCENARIOS: readonly { prompt: string; options: readonly [string, string, string]; correct: 0 | 1 | 2; hint: string }[]; // 4
export const QUIZ: readonly { question: string; options: readonly [string, string, string]; correct: 0 | 1 | 2; hint: string }[];          // 5
export const ELECTRIC_NARRATIONS: readonly string[]; // 14: [opening, done] per scene
export function narrationFor(state: ElectricState): string;
```

**Evidence ids:** these are spec section 6's lists, in order, and stage completion requires all of a stage's
evidence.

| Scene | Evidence ids |
| --- | --- |
| `current` | `current-observed`, `path-traced`, `complete-path-identified` |
| `build` | `components-placed`, `circuit-closed-lit`, `circuit-opened-stopped` |
| `materials` | `copper-tested`, `insulator-tested`, `two-more-tested`, `all-sorted-correctly` |
| `resistance` | `prediction-made`, `all-cards-tested`, `length-question-answered` |
| `uses` | `all-exhibits-on`, `effects-matched` |
| `safety` | `safety-choice-1` … `safety-choice-4` |
| `quiz` | `quiz-complete` |

**Copy fixed by the brief:**

- The opening lines of `current`, `build`, `materials`, `resistance`, `uses` and `safety` are the brief's
  scene 1–6 `Narration:` text, verbatim.
- The `current` done line adds the two sentences from spec 6.1 about beads picturing charge and electrons
  drifting the other way.
- The quiz questions are the brief's five "Quick assessment" questions.
- Safety prompts: wet hands, frayed cable, object near socket, appliance near water.

- [ ] **Step 1: Write the failing tests.**
  - `electric-lab-lesson.test.ts`:
    - `each stage advances only after its declared evidence` (walk every stage with the minimal valid
      actions);
    - `continue before evidence is rejected and feedback is set`;
    - `unknown action type leaves state unchanged`;
    - `toggle-switch with an incomplete loop records no evidence` (Review Focus 2);
    - `two wrong tries set offerShowMe` (wrong tray twice, wrong safety option twice);
    - `showMeScript completes the current stage when replayed`;
    - `reset-scene restores the station's start state and keeps earlier stages' evidence`;
    - `a sample sorted into the wrong tray is not recorded`;
    - `prediction must precede card tests to count`;
    - `finishing the quiz sets finished and freeExplore, and goto then works for any scene`;
    - `goto is rejected before finished`.
  - `electric-lab-narration.test.ts`:
    - 14 lines;
    - the six openings appear verbatim in the brief (same normalisation as
      `tests/unit/combustion-lab-narration.test.ts`);
    - every line is 2 sentences or fewer, except the `current` done line.
- [ ] **Step 2: Run** `npx vitest run tests/unit/electric-lab-lesson.test.ts tests/unit/electric-lab-narration.test.ts`.
  Expected: FAIL.
- [ ] **Step 3: Implement** `electricLabLesson.ts` as a pure reducer in the style of `reduceCombustion`:
  immutable state; `feedback` holds Pixi's reply to the last action.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** the lesson file and both tests.

### Task 4: Pixi runtime module

**Files:**

- Create: `apps/web/lib/pixi/pixi.ts`
- Test: `tests/unit/pixi.test.ts`

**Interfaces:**

- Consumes: `GlbAssetLoader` from `apps/web/lib/world-builder/glbAssets.ts`; Task 1's node names.
- Produces:

```ts
export type PixiFace = 'happy' | 'curious' | 'careful';
export const PIXI_MODEL_URL = '/models/pixi/pixi.glb';
export interface Pixi {
  readonly root: THREE.Object3D;
  placeAt(spot: THREE.Object3D, face?: PixiFace): void; // face defaults to spot.userData.face
  setFace(face: PixiFace): void;
  setSpeaking(speaking: boolean): void;
  update(dt: number, viewer: THREE.Vector3): void;   // yaw-only facing + bob
  dispose(): void;
}
export function createPixi(parent: THREE.Object3D, assets: GlbAssetLoader, options: { reducedMotion: boolean; onDiagnostic?: (m: string) => void }): Promise<Pixi>;
```

**Values:**

- Bob: amplitude 0.015 m, period 2.4 s.
- Move between spots: 0.6 s ease, or a 0.3 s cross-fade under reduced motion.
- Speaking pulse: face scale 1 → 1.06 at 4 Hz.
- Glow materials are swapped for an unlit `MeshBasicMaterial` that uses the vertex colours, as the Combustion
  scene does for `MAT_VC_Glow`.

- [ ] **Step 1: Write the failing tests**, using a stub loader that returns a group with `Pixi_Body` and three
  `Face_*` meshes:
  - `exactly one face is visible after setFace`;
  - `placeAt uses the spot's userData.face`;
  - `update keeps pitch and roll at zero while facing the viewer`;
  - `reduced motion: no bob, placeAt snaps after the cross-fade`;
  - `dispose removes the root and disposes geometries and materials`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/pixi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `pixi.ts`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `pixi.ts` and its test.

### Task 5: Current flow renderer

**Files:**

- Create: `apps/web/lib/circuit/currentFlow.ts`
- Test: `tests/unit/current-flow.test.ts`

**Interfaces:**

- Consumes: `CurrentLevel` (Task 2).
- Produces:

```ts
export function pathFromExtras(path: readonly number[]): THREE.Vector3[];  // glTF Y-up flat list → points; throws on length % 3 ≠ 0 or < 6
export const SPEED_BY_LEVEL: Record<CurrentLevel, number>;               // m/s: 0, 0.05, 0.10, 0.18
export const EASE_SECONDS = 0.25;
export interface CurrentFlow {
  setLoop(id: string, segments: THREE.Vector3[][], options?: { spacing?: number; arrowsEvery?: number }): void; // segments joined in order; jumps count as zero length
  setLevel(id: string, level: CurrentLevel): void;
  setVisible(id: string, visible: boolean): void;
  update(dt: number): void;          // dt clamped to 1/30 s
  readonly drawObjects: readonly THREE.Object3D[]; // exactly 2 instanced meshes + 1 merged glow-line mesh
  dispose(): void;
}
export function createCurrentFlow(parent: THREE.Object3D, options: { reducedMotion: boolean; maxBeads?: number /* 400 */ }): CurrentFlow;
```

**Values:**

- Default spacing is 0.07 m; an arrow every 3rd marker.
- Bead radius 0.0075 m; arrow cone radius 0.012 m and height 0.024 m.
- The material is unlit `#FFC300`.
- The glow line is 35 % opacity, additive, and drawn only while the level is above 0.

- [ ] **Step 1: Write the failing tests:**
  - `pathFromExtras converts Y-up and rejects bad lengths`;
  - `beads all stop within EASE_SECONDS of setLevel 0 and all restart together`;
  - `level 3 moves beads faster than level 1 over the same time`;
  - `a resume after 10 s hidden advances beads by at most one frame` (Review Focus 5; call `update(10)`);
  - `all loops share two instanced meshes regardless of loop count`;
  - `reduced motion: positions never change, glow line shows when level > 0`;
  - `arrows point along the path tangent (dot product > 0.99)`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/current-flow.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `currentFlow.ts` with arc-length parameterisation per loop. Every bead in a loop
  shares one eased speed, so they start and stop together.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `currentFlow.ts` and its test.

### Task 6: Scene adapter

**Files:**

- Create: `apps/web/lib/electricLabScene.ts`
- Test: `tests/unit/electric-lab-scene.test.ts`

**Interfaces:**

- Consumes:
  - Task 3: `ElectricState`, `ElectricAction`, `ElectricSceneId`, `stationCircuit`;
  - Task 4: `createPixi`;
  - Task 5: `createCurrentFlow`, `pathFromExtras`;
  - `GlbAssetLoader`.
- Produces:

```ts
export type ElectricTargetId =
  | 'big-cell' | 'big-lamp' | 'complete-a' | 'complete-b'
  | 'part-battery' | 'part-switch' | 'part-bulb' | 'slot-battery' | 'slot-switch' | 'slot-bulb'
  | `wire-${'A' | 'B' | 'C'}-${0 | 1}` | `terminal-${Terminal}` | 'switch-lever'
  | `sample-${Sample}` | 'tester' | 'tray-conductor' | 'tray-insulator'
  | 'slider' | `card-${Card}` | `exhibit-${Exhibit}` | `safety-card-${0 | 1 | 2 | 3}`;
export const MODELS = '/models/electric-current-lab';
export const STATIONS = ['lab-room', 's1-current-flow', 's2-circuit-kit', 's3-conductors', 's4-resistance', 's5-appliances', 's6-safety'] as const;
export const SNAP_RADIUS = { part: 0.08, wireEnd: 0.06 } as const;  // metres
export function targetsFor(scene: ElectricSceneId): readonly ElectricTargetId[];
export function vrYawFor(scene: ElectricSceneId): number;
export function createElectricLabScene(scene: THREE.Scene, assets: GlbAssetLoader, options: {
  reducedMotion: boolean; onEvent: (action: ElectricAction) => void; onDiagnostic?: (m: string) => void;
}): Promise<{
  apply(state: ElectricState, guideArrow?: readonly ElectricTargetId[] | null): void; // project state onto nodes, beads, Pixi; the viewer passes guideFor(state).arrow (Task 7)
  update(dt: number, viewer: THREE.Vector3): void;
  target(id: ElectricTargetId): THREE.Object3D | undefined;
  nearestSnap(kind: 'part' | 'wireEnd', world: THREE.Vector3): { id: ElectricTargetId; distance: number } | null;
  wireEndObject(wire: WireId, end: 0 | 1): THREE.Object3D; // movable handle; tube rebuilds from it
  dispose(): void;
}>;
export type ElectricLabScene = Awaited<ReturnType<typeof createElectricLabScene>>;
```

**What `apply()` projects, per station** (spec 6.1–6.6; the node names are in the spec and in
`tests/unit/electric-current-lab-models.test.ts`):

- **Glows and the domain.** Bulb glow nodes are shown or hidden from `stationCircuit(state).bulbLit`. Loop levels
  are set from `level`, and only `flowingWires` move.
- **Station 2 setup.**
  - Hide the exported `Wire_A/B/C` meshes and `Wire_C_Loose`, and draw runtime tubes (radius 0.0042 m, red
    `#D92B37` for A and B, black `#26242E` for C) from each `_Path` through the current positions of the wire
    end handles.
  - Hide the S2 parts until placed and show them in the tray (tray position: 0.32 m in front-left of the
    board).
  - Draw slot outlines as purple line loops (`MeshBasicMaterial`, brand purple).
- **Station 2 guidance.**
  - In guided mode (`!state.freeExplore`), draw a dotted ghost tube (purple, 50 % opacity) for the next missing
    connection named by the `guideArrow` argument.
  - When the circuit is open and `gapAt` is set, the marker ring pulses at that terminal or part.
- **Short.** On `short`, the battery's materials are tinted `#FF6B00` at 40 %.
- **Station 4.** The needle angle is −50°, −15°, 10° or 40° for levels 0–3, about the node's local Z.
- **Station 5.**
  - The fan spins at 12 rad/s on its local axis (reduced motion: a 30° step every 0.5 s).
  - The kettle heat node pulses.
  - The magnet clips swap between `S5_Electromagnet_ClipsLoose` and `S5_Electromagnet_ClipsHeld`.
- **Pixi** moves to `PixiSpot_<S1…S6>` per scene (`PixiSpot_Hero` for the quiz).

- [ ] **Step 1: Write the failing tests** (stub loader returning groups with the required node names, like
  `tests/unit/combustion-lab-scene.test.ts`):
  - `loads all seven station files and pixi`;
  - `a missing station file falls back and reports a diagnostic without throwing`;
  - `apply on a closed build lights Bulb_Glow and sets the build loop to level 2`;
  - `apply on open stops every loop`;
  - `reset during short clears the tint and releases held ends` (Review Focus 3);
  - `nearestSnap returns the slot within SNAP_RADIUS.part and null beyond it`;
  - `needle angle follows card level`;
  - `magnet clips swap with the exhibit state`;
  - `socket and damaged cable are never registered as targets`;
  - `initialisation failure rolls back what was created`;
  - `dispose leaves the scene empty and disposes all geometries and materials`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/electric-lab-scene.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `electricLabScene.ts`, following the structure of `createCombustionLabScene`
  (lights, then load, then register, then apply). Use one shared halo sprite material for every `_Halo` and
  `_LightPool` anchor.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** the scene file and its test.

### Task 7: Input, guide and sounds

**Files:**

- Create:
  - `apps/web/lib/electricLabInput.ts`
  - `apps/web/lib/electricLabGuide.ts`
  - `apps/web/lib/electricLabSounds.ts`
- Test:
  - `tests/unit/electric-lab-input.test.ts`
  - `tests/unit/electric-lab-guide.test.ts`
  - `tests/unit/electric-lab-sounds.test.ts`

**Interfaces:**

- Consumes: Tasks 3 and 6.
- Produces:

```ts
// electricLabInput.ts
export function actionForTarget(id: ElectricTargetId, state: ElectricState): ElectricAction | null; // select/click
export function dropResult(kind: 'part' | 'wireEnd', snap: { id: ElectricTargetId; distance: number } | null): ElectricAction | 'return';
export function sliderStopFor(position01: number): Card;   // nearest of 0, 0.5, 1 → short-thick, long-thick, long-thin
export interface Choice { id: string; label: string; icon?: string; action: ElectricAction }
export function choicesFor(state: ElectricState): Choice[];  // HUD choices (pictures in S1, matching in S5, safety, quiz)
export function keyboardOrder(state: ElectricState): ElectricTargetId[]; // Tab order; Enter commits; a held part/end goes to the focused destination
// electricLabGuide.ts
export const ELECTRIC_LAB_HREF = '/simulations/c6-ch12-a01-electricity-and-circuits';
export const ELECTRIC_CHAPTER_HREF = '/simulations#chapter-cbse-c6-electricity-and-circuits';
export const STATION_NAMES: Record<ElectricSceneId, string>;
export interface ElectricGuide { steps: { label: string; done: boolean }[]; stepIndex: number; arrow: ElectricTargetId[] | null; offerShowMe: boolean; next: /* same shape as CombustionGuide['next'] */ unknown }
export function guideFor(state: ElectricState): ElectricGuide;
// electricLabSounds.ts
export type ElectricSound = 'select' | 'snap' | 'switch' | 'bulb-on' | 'bulb-off' | 'tick' | 'correct' | 'try-again' | 'slider' | 'whoosh' | 'chime' | 'hum' | 'ding' | 'safety-alert' | 'stage';
export function soundsFor(before: ElectricState, after: ElectricState): ElectricSound[];
export function createElectricAudio(): { play(s: ElectricSound): void; dispose(): void };
```

The `ElectricGuide.next` type is a copy of `CombustionGuide['next']`.

- [ ] **Step 1: Write the failing tests:**
  - **Input:**
    - `mouse, touch, keyboard and Quest select produce the same action for every target` (call
      `actionForTarget` through each path the viewer uses);
    - `drop beyond the radius returns 'return'`;
    - `slider snaps to nearest stop and keyboard reaches all three` (Review Focus 4);
    - `keyboardOrder never includes socket or cable`;
    - `no controller shortcut answers a question` (only `choicesFor` produces `answer` actions).
  - **Guide:** step labels per station; the arrow points at the next unmet target; `offerShowMe` mirrors the
    state.
  - **Sounds:**
    - `closing a complete build gives switch + bulb-on`;
    - `opening gives switch + bulb-off`;
    - `a short gives safety-alert, never anything louder`;
    - `the exhibits give whoosh/chime/hum/ding`;
    - `there is no 'spark' or 'shock' sound id`.
- [ ] **Step 2: Run the three tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the three files. Sounds are synthesised with Web Audio as in
  `combustionLabSounds.ts`, with gain no higher than 0.25.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** the three files and their tests.

### Task 8: Viewer and preview route

**Files:**

- Create:
  - `apps/web/components/simulations/ElectricLabViewer.tsx`
  - `apps/web/app/labs/electric-current-lab/page.tsx`
- Test: `tests/e2e/electric-current-lab.spec.ts`

**Interfaces:**

- Consumes: Tasks 3–7; the same shared parts as `CombustionLabViewer.tsx` (imports listed in its first 60 lines).
- Produces: `export default function ElectricLabViewer(props)`, with the same props as `CombustionLabViewer`, and
  `publishRenderStats` each frame.

**What the viewer does:**

- **Model:** follow `CombustionLabViewer.tsx` (stage list, the HUD with Show me / Hint / Reset / Replay
  narration, the next-station prompt and the finish chapter button).
- **Narration:** `playNarration(narrationFor(state))` on each scene entry; Pixi `setSpeaking` is driven by
  narration start and end.
- **VR:**
  - one-hand grab for parts and wire ends;
  - on release, the viewer calls `scene.nearestSnap`, then `dropResult`, then either `dispatch` or an animated
    return.
- **Desktop:** click a part or wire end, then click a destination.
- **Free explore:** after finishing, the HUD station list dispatches `goto`.

- [ ] **Step 1: Write the failing Playwright test** `electric-current-lab.spec.ts`:
  - `launches, shows Pixi caption for station 1`;
  - `station 2: place three parts, connect three wires, close the switch, bulb lit (scene query hook), open it,
    beads stop`;
  - `Show me completes station 3`;
  - `restart returns to station 1`;
  - `finishing reaches the chapter link`;
  - `render stats stay at or under 120 draws and 250000 triangles with every station loaded`.

  Use the same test hooks the combustion spec uses (`window.__xrSchoolTest` or equivalent; check
  `tests/e2e/combustion-lab.spec.ts`).
- [ ] **Step 2: Run** `npx playwright test tests/e2e/electric-current-lab.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the viewer and the `/labs/electric-current-lab` page. The page renders the viewer
  until Task 9 adds the redirect.
- [ ] **Step 4: Run the Playwright test and `npm --workspace apps/web run type-check`.** Expected: both pass.
  Then open the preview with `preview_start` and visually check stations 1, 2 and 5 against
  `docs/releases/electric-current-previews/`.
- [ ] **Step 5: Commit** the viewer, the route and the spec.

### Task 9: Registration

**Files:** follow commit `ad8dd0a` (`git show ad8dd0a --stat` lists every file).

- Modify:
  - `packages/simulation-content/src/modules.ts`
  - `packages/simulation-content/src/implemented/existing.ts`
  - `packages/simulation-content/src/curriculum.ts`
  - `apps/web/lib/simulations/viewerRegistry.ts`
  - `apps/web/lib/simulationAvailability.ts`
  - `apps/web/components/simulations/ElectricLabViewer.tsx` (the finish chapter href)
  - `apps/web/app/labs/electric-current-lab/page.tsx` (becomes a redirect)
  - the released-count tests and scripts touched in `ad8dd0a`
- Create: `apps/web/app/simulations/c6-ch12-a01-electricity-and-circuits/page.tsx`
- Regenerate:
  - `apps/web/lib/curriculumSearch.generated.ts`
  - `apps/web/lib/scienceCatalog.generated.ts`
  - the quality data and report
- Test: `tests/unit/electric-lab-registration.test.ts`

**Values:**

- **Module:**
  - id `sim-c06-ch12-a01-electricity-and-circuits`, slug `c6-ch12-a01-electricity-and-circuits`;
  - title "The Mystery of the Missing Current";
  - viewer key `electric-current-lab`;
  - grade band `class6To8`;
  - `expectedDurationMinutes: 10`;
  - stages: 7;
  - `publicationStatus: 'released'`, `evidenceMaturity: 'internalQA'`.
- **Definition:**
  - stages from `ELECTRIC_SCENES`, with narration cues = the opening lines (`ELECTRIC_NARRATIONS[i * 2]`);
  - speaker `Pixi`, locale `en-IN`;
  - contribution `{ source: 'claude/electric-current', contributor: 'XR School', integration: 'new-class' }`.
- **Curriculum:**
  - chapter `chapter-cbse-c6-electricity-and-circuits` (course `course-cbse-c6-science`, chapter 12, "Electricity
    and Circuits");
  - new course `course-cbse-c7-science` ("CBSE Class 7 Science", classLevel 7, subject science), holding chapter
    `chapter-cbse-c7-electric-current-effects` (chapter 17, "Electric Current and Its Effects");
  - both chapters list the module id (the validator allows one module in two chapters);
  - concepts: reuse `concept-electric-current`, `concept-closed-circuit` and `concept-resistance`; add
    `concept-conductor-insulator` and `concept-effects-of-current`.

- [ ] **Step 1: Write the failing test** `electric-lab-registration.test.ts`, modelled on
  `tests/unit/combustion-lab-registration.test.ts`:
  - released at the slug, with viewer key `electric-current-lab`;
  - the route page exists;
  - the module sits in both chapters (Class 6 Ch 12 and Class 7 Ch 17);
  - the finish href equals the Class 6 chapter search document's href;
  - stage ids equal `ELECTRIC_SCENES`;
  - narration cue texts are the opening lines;
  - the `/labs/electric-current-lab` page redirects to the canonical route;
  - `validateCurriculumGraph` returns `[]`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** the registration, then run the generators used in `ad8dd0a` (see that commit's
  `scripts/` changes and `package.json` scripts for catalog, search and quality data). Raise the released count
  by one wherever `ad8dd0a` raised it.
- [ ] **Step 4: Run** `npx vitest run tests/unit/electric-lab-registration.test.ts tests/unit/curriculum-content.test.ts tests/unit/simulation-viewer-registry.test.ts`,
  then `npm run narration:validate`. Expected: PASS. Captions are present without audio; the fallback is
  `browserTts`.
- [ ] **Step 5: Commit** all registration and generated files.

### Task 10: Whole-chapter verification and release note

**Files:**

- Modify:
  - `docs/releases/electric-current-blender-scene.md` (rename the heading's scope or add a "Playable chapter"
    section)
  - `C:\Users\TurboTHR\.claude\projects\E--My-Works-TurboTHR-XR-School-Projects-force-and-motion-claude\memory\electric-current-chapter.md`

- [ ] **Step 1: Run the root gate:**
  - `npm --workspace apps/web run type-check`
  - `npm --workspace apps/web run build`
  - `npm run narration:validate`
  - `npm run verify`

  Expected: all pass, and `git status` shows no regenerated-file drift afterwards.
- [ ] **Step 2: Playtest in the browser preview** with `preview_start`, running all six stations and the quiz.
  - Time each station against the Global Constraints table and record the times in the release note.
  - Record draw calls and triangles from the render stats.
- [ ] **Step 3: Update the release note:**
  - what was built;
  - the station times measured;
  - the budget measured;
  - "Not tested on Quest", "Narration audio not generated (captions + browser voice)".
- [ ] **Step 4: Report to the owner and ask:**
  - to commit;
  - whether to generate Pixi's narration audio;
  - for a Quest test session.

  Do not push or open a PR until asked.
