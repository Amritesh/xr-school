# Combustion and Flame: Blender lab scene and playable chapter

The Grades 6–7 chapter "The Mystery of the Dancing Flame", built from the chapter brief and its two reference
boards. It has two parts:

- **The master Blender scene** (the sections from "Build" to "Assets").
- **The playable web/XR chapter**, at `/simulations/c8-ch06-a01-combustion-and-ignition-temperature` (see "Playable chapter").

- **Branch:** `claude/combustion-flame`.
- **Plan:** `docs/superpowers/plans/2026-12-02-combustion-flame-fx-xr.md`.
- **Brief text:** `docs/superpowers/specs/2026-12-02-combustion-and-flame-brief.md`.

## Build

```sh
BLENDER="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" sh scripts/blender/build-combustion-lab.sh --render
```

- `scripts/blender/fetch_combustion_sources.py` downloads the CC0 Poly Haven sources into
  `tmp/combustion-lab/sources/` (gitignored, about 45 MB) and writes `SOURCES.json` with author, URL and licence.
- `scripts/blender/build_combustion_lab.py` builds `tmp/combustion-lab/combustion_lab.blend`. With
  `--render` it also renders one preview per camera into `tmp/combustion-lab/renders/`. `--only CAM_S3` renders
  a single camera.
- Blender 5.2 and EEVEE. A full rebuild with all 9 renders takes about 1 minute.

## Layout (Blender Z up, metres)

The learner stands at `XR_LearnerOrigin` (0, -1.8) facing +Y. Every station is within one turn of that spot,
and floor discs numbered 1–6 face the learner.

| Collection | Station | Where | Contents |
| --- | --- | --- | --- |
| `S1_Intro_CandleDemo` | 1. Mystery of combustion | Hero bench in front of the board | Pillar candle in an acrylic enclosure with lid vents, test-tube rack with blue, yellow and green flames, spirit lamp, goggles, wood sample, lighter, matchbox, magnifier, extinguisher. Air-indicator arrows are hidden in renders (XR overlay) |
| `S2_FireTriangle` | 2. Fire triangle | Front left, angled to learner | Pedestal with a triangular frame, three separate token objects (`S2_Token_Heat`, `_Oxygen`, `_Fuel`), centre flame and reset button |
| `S3_FlameZones` | 3. Flame zones | Front right | Candle magnified about 12×, cut away into three half-shell zones with flat caps: `S3_Zone_InnerDark`, `S3_Zone_Luminous`, `S3_Zone_Outer`. Labels with leader lines and a 3× magnifying lens |
| `S4_CompleteVsIncomplete` | 4. Complete vs incomplete | Left wall bench | Two sealed cylinder displays, each with a Bunsen burner. Complete: blue flame with open air collar. Incomplete: luminous yellow flame, soot wisps inside only. Product cards (CO₂ + H₂O; CO + soot) and a CO warning sign |
| `S5_EverydayUses` | 5. Everyday uses | Right wall bench | Miniature gas stove (ring of blue flames), engine cutaway (combustion glow in one cylinder), wall boiler with radiator, power station with cooling towers and pylons. Each has a coloured tag |
| `S6_FireSafety` | 6. Fire safety | Front wall, behind the learner | Exit door, EXIT sign, fire alarm pull station, fire blanket, two extinguishers (recognition props), small training flame in a metal tray inside a glass box, choice panels (Move away / Alert an adult / Call 112 / 101), floor arrows to the exit |
| `SetDressing` | – | Back wall | Display board (title, fire triangle, Fuel + O₂ → Heat + Light, flame zone legend), wall shelves with the chemistry set, flasks, books, microscope, globe, plants, clock, pin board |

Cameras: `CAM_Hero`, `CAM_S1`–`CAM_S6`, `CAM_Overview`, `CAM_Learner` (eye height from the XR origin).

## Reusable flame asset

The `LIB_FlameAssets` collection is excluded from the view layer. Props use it through collection instances
(`flame_instance()`), so one edit changes every copy.

- Variants: `Candle` (three zones: outer non-luminous, luminous, inner dark), `Gas` (complete, inner cone and
  outer), `Sooty` (limited oxygen), `Green`, `Yellow`.
- Each zone is a curved, tapered teardrop mesh with a slight wobble, not a cone. The candle flame sits on the
  wick.
- Animation has no baking: four shape keys per zone (SwayX, SwayY, Stretch, Lick), each driven by an F-curve
  noise modifier. The shader brightness flickers from 4D noise driven by the frame number.
- The shader is emissive, alpha-blended and has a soft core. It has no volumetrics, which keeps it Quest-friendly.

## Science checks built into the assets

- Candle zones in the correct order: dark inner zone around the wick (labelled coolest, unburnt wax vapour),
  luminous yellow middle (glowing soot), outer non-luminous envelope that shows blue at the base (labelled most
  oxygen, hottest).
- The incomplete display sits in a sealed cylinder and does not show a smoke cloud. The complete display is
  labelled by its products, not by colour alone.
- The safety station uses extinguishers and the blanket only as recognition props. The choices are evacuation
  and getting adult help.

## Assets (all CC0-1.0, Poly Haven)

| Asset | Type | Author | Source |
| --- | --- | --- | --- |
| Bunsen Burner | model | BKS | https://polyhaven.com/a/bunsen_burner |
| Korean Fire Extinguisher 01 | model | UM JOORIN | https://polyhaven.com/a/korean_fire_extinguisher_01 |
| Fire Alarm | model | Slinc | https://polyhaven.com/a/fire_alarm |
| Magnifying Glass 01 | model | Nazar Borodavka | https://polyhaven.com/a/magnifying_glass_01 |
| Chemistry Set | model | Jiří Ptáček | https://polyhaven.com/a/chemistry_set |
| Vintage Microscope | model | Luis José Fernández Rodríguez | https://polyhaven.com/a/vintage_microscope |
| Potted Plant 01 / 02 | model | Rico Cilliers | https://polyhaven.com/a/potted_plant_01 |
| Book Encyclopedia Set 01 | model | John Malcolm | https://polyhaven.com/a/book_encyclopedia_set_01 |
| Painted Wooden Shelves | model | Kirill Sannikov | https://polyhaven.com/a/painted_wooden_shelves |
| Wooden Display Shelves 01 | model | James Ray Cock | https://polyhaven.com/a/wooden_display_shelves_01 |
| Mounted Fluorescent Lights | model | Ulan Cabanilla | https://polyhaven.com/a/mounted_fluorescent_lights |
| Metal Stool 02 | model | Ulan Cabanilla | https://polyhaven.com/a/metal_stool_02 |
| Wall Clock | model | PierreB3D | https://polyhaven.com/a/wall_clock |
| Laminate Floor 02 | texture | Charlotte Baglioni, Dario Barresi | https://polyhaven.com/a/laminate_floor_02 |
| Painted Plaster Wall | texture | Amal Kumar | https://polyhaven.com/a/painted_plaster_wall |
| Wood Table 001 | texture | Dimitrios Savva, Rico Cilliers | https://polyhaven.com/a/wood_table_001 |
| Kitchen Wood | texture | Rob Tuytel | https://polyhaven.com/a/kitchen_wood |
| Kloofendal 48d Partly Cloudy | HDRI | Greg Zaal | https://polyhaven.com/a/kloofendal_48d_partly_cloudy |

Everything else is original and procedural in `build_combustion_lab.py`: the room, benches, enclosures,
candle, flames, fire triangle, cutaway, spirit lamp, test-tube rack, goggles, logs, gas stove, engine, boiler,
power station, signs and the board.

## Playable chapter

### What the child does

| Scene | Interaction | Fallback (keyboard or button) |
| --- | --- | --- |
| 1. The mystery of combustion | Select the wax (fuel), the lid's air vents (oxygen) and the flame (heat). A green ring marks each find. Air particles drift in through the vents. | "Select the …" buttons |
| 2. The fire triangle | Pull a token out of the frame by mouse drag or controller grip, or select it with the trigger. The centre flame fades out over 0.6 s and a small wisp of smoke rises. "Put the tokens back" relights it. Removing each token once, then restoring, completes the scene. | "Remove the … token", "Put the tokens back" |
| 3. Inside a flame | Select each zone of the magnified cutaway; its label appears and the zone brightens. Then answer: hottest zone (outer) and luminous zone (middle). | "Look at the … zone", choice buttons |
| 4. Complete or incomplete | Choose the display with more complete combustion. The feedback points to the open air holes, never to colour alone. Then reveal the product cards and the CO warning. Soot stays inside the sealed display. | Choice buttons |
| 5. Everyday uses | Select the gas stove, engine, boiler and power station. Each shows a bobbing energy arrow and plays its own quiet ambience. Match each one to its purpose. | "Select the …" buttons, choice buttons |
| 6. Fire safety | Three situations; choose the safe action. The alarm scenario plays a moderate two-tone alarm with a beacon pulsing at 0.8 Hz. Wrong choices get a hint and never block. | Choice buttons |
| Quiz | The brief's five assessment questions | Choice buttons |

- **Reset and Show me:** every scene except the quiz has both. Show me plays the scene step by step, one step every 1.2 s, and any input from the learner stops it. In VR, the HUD shows Show me and Reset in its choice slots whenever no answer is pending.
- **VR:** the trigger selects; the grip grabs a token. Each station has a VR spot. The learner is moved to that spot on each new scene (bounded teleport only). Every target is 0.7–1.5 m high. Tokens are within 1.2 m of the spot and ray targets within 2.0 m.

### Rulings

- **Runtime flames instead of exported meshes:** `apps/web/lib/combustionFlame.ts` uses the same teardrop profile and zone sizes as the Blender asset. There is one shader, and one `InstancedMesh` per variant and zone. The stove's 14 flame tongues cost 2 draw calls.
- **Particles:** one pooled `THREE.Points` of at most 600 particles (`combustionParticles.ts`). Reduced motion turns them off and lowers flame sway to 30%.
- **Sounds:** synthesised with Web Audio (`combustionLabSounds.ts`), so there are no audio files and no licences. The alarm gain is ≤ 0.25 and each tone lasts ≥ 1 s.
- **No shadow map and no ambient occlusion:** the lighting is a hemisphere light, a key light and one warm point light at the candle. This keeps every scene far under the draw-call budget.
- **Safety wall panels are signs:** their fixed labels do not match each scenario's options, so the answers go through the choice buttons and the HUD.
- **Route:** `/simulations/c8-ch06-a01-combustion-and-ignition-temperature`, listed under CBSE Class 8 Science,
  Chapter 6: Combustion and Flame (`/simulations#chapter-cbse-c8-combustion-and-flame`). The old preview link
  `/labs/combustion-lab` redirects there.
- **Guidance:** a path panel lists the seven stations and the current station's steps, a yellow 3D arrow hovers
  over the next thing to click, the matching button pulses, and a finished station offers "Go to station N".
  Finish chapter on the end screen returns to the chapter in the curriculum.

### Web kit

`scripts/blender/build-combustion-kit.sh` rebuilds the scene, then `export_combustion_kit.py` writes seven GLBs to `apps/web/public/models/combustion-lab/`. The export:
- decimates the Poly Haven meshes;
- merges plain materials into shared vertex-colour materials;
- bakes the box-projected textures to 1K with real UVs;
- turns text into low-resolution mesh;
- turns the Blender flames into named anchor empties.

The kit totals 148,153 triangles and about 7.7 MB:
- lab-room 61.8k
- s1 16.9k
- s2 4.6k
- s3 18.8k
- s4 13.7k
- s5 17.7k
- s6 14.5k

`SOURCES.json` records each file's source, authors, licence (CC0-1.0) and hash.

### Measured in headless Chromium (1440 × 900, all render passes counted)

| Scene | Draw calls | Triangles |
| --- | --- | --- |
| Intro | 59 | 158,131 |
| Fire triangle | 76 | 170,987 |
| Flame zones | 76 | 195,940 |
| Complete vs incomplete | 53 | 112,819 |
| Everyday uses | 59 | 130,084 |
| Fire safety | 64 | 154,407 |
| Quiz | 73 | 177,318 |

The budget is 120 draw calls and 250,000 triangles.

### Narration

14 lines in `COMBUSTION_NARRATIONS` (`combustionLabLesson.ts`): an opening and a "done" line per scene.
- The six scene openings are the brief's text, word for word. A unit test checks this against the brief.
- The clips are in `apps/web/public/narration/`, generated with edge-tts using the repo's storyteller profile (en-IN Neerja Expressive, −8% rate).

### Tests

- **Unit:**
  - `combustion-lab-lesson`
  - `combustion-flame`
  - `combustion-particles`
  - `combustion-lab-sounds`
  - `combustion-lab-models`
  - `combustion-lab-scene`
  - `combustion-lab-viewer-input`
  - `combustion-lab-narration`
- **Browser** (`tests/e2e/combustion-lab.spec.ts`):
  - drags the fuel token out of the triangle with the mouse;
  - finishes the whole lesson with only the keyboard and reduced motion, checking the budget in every scene.

### Not tested

- **VR on a Meta Quest headset.** Controller grip/trigger, VR spots and the HUD's Show me / Reset are written but have never run in a headset.
- **Children.** There has been no classroom or user testing yet.
- **Real frame rate on Quest.** The numbers above come from desktop Chromium.

## Known gaps / next steps

- The master `.blend` is still about 860k triangles. That is fine for renders; the web kit is the decimated
  export (148k).
- Glass is alpha-blended (no refraction), which suits Quest. Overlapping transparent panes still need an
  overdraw check in the web build.
- An extinguisher demo and an "activate the alarm if safe" interaction (brief scene 6) are not built. The
  alarm is a sound and beacon only.
- The lab covers chapter 6 activities 1, 3, 4 and 5 but is registered as activity 1 only; the catalog cards for
  activities 3–5 stay "catalogued".
- The emergency numbers on the safety panel (112 / 101) are India-specific placeholders. Confirm them for the
  target region.
- The science text has not had a subject-expert review yet.
