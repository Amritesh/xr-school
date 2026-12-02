# Combustion and Flame: master Blender lab scene (step 1 of the chapter)

This is the Blender scene for the Grades 6–7 chapter "The Mystery of the Dancing Flame". It was built from the
chapter brief and its two reference boards. XR interactions and particle effects are the next step and are
not in this scene.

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

## Known gaps / next steps

- **Quest budget not met yet.** The scene has about 860k base triangles. Most come from the Poly Haven plants
  (176k + 70k ×2), the books (67k ×5) and the chemistry set (42k). These need decimation or LODs before GLB
  export. Nothing has been exported to GLB yet.
- Glass is alpha-blended (no refraction), which suits Quest. Overlapping transparent panes still need an
  overdraw check in the web build.
- Particle effects (sparks, soot motion, steam, the extinguisher demo) are not built yet. XR wiring (token
  grab, zone highlight, show-me/reset) is not done either.
- The emergency numbers on the safety panel (112 / 101) are India-specific placeholders. Confirm them for the
  target region.
- The science text has not had a subject-expert review yet.
