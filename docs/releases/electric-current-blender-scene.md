# Electric Current: Blender lab scene and playable chapter (design-language test chapter)

The Grades 6–7 chapter "The Mystery of the Missing Current", built from the owner's chapter brief
(`docs/superpowers/specs/2026-12-08-electric-current-brief.md`). It is the first chapter built on the
XR School design language (`docs/simulation-design/xr-school-design-language.md`), with Pixi as the guide.

The master Blender scene was approved first; the playable web/XR chapter built on it is described under
"Playable chapter" below.

- **Branch:** `claude/electric-current` (built on `claude/design-language`, PR #20).
- **Curriculum fit:** CBSE Class 6 Chapter 12 "Electricity and Circuits" (cells, circuits, conductors and
  insulators) and Class 7 Chapter 17 "Electric Current and Its Effects" (heating and magnetic effects). Station 4
  was resistance in the first build; the owner replaced it with "Fix the torch" (resistance is not in the
  Class 6–7 syllabus). Registered as `c6-ch12-a01-electricity-and-circuits`.

## Build

```sh
BLENDER="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" sh scripts/blender/build-electric-current-lab.sh --render --samples 128
```

- `scripts/blender/fetch_electric_current_sources.py` downloads the CC0 Poly Haven models into
  `tmp/electric-current/sources/` (gitignored) and writes `SOURCES.json` with author, URL and licence.
- `scripts/blender/build_electric_current_lab.py` builds `tmp/electric-current/electric_current_lab.blend`.
  With `--render` it also writes one preview per camera into `tmp/electric-current/renders/`. `--only CAM_S3`
  renders one camera.
- `scripts/blender/xrs_style.py` is the shared Blender side of the design language: tokens, the material
  library, Pixi (with the new `careful` face) and the signature marker. Later chapter kits import it.
- Blender 5.2, Cycles on the GPU, Standard view with Medium High Contrast. A full rebuild with 10 renders
  at 128 samples takes about 6 minutes on the RTX 4070.

## Layout (Blender Z up, metres)

The learner starts at (0, -1.8) facing +Y. Every station's front faces that point.

| Collection | Station | Where | Contents |
| --- | --- | --- | --- |
| `S1_CurrentFlow` | 1. What is electric current? | Hero bench at the back | Giant cell (+ to the back) and a big lamp joined by two clear tubes with a copper core. Yellow charge beads and arrow cones show conventional current from + through the lamp back to −. A torch nearby. Marker on the cell |
| `S2_CircuitKit` | 2. Build a circuit | Front left | Base board, two-cell holder with red (+) and black (−) posts, toggle switch, bulb in holder. `S2_State_Open`: switch open, bulb off, black lead loose, dotted ghost path to the − post, marker there. `S2_State_Closed`: switch closed, bulb lit, beads on all leads |
| `S3_ConductorsTest` | 3. Conductors and insulators | Front right | Test circuit with two crocodile clips holding a copper strip (bulb lit). Sample rack: aluminium, steel nail, plastic ruler, rubber block, dry wood, glass rod. Conductor tray (lit-bolt icon) and insulator tray (crossed-bolt icon) |
| `S4_TorchStation` | 4. Fix the torch | Left, by the windows | A 0.5 m see-through torch on a cradle: two cells (one flat, with an empty gauge), spring, top contact strip (bent and fixed variants), slide button, bulb with a visible filament (whole and snapped variants), reflector, beam. A spares tray with a fresh cell and a new bulb |
| `S5_Appliances` | 5. Electricity around us | Right | Four pedestals: desk lamp (light), table fan (movement), kettle on a heating plate with a heat ring and heat waves (heat), electromagnet holding paper clips with a bell dome (magnetic effect) |
| `S6_SafetyStation` | 6. Be a safety expert | Front wall, behind the learner | Hazard sign, warning-only three-pin socket, frayed cable behind a clear barrier, pictograms (keep dry, water warning, ask an adult), four scenario cards (wet hands, frayed cable, socket, near water) |
| `00_Environment` | – | Room | Lilac classroom, wood floor, three windows, back-wall board drawing the circuit as symbols (no words), wall shelves, books, microscope, plants, clock, ceiling lights and an everyday ceiling fan |
| `06_UI_Reference/Pixi_Poses` | – | – | One Pixi per camera: hero (happy wave), S1 curious point, S2 curious point, S3 happy, S4 curious, S5 happy, S6 careful. The runtime moves one Pixi between these spots |
| `07_Lighting_Camera` | – | – | Sun through the windows, six ceiling fills, three window fills, cameras |

The windows are real glass panes looking out on a sunny garden (an outdoor HDRI). The world shader shows
that garden only to camera rays and rays through glass, so reflections and room light still come from
the shared studio HDRI and the classroom lighting stays as it was. `--ext` sets the garden's brightness
(default 1.3) and `--extrot` turns it in degrees. Window panes use the library glass with a low IOR (1.05),
so they show the garden rather than mirror the lit room.

Owner feedback round 1 (2026-12-08): the bench tops have a calmer, lower-gloss wood (the library `wood`
preset now has softer grain, roughness 0.58, coat 0.08), the cabinet handles are chrome rather than
purple, and the windows show the garden instead of flat glowing panels.

Cameras: `CAM_Hero`, `CAM_Overview`, `CAM_Learner`, `CAM_S1`–`CAM_S6`, `CAM_S2_Closed`.

Named interaction points the brief asks for include `Battery_PositiveTerminal`, `Battery_NegativeTerminal`,
`Switch_Lever`, `Bulb_Emitter`, `Bulb_TerminalA/B_SnapPoint` and `Switch_TerminalA/B_SnapPoint` (sphere
empties at each post).

## Where the brief and the design language differ

The owner asked for the finalized design elements to be kept, so these follow the design language:

- **Pixi is in.** The brief says no character is needed; Pixi is the guide in every chapter (section 5).
- **Brand UI colours.** The brief's blue/cyan interface becomes the brand purple marker and HUD. Current
  and light stay `sci-energy` yellow, as both documents agree. Heat uses `sci-heat` orange.
- **Magnetism has no science colour yet** (section 14), so the electromagnet shows its effect physically
  (paper clips held at the nail) and nothing glows for it.
- **No words in the 3D world.** The back board draws the circuit with symbols; green tick and red cross
  icons pair with HUD captions for closed and open.
- **Two new library presets**, `brushed-metal` (copper, aluminium, steel, nichrome samples) and `rubber`
  (wire insulation, rubber block), added to section 7.2 before use.
- **Real props re-surfaced.** The Poly Haven desk lamp is painted with `painted-metal`, the kettle with
  `chrome` and the bulb with `glass` and `brushed-metal`. The meter and the torch keep their printed
  textures (dial markings, label), which section 7.2 allows.
- **Cells are D size, not AA.** Chunky enough to read and grab in the headset. The demo cell in station 1
  is oversized on purpose.

## Assets

All downloaded assets (models and the window HDRI) are CC0 from Poly Haven; `tmp/electric-current/sources/SOURCES.json` records author,
URL and licence for each. BlenderKit was not used: its downloads need an account login, so the search
went to Poly Haven next, as the brief allows.

| Use | Poly Haven asset |
| --- | --- |
| Bulb in every holder | `lightbulb_01` |
| Light exhibit | `desk_lamp_arm_01` |
| Heat exhibit | `vintage_electric_kettle` |
| Meter (station 4) | `retro_multimeter` |
| Torch (station 1) | `small_plastic_torch` |
| Room ceiling fan | `ceiling_fan` |
| View through the windows | `pretoria_gardens` HDRI (4k) |
| Shelf dressing | `circuit_board`, `book_encyclopedia_set_01`, `vintage_microscope`, `painted_wooden_shelves`, `wooden_display_shelves_01`, `potted_plant_01`, `potted_plant_02`, `wall_clock`, `metal_stool_02`, `mounted_fluorescent_lights` |

Custom-built in the script: battery holder and cells, toggle switch, bulb holder, curve-based leads with
chrome ends, crocodile clips, material samples and trays, the see-through torch and its spare parts, table fan, electromagnet and
bell, all safety props and pictograms, benches, pedestals and the display board.

## GLB kit for the app (Quest)

```sh
BLENDER="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" bash scripts/blender/build-electric-current-kit.sh
```

`scripts/blender/export_electric_current_kit.py` opens the master scene (never saves it) and writes one GLB per
station plus the room and Pixi. `build-electric-current-kit.sh` compresses them with meshopt into
`apps/web/public/models/electric-current-lab/` and `apps/web/public/models/pixi/`, with a `SOURCES.json`
licence record per file. `tests/unit/electric-current-lab-models.test.ts` checks the files, licences, hashes,
budgets, named nodes and wire paths.

| File | Triangles | Draws | Size |
| --- | --- | --- | --- |
| `lab-room.glb` | 40,903 | 22 | 1.74 MB |
| `s1-current-flow.glb` | 13,597 | 9 | 220 KB |
| `s2-circuit-kit.glb` | 26,114 | 25 | 326 KB |
| `s3-conductors.glb` | 23,641 | 20 | 284 KB |
| `s4-torch.glb` | 17,750 | 20 | 202 KB |
| `s5-appliances.glb` | 28,622 | 10 | 379 KB |
| `s6-safety.glb` | 13,110 | 8 | 159 KB |
| `pixi.glb` | 4,962 | 4 | 69 KB |
| **Total** | **179,501** | **115** | **3.9 MB** |

The Quest baseline allows 250,000 visible triangles and 120 draw calls. The whole lab is under both even
when every station is in view; the draw-call headroom is small (5), so the runtime's beads, halos and HUD
should use instancing and shared materials.

What the export does:

- **Decimation.** The Poly Haven plants went from 176k and 70k triangles each to 3–5k, the books from 67k a
  set to 1.5k, the desk lamp from 24k to 3k and the kettle from 15k to 2.5k. Custom meshes are capped at
  500 triangles and Pixi at 5,000 (design language 5.5).
- **Materials.** Library materials collapse into shared vertex-colour materials (matte, metal, glow, clear),
  plus glass (alpha 0.18, no refraction) and Pixi's visor and outline. Pixi has four draws. Wood exports as
  its average colour, without the grain (the grain is procedural in Blender). Poly Haven textures keep only
  the colour map, at 512 px (the meter at 1024 px so the dial stays readable).
- **Current is drawn at runtime.** Beads, arrow cones and lights are removed. Each lead becomes a
  `<lead>_Path` node whose glTF extras hold `path: [x, y, z, ...]` (Y-up, metres) for the beads to travel.
- **Glows.** Bulb halos, the desk lamp's light pool and the kettle's heat halo become empties of the same
  name, scaled to their radius, for additive sprites.
- **Pivots.** `Switch_Lever`, `S4_Meter_Needle`, `S5_Fan_Blades` and `Room_CeilingFan_Blades` keep their
  hinge or hub as the node origin, so the runtime rotates them in place.
- **Station 2.** The closed circuit is the base. `Wire_C_Loose` (the lead lying loose) and `S2_Marker` stay
  as nodes, and the runtime opens the switch and dims the bulb itself. Every terminal keeps its
  `_SnapPoint` empty.
- **Pixi.** `pixi.glb` is the hero pose centred on the origin. `PixiSpot_Hero` and `PixiSpot_S1`–`S6` in the
  room file mark where Pixi floats at each station, with the face for that station in their extras.

## Look-test clip

`scripts/blender/animate_electric_current_clip.py` renders station 2 for 5 seconds: the beads flow from +
through the switch and bulb back to −, the switch flips open and every bead stops at once while the bulb fades,
then it closes and they start together. The playable chapter drives the same motion along the exported paths.

## Playable chapter

- **Route:** `/simulations/c6-ch12-a01-electricity-and-circuits` (the old `/labs/electric-current-lab` preview link
  redirects there). Listed in CBSE Class 6 Science, Chapter 12 "Electricity and Circuits", and in a new CBSE
  Class 7 Science course, Chapter 17 "Electric Current and Its Effects". Finish chapter returns to the Class 6
  chapter. Released count 45 → 46.
- **Code:** `apps/web/lib/circuit/` (circuit domain: open, closed or short, by graph search; current flow: instanced
  beads and arrows plus one glow line, eased per loop), `apps/web/lib/pixi/` (Pixi: faces, bob, speaking pulse,
  moves between `PixiSpot_*`), `electricLabLesson.ts` (pure reducer, evidence, Show me scripts, narration),
  `electricLabScene.ts` (three.js adapter over the GLB kit, with an offline fallback of the same node names),
  `electricLabInput.ts`, `electricLabGuide.ts`, `electricLabSounds.ts` (synthesised, quiet, no spark or shock
  sounds) and `components/simulations/ElectricLabViewer.tsx`.
- **Interaction:** desktop and keyboard pick a part or wire end, then its place (or use the button tray); Quest
  grabs a part or wire end with one hand and drops it near a slot or post. Every station has Show me, Hint and
  Reset; two wrong tries offer Show me. After the quiz every station can be revisited.
- **Narration:** all 14 lines recorded with edge-tts in the catalog voice (Neerja, en-IN, −12 %, −2 Hz) into
  `apps/web/public/narration/`; captions always show. The quiz opening is shared with the Combustion lab.
- **Tests:** 12 unit test files for the chapter (domain, flow, lesson, narration, Pixi, scene, input, guide, sounds,
  models, registration) and `tests/e2e/electric-current-lab.spec.ts` (7 browser journeys).

### Budget measured (production build, desktop Chrome, render stats after each station's Show me)

| Station view | Draw calls | Triangles |
| --- | --- | --- |
| 1 Current | 56 | 64,291 |
| 2 Build (circuit lit) | 61 | 75,886 |
| 3 Materials | 52 | 73,109 |
| 4 Fix the torch (lit) | 58 | 56,484 |
| 5 Uses (all four on) | 37 | 66,355 |
| 6 Safety | 42 | 52,585 |
| Quiz (whole-room hero view) | 103 | 120,514 |

All under the Quest baseline (120 draws, 250,000 triangles). Stations out of view are frustum-culled, so a
station view draws about half the kit; the quiz's wide view of the room is the heaviest, with 17 draws of
headroom. Headset numbers will differ (stereo, Quest GPU) and are not measured.

### Station times (estimate)

Measured from the recorded narration (opening + done line) plus about 5 s per learner action at the fewest
actions each station needs. Not timed with a child.

| Station | Target | Estimate |
| --- | --- | --- |
| Current | 60–75 s | ~66 s |
| Build | 90–120 s | ~87 s (more with any wrong wiring) |
| Materials | 90 s | ~115 s (**over**: seven samples to sort) |
| Fix the torch | 90 s | ~87 s (three rounds of press, find, fix, press; more with wrong taps) |
| Uses | 60–90 s | ~70 s |
| Safety | 60–90 s | ~73 s |
| Quiz | ~60 s | ~67 s |
| **Total** | 10 min | ~9 min |

## Not done yet

- **Not tested on Quest.** Grab-and-drop, the VR HUD, teleport and 72 FPS have only been exercised in a
  desktop browser.
- Materials runs about 25 s over its 90 s target. Sorting fewer samples (for example four) would fit.
- The kettle reads darker in the browser than in the Cycles render (no environment reflections).
- Rejected VR drops snap straight back rather than animating home.
- From the final review, left for later: dragging a wire end rebuilds its tube every frame (fine on desktop,
  worth profiling on Quest); one trace hint says
  "Start at the cell" where "Now follow it back to the cell" would be clearer.
- Check in the preview that station 1's beads run from the cell's + side, through the lamp, back to −.
