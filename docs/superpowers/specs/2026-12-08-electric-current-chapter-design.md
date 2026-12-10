# Electric Current: playable chapter design

Status: draft for owner approval (2026-12-08). Branch `claude/electric-current`.

Inputs:

- The owner's brief: `docs/superpowers/specs/2026-12-08-electric-current-brief.md`.
- The approved Blender scene and GLB kit: `docs/releases/electric-current-blender-scene.md`.
- The rules: `docs/simulation-design/simulation-authoring-standard.md` and
  `docs/simulation-design/xr-school-design-language.md`.

Where the brief and the design language disagree, the design language wins (owner instruction).

## 1. Intent

A Grades 6–7 chapter, "The Mystery of the Missing Current", playable in the browser and on Meta Quest. A lamp in
the lab will not light. The learner becomes a junior circuit investigator and works through six stations:

1. What current is.
2. Building a circuit.
3. Conductors and insulators.
4. Resistance.
5. Electricity in everyday life.
6. Safety.

A five-question quiz closes the chapter.

**Why the owner wants it, in their words:** current must be *seen* moving. The owner asked for "moving
particles to represent current or maybe glowing line so that there also visual understanding and highlight how
the current is moving stopping etc." The chapter "should not look like just text book pages or some scene
[that] just explains". The activities must be hands-on: "switch on off or maybe add components to complete
circuit".

This is also the first chapter built on the XR School design language with Pixi as the guide. The shared pieces
it introduces (Pixi, moving current) are meant to be reused by later chapters.

## 2. Goals, non-goals, anti-goals

**Goals**

- Current is shown as yellow beads moving along the wires in conventional direction (+ through the external
  circuit to −), on a faint glowing path.
  - When a circuit opens, every bead stops at the same moment and the glow fades. Nothing drains out of the
    cell, and no bead "runs out".
  - Brighter current means faster beads, a brighter bulb and a higher needle. Values are qualitative and
    never shown as numbers.
- Every station is something the learner *does*, and each response is visible immediately.
- Station times follow the brief, and the whole chapter takes about 8.5–10 minutes (section 5). The owner asked
  that each station "follows the guidelines" of its time.
- Browser (mouse, touch, keyboard) and Quest (ray select and direct grab) reach the same actions, evidence and
  feedback.
- The chapter stays within the Quest Baseline budget: 72 FPS, at most 120 draw calls and at most 250k triangles.

**Non-goals**

- Ohm's law, numeric current or voltage values, series and parallel circuits.
- Free-form circuit building with any number of parts (station 2 has three fixed slots and three wires).
- Electron drift as the main model. It is mentioned once, in station 1's explanation, as opposite to the
  arrows (brief, science accuracy).
- Household mains as a circuit to build or touch.

**Anti-goals** (failures even if it works)

- Text-heavy panels that tell instead of show.
- Any shock effect, frightening sound, or interaction with the socket or the damaged cable.
- Beads that imply charge is used up, or that flow from the battery to fill an empty wire.
- A learner stuck at a station. Two wrong tries always lead to an offered "Show me".
- Colour used alone to signal +/− or conductor/insulator (icons and HUD labels go with it).

## 3. Constraints

- **Science** (brief section 1):
  - Current is the flow of electric charge.
  - Conventional direction is used throughout.
  - A bulb lights only on a complete conducting path.
  - Brightness is an approximate indicator only.
  - Dry wood and glass are insulators in ordinary classroom conditions; moisture can change this (said once in
    station 3).
- **Safety:**
  - Only virtual low-voltage cell circuits.
  - The socket and damaged cable are warning-only props.
  - Safe choices are rewarded, and the safe answer is always "stay away and tell an adult".
- **Design language:**
  - Pixi is the only guide.
  - The purple marker ring shows the next thing to do.
  - Brand-purple HUD.
  - `sci-energy` yellow for current and light, `sci-heat` orange for heat. Magnetism has no science colour, so it
    is shown physically.
  - No words in the 3D world; the HUD carries text.
- **Authoring standard:**
  - The lesson rules are a pure reducer.
  - Each stage has one action and one evidence gate. Unknown actions never advance.
  - The domain logic is pure and deterministic.
  - The scene module owns no renderer, loop, audio or input.
  - One shared sound manager.
  - Captions are always available.
  - Reduced motion is supported.
  - Initialisation and disposal are transactional.
  - Tests are required at every boundary.
- **Budget:** the GLB kit is 179.5k triangles and 115 draws. Runtime additions (beads, halos, the HUD and Pixi's
  extra faces) must stay within 5 more draws.
  - **Beads:** one `InstancedMesh` for every bead in the room, and one for every arrow cone.
  - **Halos:** one shared additive sprite material, so they draw as one batch.
- **Narration:** speaker Pixi, locale `en-IN`. Audio is generated only after the owner approves; until then
  captions and the `browserTts` fallback are used.
- **Repository rules:**
  - Commit only when the owner asks.
  - Never push to `main`.
  - Release work goes through a PR from the `tahir-faraz` fork to `Amritesh/xr-school`.

## 4. Approaches

Three ways to build this were considered.

1. **Follow the Combustion lab's shape (chosen by the owner).**
   - Electric Current gets its own viewer and lesson, scene, input, guide and sound modules, on the shared
     runtime parts the Combustion lab already uses. The new reusable pieces are written for reuse from the
     start: the Pixi module, and the current-flow and circuit modules.
   - The proven Quest patterns carry over (facing, one-hand grab, Show me, reset, finish chapter), and the
     released Combustion lab is not touched.
   - The cost is some repeated viewer setup.
2. **Extract a shared "station lab" framework first**, move the Combustion lab onto it, then build this chapter
   on top.
   - This is the cleanest base for future chapters.
   - It is rejected for now: it rewrites and must retest a released lab, delays this chapter by days, and the
     right framework is clearer once a third chapter exists.
3. **Station 2 without component placement ("wire it up" only).**
   - Considered for station 2 and rejected by the owner, who chose building from a tray (B) because the brief
     asks the learner to put components into the loop.

## 5. Chapter flow and time budget

The first run takes the stations in story order. After each station Pixi offers the next one, the same pattern
as the Combustion lab. After the quiz, free-explore mode lets the learner revisit any station from the HUD
station list, without scoring.

| # | Station (stage id) | Target | Learner actions (each one is a gate) |
| --- | --- | --- | --- |
| 1 | What is current? (`current`) | 60–75 s | Flip the giant cell's switch; trace the loop (point at cell, lamp and back); answer: which picture shows a complete path |
| 2 | Build a circuit (`build`) | 90–120 s | Place cell, switch, bulb in their slots; snap three wires; close the switch (bulb lights); open it (everything stops) |
| 3 | Conductors and insulators (`materials`) | 90 s | Test copper, test rubber, test two more of the learner's choice; sort every sample into a tray |
| 4 | Resistance (`resistance`) | 90 s | Predict which card dims the bulb most; test the three cards with the slider; answer one check |
| 5 | Electricity around us (`uses`) | 60–90 s | Switch on each of four exhibits; match each to light, movement, heat, magnetic effect |
| 6 | Safety (`safety`) | 60–90 s | Four scenario cards, choose the safe action each time |
| 7 | Quiz (`quiz`) | ~60 s | The brief's five questions |

**Time protection:**

- Every Pixi line is one or two short sentences, captioned in the HUD.
- After two wrong tries on any step, Pixi offers "Show me", which plays the correct move as a short ghost
  animation and then hands control back.
- The HUD has Show me, Hint, Reset station and Replay narration at all times. These are the same controls as in
  the Combustion lab.

## 6. Stations in detail

The node names in this section are in the shipped GLBs (`apps/web/public/models/electric-current-lab/`); a
test pins them.

### 6.1 Station 1: What is current?

**Start:** the big loop and lamp are dark and the beads rest in the tubes. Pixi (curious face, `PixiSpot_S1`)
says the lamp in the lab won't light, and asks the learner to see how a working one does it.

**Actions:**

1. Select `S1_BigCell` to close its circuit. The beads move along `S1_Front_Core_Path` and
   `S1_Back_Core_Path`, the arrow cones point + to −, `S1_Lamp_Glow` brightens and the halo appears at
   `S1_Lamp_Halo`.
   - Selecting the cell again opens the circuit, and everything stops together. The cell works as a toggle.
2. Trace the path: select the cell, the lamp, then the cell again (the marker ring moves cell → lamp → cell).
   Each select lights up that part of the path.
3. Learning check (HUD): "Which loop lets the lamp glow?" Two pictures are drawn in the HUD panel: a closed loop
   and a loop with a gap. A wrong answer gets "Look for a gap in the path", and the learner tries again.

**Explain (narration):** this is the brief's scene 1 text. One more line says the beads are a way of picturing
charge (you can't see it inside a real wire), and that in metal wires the electrons actually drift the other
way.

**Evidence:**

- `current-observed`: the beads moved after the switch closed.
- `path-traced`: all three trace steps done.
- `complete-path-identified`: answered correctly.

### 6.2 Station 2: Build a circuit (option B)

**Start state:**

- The board is empty except three glowing slot outlines (cell, switch, bulb) and a tray beside it holding
  `Battery`, `Switch` (with `Switch_Lever`) and `Bulb` (with `Bulb_Glow`).
- Wires `Wire_A`, `Wire_B` and `Wire_C` lie loose beside the board. They are drawn from their `_Path` points
  as runtime tubes, so their ends can move.
- `S2_SpareLead` is set dressing and cannot be used.

**Actions:**

1. **Place the parts.** Grab or select each component and put it in its slot.
   - The snap radius is generous: about 8 cm in VR and a click on the slot in the browser.
   - A component dropped anywhere else slides back to the tray.
   - Slots are keyed by icon: cell, switch and bulb symbols in the HUD, and the slot outline shape. A part only
     snaps into its own slot.
2. **Wire the loop.** Each wire end snaps to a terminal snap point within about 6 cm:
   - battery posts: `Battery_PositiveTerminal_SnapPoint`, `Battery_NegativeTerminal_SnapPoint`;
   - switch posts: `Switch_TerminalA/B_SnapPoint`;
   - bulb posts: `Bulb_TerminalA/B_SnapPoint`.

   The hovered terminal highlights and a click sounds.
   - In guided mode (the first run), a dotted ghost wire shows the next missing connection.
   - In free mode it doesn't.
   - Any terminal pairing that forms a loop through all three parts counts.
3. **Close the switch.** If the loop is complete, the beads flow on all three wires, the bulb lights and a
   chime plays. Otherwise Pixi says where the break is and the gap pulses.
4. **Open the switch.** Every bead stops together, the bulb fades and a quiet off cue plays. Pixi links this
   back to the lamp that wouldn't light in station 1.

   *Owner, please check:* the brief's story says the broken lab lamp is a missing current. Linking it to the
   station 2 circuit like this is my reading of that.

**Mistakes:**

- **A wire straight from + to −** (the bulb is skipped): the domain reports `short`. The cell tints orange
  (`sci-heat`), the beads run fast in that wire only, and Pixi says this makes the cell hot and wastes it, so
  the wire should go through the bulb. The learner moves the wire.
  - There is no spark or sound beyond a soft warning tone.
- **A loose or dropped wire end** slides back, or stays loose on the board.

**Evidence:**

- `components-placed`.
- `circuit-closed-lit`: the domain says closed, the switch is closed and the bulb is lit.
- `circuit-opened-stopped`.

### 6.3 Station 3: Conductors and insulators

The tester is already wired: `S3_ClipLeft` and `S3_ClipRight` sit on the S3 leads (`S3_Lead1/2/3_Path`), and
`S3_InTest_Copper` starts in the clips with the bulb lit, as in the render.

**Actions:**

1. Take the copper out (the bulb goes off and the beads stop), then put it back (they light and move). This is
   the "test copper" step.
2. Test the rubber block: beads still, bulb dark.
3. Test any two more from the rack:
   - `S3_Sample_Aluminium` and `S3_Sample_SteelNail` are conductors;
   - `S3_Sample_PlasticRuler`, `S3_Sample_DryWood` and `S3_Sample_GlassRod` are insulators.
4. Sort every sample (all seven) into `S3_Tray_Conductor` or `S3_Tray_Insulator`.
   - Untested samples can be sorted by prediction.
   - A wrong tray slides the sample back with "Try it in the tester first".
   - The trays carry the bolt and crossed-bolt icons, and the HUD names them.
   - `S3_Sorted_CopperStrip` and `S3_Sorted_Eraser` are pre-sorted examples and cannot be moved.

**Explain:** the brief's scene 3 text, plus the moisture line.

**Evidence:**

- `copper-tested`.
- `insulator-tested`.
- `two-more-tested`.
- `all-sorted-correctly`.

### 6.4 Station 4: Resistance

**Setup:** the supply is fixed (no control for voltage). `S4_InCircuit` holds the card currently in the circuit.
The selector `S4_SliderKnob` has three stops that swap the cards in the bay: short-thick, long-thick and
long-thin (`S4_Card_*`).

**Actions:**

1. **Predict (HUD):** "Which card will make the bulb dimmest?"
2. **Test:** move the slider through all three stops. At each stop:
   - the bead speed and the bulb brightness change;
   - `S4_Meter_Needle` swings to a qualitative position;
   - the HUD names the one thing that changed, e.g. "Longer (same thickness)".

   Qualitative levels:

   | Card | Current level |
   | --- | --- |
   | short-thick | high |
   | long-thick | medium |
   | long-thin | low |

3. **Check (HUD):** "For the same material, which has more resistance: a longer or a shorter wire?"

**Feedback:** Pixi compares the result with the prediction ("You predicted the long-thick one, but the thin one
dimmed it more. Thinner means more resistance.") without revealing the answer before the test.

**Evidence:**

- `prediction-made`.
- `all-cards-tested`.
- `length-question-answered`.

### 6.5 Station 5: Electricity around us

**Actions:**

1. **Select each exhibit to switch it on.** It stays on until it is selected again. The beads flow in
   `S5_Electromagnet_LeadA/B_Path` for the electromagnet. The other three exhibits have no visible wiring:
   switching them on is enough, and a pulse runs along the plinth edge.

   | Exhibit | What happens | Sound |
   | --- | --- | --- |
   | Desk lamp | `S5_DeskLamp_Glow` and the light-pool sprite at `S5_DeskLamp_LightPool` | lamp chime |
   | Fan | `S5_Fan_Blades` spins up | soft whoosh |
   | Kettle | `S5_Kettle_Heat`: the ring glows orange, the waves rise, the heat halo appears | hum |
   | Electromagnet | `S5_Electromagnet_ClipsLoose` jump to the nail and become held; off, they drop | bell ding |

2. **Match (HUD):** each device to light, movement, heat or magnetic effect. Each choice has an icon and a label.

**Evidence:**

- `all-exhibits-on`.
- `effects-matched`.

### 6.6 Station 6: Safety

Pixi wears the `careful` face. There are four cards (`S6_Card_wet_hands`, `S6_Card_frayed`, `S6_Card_socket`
and `S6_Card_water`); selecting one opens its scenario in the HUD with three choices. The safe choice is "Stay
away and tell an adult" in a scenario-appropriate wording.

- **An unsafe choice:** a gentle alert tone, and Pixi explains why (no shock depiction). The learner chooses
  again.
- **A safe choice:** a soft reward and a tick on the card.

The socket and frayed cable never highlight as interactable; only the cards do.

**Evidence:** `safety-choice-1` to `safety-choice-4`.

### 6.7 Quiz

The brief's five quick-assessment questions as HUD multiple choice, three options each, with a hint after a
wrong answer. This uses the Combustion lab's quiz pattern. Completing the quiz finishes the chapter, and the
finish screen returns to the chapter page.

## 7. Shared pieces built here

### 7.1 Pixi module (`apps/web/lib/pixi/`)

- Loads `models/pixi/pixi.glb` once per page, and moves one Pixi to the active station's `PixiSpot_*` empty
  (cross-fade under reduced motion).
- Faces the learner on the yaw axis only, and idles with a small bob (off under reduced motion).
- Faces: `happy`, `curious` and `careful`. The `PixiSpot_*` extras give each station's face.
  - The export will add the face glow parts as separate nodes in `pixi.glb` (`Face_happy`, `Face_curious`,
    `Face_careful`). Only one is visible at a time; they share the glow material, so this adds no draws.
  - **Builder task:** change `export_electric_current_kit.py` and the Pixi build in `xrs_style.py` to emit the
    three faces.
- A speaking pulse while narration plays (a scale pulse on the face glow).
- Lives within the design-language budget: 5k triangles and 4 draws (tested).
- API sketch: `createPixi(host) → { placeAt(spotName), setFace(face), setSpeaking(bool), dispose() }`.

### 7.2 Current flow and circuit domain

- **`apps/web/lib/circuit/circuitDomain.ts`** (pure):
  - Input: placed components, wire connections (terminal pairs), the switch state and the inserted sample or card.
  - Output: `{ status: 'closed' | 'open' | 'short', level: 0 | 1 | 2 | 3, litBulbs, gapAt? }`.
  - It rejects unknown terminals and non-finite values, and is deterministic.
  - Reference vectors:
    - every valid loop;
    - a loop with each wire missing;
    - switch open;
    - a short across the cell;
    - each sample;
    - each resistance card.
- **`apps/web/lib/circuit/currentFlow.ts`** (scene helper):
  - Takes polylines from `_Path` extras (glTF Y-up), or wire tubes built at runtime.
  - Moves beads along a loop at `level`-scaled speed. They stop together when the level becomes 0, and start
    together when it returns, with the same easing as the look-test clip.
  - One `InstancedMesh` for every bead in the room and one for arrow cones, a shared unlit `sci-energy`
    material, and a faint glow line per active wire.
  - Under reduced motion, beads stay still and the glow line alone shows the current.

## 8. Lesson, input, guide, sound and viewer modules

These are the same files as the Combustion lab, renamed:

- `electricLabLesson.ts`: pure reducer, stages from section 5, action and evidence gates.
- `electricLabScene.ts`: scene adapter; maps lesson and domain state to GLB nodes, beads and Pixi.
- `electricLabInput.ts`: ray select, direct grab and snap, mapped to normalised action IDs.
- `electricLabGuide.ts`: step checklist, marker-ring target, Show me sequences.
- `electricLabSounds.ts`: synthesised cues through the shared sound manager.
- `ElectricLabViewer.tsx`: page component.

Normalised action IDs:

| Station | Action IDs |
| --- | --- |
| 1 | `toggle-big-cell`, `trace-cell`, `trace-lamp`, `trace-return`, `answer-complete-path` |
| 2 | `place-battery`, `place-switch`, `place-bulb`, `connect-wire:<wire>:<end>:<terminal>`, `toggle-switch` |
| 3 | `test-sample:<id>`, `sort-sample:<id>:<tray>` |
| 4 | `predict-dimmest:<card>`, `select-card:<card>`, `answer-length` |
| 5 | `toggle-exhibit:<id>`, `match-effect:<id>:<effect>` |
| 6 | `safety-choice:<n>:<option>` |
| Quiz | `answer:<option>` |
| All stations | `reset-station`, `show-me` |

Keyboard follows the Combustion lab's focus-and-commit path: Tab cycles authored targets, Enter commits.
Placement and wiring then become "choose the target, choose the destination".

**Sounds** (all synthesised and quiet, as in the brief's cue sheet):

- wire snap click, switch click;
- bulb-on chime, quiet off cue;
- sample tick, correct and try-again cues;
- slider tick and needle movement;
- fan whoosh, lamp chime, heater hum, bell ding;
- calm safety alert.

There are no arcing or shock sounds.

## 9. Registration

- **One canonical class:** slug `c6-ch12-a01-electricity-and-circuits` under CBSE Class 6 Chapter 12
  "Electricity and Circuits". The route page uses `SimulationRoutePage`, as in the Combustion lab.
- **Class 7 Chapter 17** "Electric Current and Its Effects" lists the same class. It is not an alias and not a
  second class. Whether the curriculum graph allows one module in two chapters is an open builder question:
  if it doesn't, the class links from the Class 7 chapter page.
- **The curriculum graph** gains:
  - the two chapters;
  - concepts: reuse `concept-electric-current`, `concept-closed-circuit` and `concept-resistance`, and add
    `concept-conductor-insulator` and `concept-effects-of-current`;
  - the module record, the implemented definition (7 stages, narration speaker "Pixi"), the viewer key and the
    catalog card.
- **Regenerated:** the catalog, search, quality data and report. The released count goes up by one in the
  scripts and contract tests, as in commit `ad8dd0a`.
- `expectedDurationMinutes`: 10. `publicationStatus` / `evidenceMaturity`: `released` / `internalQA`.

## 10. Tests

- Model kit: already present (`tests/unit/electric-current-lab-models.test.ts`); extend it for the Pixi face
  nodes.
- **Domain:**
  - all circuit reference vectors;
  - samples and cards;
  - invalid input;
  - determinism.
- **Lesson:**
  - each gate;
  - skip rejection;
  - two-wrong-tries "Show me" offer;
  - reset station;
  - free-explore after completion;
  - completion versus mastery.
- **Scene:**
  - bead start and stop timing follows the domain level;
  - Pixi placement and face per station;
  - target registration;
  - pause and resume;
  - rollback and disposal.
- **Input:** mouse, touch, keyboard and Quest dispatch the same action IDs; snap radii.
- **Narration:** cue IDs, captions, hashes and the fallback (`npm run narration:validate`).
- **Registration and route:** canonical route, chapter listing.
- **Playwright:**
  - launch;
  - build the circuit in station 2 (place three parts, three wires, toggle the switch);
  - captions;
  - restart;
  - completion.
- `npm run verify` passes.

## 11. Left to the builder

- Exact snap radii, bead spacing and speed (start from the clip: 0.10 m/s, 21 markers on a 1.45 m loop) and
  ease timings.
- HUD layout of the two station 1 pictures and the station 5 matching panel, within the design language HUD
  rules.
- Final Pixi line wording, kept to one or two sentences each and scientifically checked against section 3.
- Whether wires in station 2 are runtime tubes (needed so their ends can move) or the exported meshes bent by
  bones. Runtime tubes are the default.

## 12. Not in this design, needs the owner later

- Generating Pixi's narration audio (an online voice service): ask first.
- Quest device testing and the performance record. The chapter cannot claim device evidence until a recorded
  headset session.
- The PR to `Amritesh/xr-school`, after the owner asks for the commit.
