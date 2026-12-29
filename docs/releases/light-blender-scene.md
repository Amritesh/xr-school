# Light and Mirrors: Blender lab scene (awaiting owner approval)

The Light and Mirrors chapter, built to show off the headset: glowing beams, real reflection and refraction, and
only hard-surface props (glass, metal, light). No organic modelling. On the XR School design language
(`docs/simulation-design/xr-school-design-language.md`), with Pixi as the guide.

Workflow: the master Blender scene comes first. The design doc, plan, playable chapter, narration, registration
and tests follow only after the owner approves these renders.

- **Branch:** `claude/light-and-mirrors-d4c5f0`, level with upstream `main` (5d0dcb3, which includes PR #22). The shared Blender modules
  `xrs_style.py` and `xrs_lab.py` were copied from the Fun with Magnets worktree (not yet on `main`). Expect a
  small merge conflict when that branch lands: the copies differ by the room themes in `xrs_lab.py` and by the light tokens, `SPECTRUM` and
  `beam_halo` added here.
- **Curriculum fit (owner's pick, 2026-12-18):** CBSE/NCERT Class 7 "Light" (catalogue `c7-ch18`: light travels
  in straight lines, laws of reflection, concave and convex mirrors, lenses, Newton's disc) with the kaleidoscope
  from Class 8 "Light" (`c8-ch15`). The eye (Class 8) is left out (organic). The periscope was offered and not
  picked. The chapter is to register as `c7-ch18-a01`, the way Electric Current registered as one activity.

## Build

```sh
BLENDER="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" sh scripts/blender/build-light-lab.sh --render --samples 128
```

- `scripts/blender/fetch_light_sources.py` downloads the sources into `tmp/light/sources/` (gitignored) and
  writes `SOURCES.json` with author, URL and licence for each.
- `scripts/blender/build_light_lab.py` builds `tmp/light/light_lab.blend`; with `--render` it writes one preview
  per camera into `tmp/light/renders/`. `--only CAM_S2,CAM_S5` renders a few cameras; `--percent 50` for quick
  looks.
- `scripts/blender/xrs_optics.py` (new, no `bpy`) is the ray tracer every beam in the scene comes from: bounded
  flat faces and spherical caps that reflect, absorb or refract (Snell's law, total internal reflection, per-colour
  IOR for the prism). The app's real-time beams are to port it one to one, so what the learner sees in the headset
  matches these renders.
- Blender 5.2, Cycles on the GPU, Standard view with Medium High Contrast, no bloom. The kaleidoscope view uses
  32 glossy bounces (only that camera). A full rebuild with 12 renders at 128 samples takes about 10 minutes on the
  RTX 4070.

## Design-language decisions

- **New science colour `sci-light` "sunbeam white" `#FFF4D6` with a pale-gold halo `#FFD36B`** (owner's pick from
  three swatches, `light-colour-swatches.png`). Added to section 3.2 and `xrs_style.SCIENCE`. A beam is an unlit
  core tube plus a see-through halo sleeve (`xrs_style.beam_halo`): punchy at any distance, no bloom.
- **This splits a row in 3.2:** it used to read "Electricity, light, energy → `sci-energy` yellow". It now reads
  "Electricity, energy (a lit bulb's glow included)", and light rays and beams are `sci-light`. Please confirm;
  nothing already shipped changes (Electric Current's lit bulbs stay yellow).
- **Spectrum colours** (`xrs_style.SPECTRUM`, violet to red) appear only where white light splits: the prism's
  fan and rainbow, Newton's disc and the kaleidoscope beads. They are physics, not tokens.
- **Room: the shared classroom in "Chalk & ink"** (owner's pick, 2026-12-22; design language 3.5) with the blinds
  pulled: off-white walls, ink-navy stands, boxes and frames. Pixi, the UI and the arrow keep their colours.
- **Shared or Light-only:** paint and normal room light are the shared `chalk_ink` theme in `xrs_lab.py`; the blinds,
  dimming (`DIM`) and bench pools are in `build_light_lab.py`. `--lights-up` renders the room as the bright chapters see it.
- **Contrast without bloom:** ceiling and window light low, walls washed with light, a soft pool on each bench, and
  matte ink mats under the optics, so every beam is seen against a dark ground.
- **Highlight:** the shared pastel-orange arrow (design language section 6) above each station's first target.
  The object glow is a runtime effect and is not in the renders.
- **No words in the world:** the only letters are printed ones (the R card, "Aa" under the magnifier).

## Layout (Blender Z up, metres)

The learner starts at (0, -1.8) facing +Y. Every station's front faces that point.

| Collection | Station | Where | Contents |
| --- | --- | --- | --- |
| `S1_StraightLines` | 1. Light goes straight | Front left | The Poly Haven torch on a riser, three ink-navy cards with holes on a steel rail, a white screen. `S1_State_Aligned`: the beam goes through all three holes to a bright spot. `S1_State_Blocked`: the middle card moved 4.5 cm, the beam stops on it |
| `S2_Reflection` | 2. Reflection | Front right | Ink angle board (white ticks every 10°, white dashed normal), plane mirror on its back edge, torch at 40° to the normal, a catcher card at 40° on the other side, two equal glowing angle arcs. A second mirror with a card printed R on both faces: the learner reads R, the mirror shows Я |
| `S3_CurvedMirrors` | 3. Curved mirrors | Left, by the blinds | Ray box with three parallel beams at a concave mirror (beams meet at its focus on a pin card) and a second at a convex mirror (beams spread). A big steel spoon upright, hollow side out |
| `S4_Lenses` | 4. Lenses | Right | Ray box through a convex lens: the beams meet at one burning dot on a card (with a scorch ring). Ray box through a concave lens: the beams spread to three spots. A magnifying glass tilted to the learner over a printed card ("Aa", about 1.8 times bigger through the lens) |
| `S5_WhiteLight` | 5. White light splits | Hero bench at the back | Slit lamp, glass prism on a turntable (turned for least deviation), the seven colours fanning to a rainbow on a white screen. Newton's disc on a cranked stand: `S5_State_DiscStill` (seven colours) and `S5_State_DiscSpin` (motion-blurred, blends to near white) |
| `S6_Kaleidoscope` | 6. Kaleidoscope | Front wall, behind the learner | A giant kaleidoscope cut open (three mirror strips, coloured beads, eyepiece), a hand-size one to pick up, and a round screen on the panel showing the view inside. `S6_KaleidoscopeView`: the real three-mirror tube with beads, rendered by `CAM_S6_View` |
| `00_Environment` | – | Room | The shared classroom from `xrs_lab.py`, blinds down; the back-wall display draws a mirror, a beam in and out, the normal and two equal angle arcs |
| `07_UI_Reference/Pixi_Poses` | – | – | Hero (happy wave, hidden curious/careful face sets), S1 curious point, S2 surprised, S3 curious point, S4 happy wave, S5 surprised, S6 proud |
| `07_Highlight_Reference` | – | – | The orange arrow over each station's first target |
| `08_Lighting_Camera` | – | – | Dimmed sun, ceiling and window fills, cameras |

Cameras: `CAM_Hero`, `CAM_Overview`, `CAM_Learner`, `CAM_S1`, `CAM_S1_Blocked`, `CAM_S2`, `CAM_S3`, `CAM_S4`,
`CAM_S5`, `CAM_S5_Spin`, `CAM_S6`, `CAM_S6_View`.

## Science checks built into the scene

- Every beam is traced, not drawn: it leaves the torch or slit, meets the real surfaces and stops where it
  lands.
- Straight lines: the beam reaches the screen only when all three holes line up; move one card and it stops there.
- Plane mirror: angle in = angle out (40° and 40°), measured from the normal, beams and normal on the board's plane.
  The R card shows lateral inversion honestly: the mirror shows the card's back face, which reads Я.
- Concave mirror: parallel beams meet at one point (the focus, at half the radius of curvature). Convex mirror:
  parallel beams spread out as if from a point behind it.
- Convex lens: parallel beams meet at the focus (about 22 cm for R = 22 cm, n = 1.5), where the sunlight-style
  dot burns. Concave lens: they spread.
- Prism: least-deviation set-up; violet bends most and red least. **The spread is exaggerated about five times**
  (IOR from 1.452 to 1.548 across the colours, against about 1.51 to 1.53 for real crown glass), so the seven
  colours separate clearly at bench scale. Say this in the lesson notes, or tell me to use the true spread (a
  rainbow about 1.5 cm wide on the screen).
- Newton's disc: spun, the colours blend to near white. The disc paints are light tints balanced to average to
  white; fully saturated paints average to a muddy mauve on screen, while a real disc gives an off-white.
- Kaleidoscope: three mirrors at 60° make the six-fold pattern; `CAM_S6_View` is a true render of it, and the
  round screen on the panel shows that render.

## Assets

| Use | Source | Licence |
| --- | --- | --- |
| Torch (stations 1 and 2) | Poly Haven `small_plastic_torch` | CC0 |
| Room dressing (shared classroom) | Poly Haven `mounted_fluorescent_lights`, `ceiling_fan`, `painted_wooden_shelves`, `wooden_display_shelves_01`, `book_encyclopedia_set_01`, `vintage_microscope`, `potted_plant_01/02`, `wall_clock`, `metal_stool_02` | CC0 |
| View through the windows | Poly Haven `pretoria_gardens` HDRI | CC0 |
| Printed letters | Nunito Black (Fontsource mirror of Google Fonts) | SIL OFL 1.1 |

Everything optical is modelled in the script: cards, screens, rail, angle board, mirrors, ray boxes, concave and
convex dishes, spoon, lenses, magnifier, prism and turntable, Newton's disc, kaleidoscopes, blinds.

## For the app (after approval)

- Beams in the headset: port `xrs_optics.py` to TypeScript and re-trace only when something moves (a card, the
  torch, a mirror, the prism turn); draw each beam as two thin unlit cylinders per segment (core and halo, one
  shared material each). At most about 40 segments are live at any station, well inside the Quest budget.
- The kaleidoscope view needs a render-to-texture with three mirror cameras, or a precomputed six-fold shader on
  the round screen; to decide in the design doc.
- Cycles shows true reflections (mirrors, spoon) and refraction (magnifier). The app will need a planar-reflection
  render for the plane mirrors and a cube-map look for the curved ones; to decide in the design doc.

## Not done yet

- Owner approval of these renders. Then: design doc, plan, kit export and budgets, playable chapter, narration
  (Neerja voice, asked first), registration and tests.
