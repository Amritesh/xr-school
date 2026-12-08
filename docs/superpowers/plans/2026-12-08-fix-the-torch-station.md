# Fix the Torch (station 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Resistance station of the Electric Current lab with "Fix the torch": a big see-through torch that has
three faults in turn (flat cell, loose contact, broken bulb). The child finds each fault and fixes it.

**Architecture:** The code keeps the lab's existing split:
- the pure lesson reducer gets a `torch` slice;
- the pure guide gets a `torchCoach`, the same idea as station 2's `buildCoach`;
- the input module maps `torch-*` targets;
- the three.js scene adapter drives a new `s4-torch.glb`;
- the React viewer shows a coach card.

The bead flow reuses `currentFlow`. The torch path is three exported curves, so a fault shows beads only on the stretch before the break.

**Tech Stack:** TypeScript, React (Next.js), three.js, vitest, Playwright, Blender 5 Python (`scripts/blender/`), edge-tts.

**Spec:** `docs/superpowers/specs/2026-12-08-fix-the-torch-design.md`, approved by the owner on 2026-12-08. The parent chapter
spec is `docs/superpowers/specs/2026-12-08-electric-current-chapter-design.md`.

## Global Constraints

- Branch `claude/electric-current`. Commit only when the owner asks; nothing in this plan commits. Each task ends with a
  ledger line instead.
- The owner's gate: the Blender set is approved by render before any code (Task 1 ends in a STOP).
- Narration audio is generated only after the owner approves the exact wording (Task 6 STOP). Use the voice profile
  `en-IN-NeerjaExpressiveNeural`, rate `-12%`, pitch `-2Hz`.
- Never let audio play in the built-in browser pane. Do visual checks in headless Playwright with `--mute-audio`.
- Use `python`, not `python3`. Keep `core.autocrlf=false`. `simulation-experience.css` is CRLF; preserve it.
- Licences: own geometry only. Anything imported must be CC0 or CC BY (flag NC). No ND, no Quaternius.
- Station 4 view budget: 60 draws or fewer. Whole lab: 120 draws or fewer and 200k triangles or fewer. The models test enforces this.
- XR School design language: punchy, high contrast, no bloom. The torch glow is an emissive bulb and a translucent unlit beam cone.
- Test against my own `next start --port 3030` with `XR_BASE_URL=http://127.0.0.1:3030`. Never touch ports 3000 and 3010.
  Port 3000 is my web-prod preview: stop it with preview_stop before `next build`.
- Copy fixed by the spec (verbatim):
  - Fix buttons: "Put in a fresh cell", "Press the strip back", "Fit a new bulb".
  - Why lines:
    - "A flat cell has no push left, so no charge moves anywhere."
    - "A gap breaks the path. Current needs a complete path, with no gaps."
    - "The thin wire inside the bulb is broken, so the path breaks inside the bulb."
  - Find prompt: "Which part stopped the current? Tap it."
  - Wrong tap: "This part looks fine. Look where the beads stop."
  - Station name "Fix the torch"; title "Fix the Torch".
  - Guide steps: "Torch 1: find and fix the fault", "Torch 2: find and fix the fault", "Torch 3: find and fix the fault".
  - Quiz Q4: "A torch does not light. What could be wrong?" with options "The cell is flat or a contact is loose"
    (correct), "The torch is too heavy", "The room is too bright".
  - Evidence ids: `torch-cell-fixed`, `torch-contact-fixed`, `torch-bulb-fixed`.

## Review Focus

1. **Reset mid-round.** Reset in round 2's "fix" phase must go back to round 1 with the flat cell in place: no spare
   left in the torch, and the strip bent back to the round-1 look. Task 2 and Task 4 test this.
2. **Show me from any phase.** Show me must finish the station from any mid-round phase, including "find" after one
   wrong tap and "lit" waiting for "Next torch". Task 2 tests this.
3. **Taps in the wrong phase.** A tap on a torch part outside "find" or "fix", or on the button during "find", must not
   advance the round. It must not count as a wrong try, except a button tap in "find", which is a wrong part. Task 3 tests this.
4. **Going back and returning.** Leaving station 4 by Back and coming back keeps the round and the phase. The beads and
   glow redraw for that phase, not round 1's. Task 4 tests this.
5. **Reduced motion.** With reduced motion on, the lit torch still shows beads (static) and the glow. The button snaps
   instead of sliding. Task 4 tests this.

---

### Task 1: Blender see-through torch set (render approval gate)

**Files:**
- Modify: `scripts/blender/build_electric_current_lab.py`
  - Replace `def station4()` (lines ~750–779).
  - Remove `resistance_card`, unless another station uses it.
  - Rename collection `S4_ResistanceStation` to `S4_TorchStation` (line 56).
- Modify: `scripts/blender/export_electric_current_kit.py`
  - Group `s4-resistance` becomes `s4-torch` in `COLLECTION_GROUP`, `GROUPS`, `WIRES` and the named-node map at ~line 122.
  - Drop the `S4_Meter_Needle` pivot.
- Create: `apps/web/public/models/electric-current-lab/s4-torch.glb`. Delete: `s4-resistance.glb`.
- Modify: `apps/web/public/models/electric-current-lab/SOURCES.json`. Replace the s4 record: own geometry, licence as for
  the other own-geometry stations. Drop `retro_multimeter` unless another station uses it.
- Test: `tests/unit/electric-current-lab-models.test.ts`

**Interfaces:**
- Produces these node names in `s4-torch.glb` (glTF names; static geometry is merged as before):
  - `S4_Torch_Body`: clear body, alpha about 0.25, single material.
  - `S4_Cell_Back`: the good cell; static.
  - `S4_Cell_Flat`: the front cell. Its label carries an empty gauge in red.
  - `S4_Cell_Fresh`: in the spares tray. Its label carries a full gauge in green.
  - `S4_Strip_Bent`: the side strip bent away from the cell, with a visible gap of about 15 mm.
  - `S4_Strip_Fixed`: the same strip touching the cell. Exported hidden.
  - `S4_Button`: the slide switch. Its origin is at the off position; on is +0.03 m along the torch's long axis.
  - `S4_Bulb_Broken`: a snapped filament in two pieces.
  - `S4_Bulb_New`: in the spares tray, with a whole filament.
  - `S4_Torch_Glow`: the emitter inside the bulb.
  - `S4_Torch_Beam`: an unlit cone, about 0.35 m long, in front of the reflector.
  - `S4_Torch_Halo`: an empty at the bulb.
  - `S4_Torch_Path1_Path`, `S4_Torch_Path2_Path`, `S4_Torch_Path3_Path`: the bead paths.
    - Path1: cell + → strip gap.
    - Path2: strip gap → button → bulb.
    - Path3: bulb → reflector → spring → cell −.
    - Each ends exactly where the next begins.
  - `S4_Marker`: the red break ring, as `S3_Marker`.
- The torch is about 0.5 m long and lies on a cradle on the existing S4 bench (`station_frame(4, (-4.6, -2.8, 0.0))`, top
  0.92). Its long axis runs across the learner's view. The spares tray sits to its right.

- [ ] **Step 1: Write the failing models test.** In `tests/unit/electric-current-lab-models.test.ts`, replace the
  `'s4-resistance.glb'` entry of the required-nodes map with:

```ts
's4-torch.glb': ['S4_Torch_Body', 'S4_Cell_Back', 'S4_Cell_Flat', 'S4_Cell_Fresh', 'S4_Strip_Bent', 'S4_Strip_Fixed',
  'S4_Button', 'S4_Bulb_Broken', 'S4_Bulb_New', 'S4_Torch_Glow', 'S4_Torch_Beam', 'S4_Torch_Halo',
  'S4_Torch_Path1_Path', 'S4_Torch_Path2_Path', 'S4_Torch_Path3_Path', 'S4_Marker'],
```

  Add the test `'the torch path is one continuous chain'`: for k = 1, 2, Path k's last point is within 0.002 m of
  Path k+1's first point.

- [ ] **Step 2: Run it.** Run `npx vitest run tests/unit/electric-current-lab-models.test.ts`.
  Expected: FAIL. `s4-torch.glb` is missing.

- [ ] **Step 3: Build.** Write `station4()`, run the build and export scripts as the chapter plan did
  (`scripts/blender/build-electric-current-lab.sh`, then `build-electric-current-kit.sh`, or the same Python through the
  Blender MCP), and update SOURCES.json.

- [ ] **Step 4: Run it.** Run `npx vitest run tests/unit/electric-current-lab-models.test.ts`.
  Expected: PASS, including the 120-draw and 200k-triangle budget test.

- [ ] **Step 5: Render for the owner.** Make three renders into the scratchpad:
  1. the station camera view (CAM_S4);
  2. a close-up of the torch with the faults showing;
  3. a close-up with every fault fixed and the glow on.

  Send them with SendUserFile. **STOP until the owner approves.** Apply any changes, re-export and re-run Step 4.
  Ledger the approval.

### Task 2: Lesson model, torch slice and domain rule

**Files:**
- Modify: `apps/web/lib/circuit/circuitDomain.ts`:
  - add `TorchPart`, `TorchFault` and `evaluateTorch`;
  - remove `Card`, `CARDS` and `evaluateCard` once nothing imports them (Tasks 3–5).
- Modify: `apps/web/lib/electricLabLesson.ts`:
  - change the scene id;
  - replace the state slice, actions, reducer cases, `showMeScript`, `STAGE_EVIDENCE`, quiz Q4 and narration lines 6–7.
- Test: `tests/unit/circuit-domain.test.ts`, `tests/unit/electric-lab-lesson.test.ts`, `tests/unit/electric-lab-narration.test.ts`

**Interfaces:**
- Produces (circuitDomain):

```ts
export type TorchPart = 'cells' | 'strip' | 'button' | 'bulb';
export type TorchFault = 'cell' | 'contact' | 'bulb';
export const TORCH_PARTS: readonly TorchPart[]; // ['cells', 'strip', 'button', 'bulb']
export const TORCH_ROUNDS: readonly TorchFault[]; // ['cell', 'contact', 'bulb']
export const FAULT_PART: Record<TorchFault, TorchPart>; // cell→cells, contact→strip, bulb→bulb
/** Lit: level 3 on all paths. Off: level 0, no beads. Fault: dark, beads only before the break. */
export function evaluateTorch(on: boolean, fault: TorchFault | null): CircuitResult & { beadPaths: 0 | 1 | 2 | 3 };
```

  `beadPaths` is how many torch paths show beads, counted from Path1:
  - off → 0;
  - cell → 0;
  - contact → 1;
  - bulb → 2;
  - lit → 3.

  `status` is `'closed'` only when lit. `gapAt` is null; the torch has no board terminals.
- Produces (lesson):
  - `ELECTRIC_SCENES = ['current','build','materials','torch','uses','safety','quiz']`.
  - `export type TorchPhase = 'press' | 'find' | 'fix' | 'retest' | 'lit'`.
  - The state slice is `torch: { round: 0 | 1 | 2; phase: TorchPhase; misses: number }`. It starts as `{ round: 0, phase: 'press', misses: 0 }`.
  - New actions: `{ type: 'press-torch' }`, `{ type: 'inspect-part'; part: TorchPart }`, `{ type: 'fix-torch' }`, `{ type: 'next-torch' }`.
  - `export function torchFault(state: ElectricState): TorchFault | null`. It returns `TORCH_ROUNDS[round]` in phases press, find and fix; otherwise null.
  - `export function torchOn(state: ElectricState): boolean`. It is true in phases find, fix and lit.
  - `stationCircuit` for `'torch'` returns `evaluateTorch(torchOn(state), torchFault(state))`.
  - `STAGE_EVIDENCE.torch = ['torch-cell-fixed', 'torch-contact-fixed', 'torch-bulb-fixed']`.
  - Removed: `predict-dimmest`, `select-card`, `answer-length`, `CARD_CHANGE`, the `resistance` slice.
- Reducer rules (spec "Each round"); every case returns `state` unchanged when not `at('torch')`:
  - **`press-torch`**:
    - in `press`, goes to `find` with feedback "It stays dark. Which part stopped the current? Tap it.";
    - in `retest`, goes to `lit`, with feedback that is the round's DONE line (below), and proves the round's evidence id;
    - in any other phase, returns `state`.
  - **`inspect-part`**:
    - only in `find`;
    - the right part (`FAULT_PART[fault]`) goes to `fix`, with feedback FOUND[fault] (below);
    - a wrong part increments `misses` (kept by `base`, which must not reset it) and returns `wrong('This part looks fine. Look where the beads stop.')`.
  - **`fix-torch`**: only in `fix`; goes to `retest` with feedback "Fixed. Press the button again."
  - **`next-torch`**: only in `lit` with round < 2; goes to round + 1, phase `press`, misses 0.
  - **Copy** (left to the builder by the spec; these are my calls):

| Fault | FOUND | DONE |
|---|---|---|
| cell | "Found it: the cell's gauge is empty." | "The fresh cell pushes the charge round, so the bulb lights." |
| contact | "Found it: the strip is bent away and leaves a gap." | "No gap now: the path is complete, so the bulb lights." |
| bulb | "Found it: the thin wire in the bulb has snapped." | "The new bulb completes the path, so it lights." |

- `showMeScript` for `'torch'` plays the remaining steps from the current phase, through round 2's `lit`:
  - `press`: `[press, inspect FAULT_PART, fix, press, next?]`;
  - `find`: `[inspect, fix, press, next?]`;
  - `fix`: `[fix, press, next?]`;
  - `retest`: `[press, next?]`;
  - `lit`: `[next?]`.

  Each later round adds its full step list. `next?` is omitted after round 2.
- Quiz Q4 becomes `{ question: 'A torch does not light. What could be wrong?', options: ['The cell is flat or a contact is loose', 'The torch is too heavy', 'The room is too bright'], correct: 0, hint: 'Think of the torch you fixed: what stopped the beads?' }`.
- Narration indices 6 and 7 (draft; the owner approves the wording in Task 6):
  - [6] "This torch will not light. Press its button, watch where the glowing beads stop, then find the broken part and fix it."
  - [7] "A torch needs a cell with push, a path with no gaps and a whole bulb. With all three, the path is complete and the bulb lights."

- [ ] **Step 1: Write the failing tests.**
  - `circuit-domain.test.ts`, `describe('evaluateTorch')`:
    - off → `{status:'open', bulbLit:false, level:0, beadPaths:0}`;
    - on + cell → `beadPaths 0`;
    - on + contact → 1;
    - on + bulb → 2;
    - on + null → `{status:'closed', bulbLit:true, level:3, beadPaths:3}`.
  - `electric-lab-lesson.test.ts`, replacing the resistance block with `describe('station 4: fix the torch')`:
    - `'a full play-through proves all three faults'`: dispatch press, inspect cells, fix, press, next, then rounds 2 and 3. Expect `stageComplete` true and the three evidence ids.
    - `'press in round 1 leaves the torch dark with no beads'`: `stationCircuit` gives `bulbLit` false and `beadPaths` 0.
    - `'a wrong part says it looks fine and counts a miss'`: feedback equals the wrong-tap copy; `torch.misses` is 1; `offerShowMe` becomes true after 2.
    - `'the button during find is a wrong part'`.
    - `'taps outside find and fix change nothing'`: inspect in `press` returns the same state object; fix in `find` returns the same state object.
    - `'reset in round 2 goes back to round 1'`: `torch` equals the initial value and the evidence has no `torch-*` ids. This is Review Focus 1.
    - `'show me finishes from every phase'`: for each phase in round 1 (press, find with one miss, fix, retest, lit), folding `showMeScript` over the state gives `stageComplete`. This is Review Focus 2.
    - `'back and return keep the round'`: after `back` then `continue`, the `torch` slice is unchanged. This is Review Focus 4.
    - `'quiz question 4 is about the torch'`: check the exact Q4 text and `correct: 0`.
  - `electric-lab-narration.test.ts`: the verbatim-brief loop skips scene index 3 (`if (scene === 3) continue;`, with a comment: the torch replaced the brief's resistance scene). The ≤2-sentence rule now covers index 6.

- [ ] **Step 2: Run them.** Run `npx vitest run tests/unit/circuit-domain.test.ts tests/unit/electric-lab-lesson.test.ts tests/unit/electric-lab-narration.test.ts`.
  Expected: FAIL. `evaluateTorch` is not exported and the `torch` scene is unknown.

- [ ] **Step 3: Implement** the interfaces above in `circuitDomain.ts` and `electricLabLesson.ts`.

- [ ] **Step 4: Run them again.** Same command. Expected: PASS. Then run `cd apps/web && npx tsc --noEmit`.
  Expected: errors only in guide, input, sounds, scene and viewer, which still name `resistance`. Tasks 3–5 fix them.

### Task 3: Guide coach, input and sounds

**Files:**
- Modify: `apps/web/lib/electricLabGuide.ts`:
  - `STATION_NAMES.torch = 'Fix the torch'`;
  - `stepsFor`, `arrowFor`, `questionFor`;
  - add `torchCoach`.
- Modify: `apps/web/lib/electricLabInput.ts`:
  - `actionForTarget` and `choicesFor`;
  - remove `slider`, `card` and `sliderStopFor`.
- Modify: `apps/web/lib/electricLabSounds.ts`: replace the `'resistance'` case with `'torch'`.
- Modify: `apps/web/lib/electricLabScene.ts`, types only: `ElectricTargetId` and `TARGETS_BY_SCENE.torch`. The visuals are Task 4.
- Test: `tests/unit/electric-lab-guide.test.ts`, `tests/unit/electric-lab-input.test.ts`, `tests/unit/electric-lab-sounds.test.ts`

**Interfaces:**
- Consumes: Task 2's `TorchPart`, `FAULT_PART`, `torchFault` and the torch actions.
- Produces:
  - `ElectricTargetId` gains `` `torch-${TorchPart}` `` and loses `'slider'` and `` `card-${Card}` ``.
  - `TARGETS_BY_SCENE.torch = ['torch-button', 'torch-cells', 'torch-strip', 'torch-bulb']`.
  - The guide exports:

```ts
export interface TorchCoach { say: string; why: string; target: ElectricTargetId | null; action: ElectricAction | null }
export function torchCoach(state: ElectricState): TorchCoach | null; // null outside 'torch' or once stageComplete
```

  - The coach per phase, with `fault = torchFault(state)`:

| Phase | say | why | target | action |
|---|---|---|---|---|
| press | "Press the torch button" | round 0: "This torch will not light. Watch the beads when you press it."; rounds 1–2: "Here is another torch that will not light." | `torch-button` | press-torch |
| find | "Which part stopped the current? Tap it." | cell: "No beads move at all. Which part gives the push?"; otherwise "Look where the beads stop." | `torch-${FAULT_PART[fault]}` when `misses >= 2`, else null | null |
| fix | FIX_SAY[fault] (the spec's three button labels) | the spec's why line for the fault | `torch-${FAULT_PART[fault]}` | fix-torch |
| retest | "Press the button again" | "Is the path complete now?" | `torch-button` | press-torch |
| lit (round < 2) | "Next torch" | the round's DONE line | null | next-torch |

  - `stepsFor('torch')` gives the three "Torch N: find and fix the fault" steps. Step N is done when its evidence id is recorded.
  - `arrowFor('torch')` is the coach target as a one-element array, or null.
  - `questionFor` for torch in `find` gives `{ label: 'Which part stopped the current? Tap it.', arrow: coach target ? [target] : [] }`.
- Input:
  - `actionForTarget('torch-button')`:
    - in press or retest → press-torch;
    - in find → inspect-part button;
    - otherwise null.
  - `torch-<part>` for the other parts:
    - in find → inspect-part;
    - in fix, if it is the faulty part → fix-torch;
    - otherwise null.
  - `choicesFor('torch')` in `find` gives four choices `look-<part>` with labels "Look at the cells", "Look at the strip",
    "Look at the button", "Look at the bulb", and icons `torch-<part>`. In every other phase it gives `[]`.
- Sounds for `'torch'`:
  - press-torch into find → `['switch']`;
  - into lit → `['switch', 'bulb-on', 'correct']`;
  - right inspect → `['select']`;
  - fix → `['snap']`;
  - next → `['tick']`;
  - wrong → `['try-again']`.
  - Delete the `'slider'` sound if nothing else uses it.

- [ ] **Step 1: Write the failing tests.**
  - Guide:
    - `'the torch coach walks one round'` checks say, why and action for press, find, fix, retest and lit in round 0, with the exact strings above.
    - `'two misses point the arrow at the faulty part'`: after 2 wrong inspects in round 1, `torchCoach(...).target` is `'torch-strip'` and `guideFor(state).arrow` is `['torch-strip']`.
    - `'station 4 is called Fix the torch'`.
  - Input:
    - `'torch taps act only in their phase'`, with a table of phase × target → action/null. This is Review Focus 3.
    - `'find offers four look buttons'`.
  - Sounds: `'torch sounds'`, a table of transitions → cue list.
  - Delete the slider and card tests.

- [ ] **Step 2: Run them.** Run `npx vitest run tests/unit/electric-lab-guide.test.ts tests/unit/electric-lab-input.test.ts tests/unit/electric-lab-sounds.test.ts`.
  Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run them again.** Same command. Expected: PASS.

### Task 4: Scene adapter for the torch

**Files:**
- Modify: `apps/web/lib/electricLabScene.ts`:
  - `STATIONS`: `'s4-torch'` replaces `'s4-resistance'`.
  - `FOCI`, `VR_REACH` and `PIXI_SPOT`: rename the key to `torch`. Keep the values unless the Task 1 renders show the torch off-frame.
  - `NODES['s4-torch']`: the offline fallback. Fill it from the exported centres; print them with the models test's GLB reader.
  - Remove `CARD_NODES`, `NEEDLE_DEGREES` and the station 4 card, slider and needle code.
  - `HALO_ANCHORS`: `'S4_Torch_Halo'` replaces `'S4_Bulb_Halo'`.
  - Add the new station 4 block and the station 4 part of `apply(state)`.
- Test: `tests/unit/electric-lab-scene.test.ts`

**Interfaces:**
- Consumes: Task 2's `torchFault`, `torchOn` and `stationCircuit`. Task 3's `torch-*` target ids.
- Produces (behaviour that `apply(state)` sets every call):
  - **Flow loops.** `flow.setLoop('s4-1' | 's4-2' | 's4-3', [pathOf('S4_Torch_PathN_Path')])`. Loop k is visible when
    `k <= beadPaths`. The level is 3 on all loops when lit; otherwise 0, still beads. This is a ruling: `currentFlow` has
    no "run up and stop" mode, so the beads before the break stand still.
  - **Faulted parts.**
    - `S4_Cell_Flat` sits in the torch while the cell fault is unfixed. After the fix (round ≥ 1, or round 0 in
      retest/lit), `S4_Cell_Fresh` takes its exported position and `S4_Cell_Flat` takes the spare's tray position.
    - `S4_Bulb_Broken` and `S4_Bulb_New` swap the same way for the bulb fault.
    - `S4_Strip_Bent` is visible when the contact fault is unfixed; `S4_Strip_Fixed` otherwise.
    - The strip is drawn bent only in round 1 before its fix. In round 0 the strip is fixed and the cell is flat. In
      round 2 the cell is fresh and the strip is fixed.
  - **Button and glow.** `S4_Button` sits at off + 0.03 m along its local long axis when `torchOn(state)`. It moves at
    0.15 s ease, or snaps with reduced motion. `setLit('S4_Torch_Glow', 'S4_Torch_Halo', bulbLit)` runs, and
    `S4_Torch_Beam.visible = bulbLit`.
  - **Break marker.** `S4_Marker` sits at the break when on with a fault:
    - contact: the end of Path1;
    - bulb: the end of Path2;
    - cell: `S4_Cell_Flat`'s centre.
    It is hidden otherwise.
  - **Pick targets.** `targetObjects` has `torch-cells` (a box around `S4_Cell_Back` ∪ `S4_Cell_Flat` as placed),
    `torch-strip`, `torch-button` and `torch-bulb`. Each is a `proxy` box from `centreBox` with a 0.01 m margin.
  - **Name tags.** `nameTexture` sprites `label-torch-<part>` read "Cells", "Strip", "Button", "Bulb". They are visible
    only in the torch scene. In the `fix` phase the faulty part's tag reads its fault instead: "Flat cell", "Gap" or
    "Broken bulb".
  - Ruling: the spec says the found part is "shown close up". I read this as the fault tag, the red marker, and the
    oversized torch's visible fault (the empty gauge, the gap, the snapped filament). The camera does not move: a
    camera move hurts VR comfort, and the 0.5 m torch is already readable from CAM_S4. Cost if wrong: one camera ease
    in the viewer, added after the owner sees the screenshots.

- [ ] **Step 1: Write the failing tests.** Add `describe('station 4 torch', …)` to `tests/unit/electric-lab-scene.test.ts`,
  using the file's existing fallback loader:
  - `'round 1 pressed: dark, no beads, marker on the flat cell'`.
  - `'round 2 pressed: beads only on path 1, strip bent, marker at the gap'`.
  - `'round 3 pressed: beads on paths 1–2, broken bulb in the torch'`.
  - `'lit: glow and beam on, all three loops moving'`.
  - `'fixed parts stay fixed in later rounds'`: in round 2, `S4_Cell_Fresh` is at the torch slot.
  - `'reset puts the flat cell back'`. This is Review Focus 1.
  - `'returning to the station redraws its phase'`: apply a round-2 state, then a `uses` state, then the round-2 state
    again. Loop visibility matches round 2. This is Review Focus 4.
  - `'reduced motion: button snaps and lit beads still show'`. This is Review Focus 5.
  - `'the four torch parts have picks and name tags'`.

  Replace the old station 4 card/slider tests and the `'s4-resistance'` fixtures.

- [ ] **Step 2: Run them.** Run `npx vitest run tests/unit/electric-lab-scene.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the behaviour above.

- [ ] **Step 4: Run them again.** Same command. Expected: PASS. Then run
  `npx vitest run tests/unit/electric-current-lab-models.test.ts`. Expected: PASS.

### Task 5: Viewer coach card and the e2e walk-through

**Files:**
- Modify: `apps/web/components/simulations/ElectricLabViewer.tsx`:
  - `SCENE_TITLES.torch = 'Fix the Torch'`.
  - `FLOW_LOOPS.torch = ['s4-1','s4-2','s4-3']`.
  - `VR_HINTS.torch = 'Point at the torch button, then at the part that stopped the current.'`
  - `EVIDENCE_WORDS`:
    - `'torch-cell-fixed'`: 'A flat cell cannot push charge';
    - `'torch-contact-fixed'`: 'A gap breaks the path';
    - `'torch-bulb-fixed'`: 'A broken bulb breaks the path inside it'.
    - Drop the three resistance entries.
  - Remove `CARD_WORDS` and the `select-card` tray label.
  - `coachFor` returns the torch coach as well.
  - The torch coach card goes in the same `electric-lab-coach` section, with `data-testid="torch-coach"`. It shows:
    - say (`strong`) and why (`small.electric-lab-coach__why`);
    - the primary button `data-testid="coach-step"` when `action` is set;
    - in `find`, the four `choicesFor` buttons (`data-testid="look-<part>"`), each with `spotProps('torch-<part>')`;
    - then Hint / Reset / Show me.
  - `arrowFor` uses `[coach.target]` when it is set.
  - `hudContent` for torch: body = say + " " + why.
- Test: `tests/e2e/electric-current-lab.spec.ts`

**Interfaces:**
- Consumes: Task 3's `torchCoach`, `TorchCoach` and `choicesFor`.

- [ ] **Step 1: Write the failing e2e test.** `'station 4: fix the torch'` reaches the torch the same way the station 3
  test reaches materials. In round 1:
  - click `coach-step` ("Press the torch button");
  - click `look-bulb` and expect the feedback "This part looks fine. Look where the beads stop.";
  - click `look-cells`;
  - expect `coach-step` to read "Put in a fresh cell", click it;
  - click `coach-step` ("Press the button again");
  - click "Next torch".

  Round 2 goes the same way via `look-strip` and "Press the strip back". Round 3 goes via `look-bulb` and "Fit a new
  bulb". At the end, expect the Continue button. In the existing scene loop (line ~119), replace `'resistance'` with
  `'torch'`.

- [ ] **Step 2: Build and run.** Stop the :3000 preview, run `next build`, then `next start --port 3030` in the
  background. Run `XR_BASE_URL=http://127.0.0.1:3030 npx playwright test tests/e2e/electric-current-lab.spec.ts`.
  Expected: the new test FAILS; the others pass.

- [ ] **Step 3: Implement** the viewer changes.

- [ ] **Step 4: Run them again.** Rebuild and re-run the same command. Expected: 8/8 PASS.

- [ ] **Step 5: Visual check.** Make headless muted screenshots of round 2 pressed (beads stopping at the gap, marker,
  tags, coach card) and of the lit torch. Use a scratchpad script modelled on `shot3.cjs`. Send both to the owner.

### Task 6: Curriculum, narration, reports and full gates

**Files:**
- Modify `packages/simulation-content/src/implemented/existing.ts`: the stage at line ~497 becomes
  `stage('torch', 'Fix the Torch', 'Press the button, find the part that stopped the current and fix it, three times.', ['press-torch', 'find-fault', 'fix-fault'], undefined, <narration[6]>)`.
- Modify `packages/simulation-content/src/modules.ts` (~lines 915–950):
  - **summary:** replace "see how resistance dims a bulb" with "find and fix the fault in a broken torch".
  - **conceptIds:** remove `'concept-resistance'`.
  - **learningObjective:** replace "relate wire length and thickness to resistance" with "find why a torch does not light".
  - **visualizationStrategy:** replace "a resistance rig with three wire cards and a meter" with "a big see-through torch with spare parts".
  - **interactionStrategy:** replace "slide between wire cards" with "press a torch button, find and fix three faults".
  - **imaginationHelperStrategy:** remove "slow down through a long thin wire and".
  - **cue id:** rename `'cue-electric-resistance-004'` to `'cue-electric-torch-004'`.
- Modify `packages/simulation-content/src/curriculum.ts`: remove `'concept-resistance'` from the c7 chapter (line ~845)
  and the c7 course (line ~1094). Remove `'resistance'` from the c7 course `searchKeywords`. Leave the concept itself:
  other simulations use it.
- Modify `tests/unit/electric-lab-registration.test.ts`:
  - drop `'concept-resistance'` from the concept list;
  - add `expect(module.conceptIds).not.toContain('concept-resistance')` for the electric module.
- Regenerate: `npm run build:packages && npm run web-catalog:generate`, the quality data
  (`node --import tsx scripts/generate-simulation-quality-data.ts`), and the report with `python`, as in the chapter
  plan's Task 9.
- Narration:
  - write `apps/web/public/narration/<narrationKey(line)>.mp3` for lines [6] and [7];
  - delete the two old resistance clips, after `grep` shows no other reference to their keys.
  - Ruling: the spec asks for quiz question 4 audio to be regenerated. The lab never speaks quiz questions (only
    `narrationFor` lines play), so no clip is keyed to Q4. Nothing to regenerate. Cost if wrong: one more clip.
- Modify `docs/releases/electric-current-blender-scene.md`:
  - the s4 row becomes `s4-torch.glb` with the models test's numbers;
  - the resistance mentions (lines 13, 100, 218) become torch text.
- Append to `.superpowers/sdd/2026-12-08-electric-current-chapter/progress.md`: the torch rulings, and close the item
  "Open: resistance replace-or-remove".

- [ ] **Step 1: Write the failing test.** Run the registration change above:
  `npx vitest run tests/unit/electric-lab-registration.test.ts`. Expected: FAIL, the module still lists `concept-resistance`.

- [ ] **Step 2: Update the content** and regenerate. Run the same command. Expected: PASS.

- [ ] **Step 3: Narration wording.** Show the owner narration lines [6] and [7] exactly as they stand in
  `ELECTRIC_NARRATIONS`. **STOP until the owner approves the wording**, then apply any edits. The test changes come
  first: update the stage narration string and the narration test.

- [ ] **Step 4: Generate the clips.** For each approved line, compute the key with
  `node --import tsx -e "import('./apps/web/components/simulations/narrationAudio.ts').then(m=>console.log(m.narrationKey(process.argv[1])))" "<line>"`,
  then run `python -m edge_tts --voice en-IN-NeerjaExpressiveNeural --rate=-12% --pitch=-2Hz --text "<line>" --write-media apps/web/public/narration/<key>.mp3`.
  Then run `npm run narration:validate:manifests`. Expected: "Validated 46 narration manifests", with recorded equal to captioned.

- [ ] **Step 5: Full gates.**
  1. `npx vitest run`. Expected: all pass.
  2. `cd apps/web && npx tsc --noEmit`. Expected: clean.
  3. `npm run reports:validate`, and `python scripts/check_simulation_quality_reports.py`. Expected: pass.
  4. Electric e2e on :3030. Expected: 8/8.
  5. `grep -rn "resistance" apps/web/lib/electric* apps/web/components/simulations/ElectricLabViewer.tsx tests/unit/electric-lab-* tests/e2e/electric-current-lab.spec.ts`.
     Expected: no hits.

  Afterwards, kill my :3030 process by PID after checking its command line, then restart the :3000 preview.
