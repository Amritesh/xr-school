# Transparency Lab: light through materials (Claude build)

Grade 6, "Transparency, Translucency and Opacity" (catalogue slugs `c6-ch11-a01-transparency-translucency-and-opacity` and `c6-ch04-a07-transparency-translucency-and-opacity`).

- **Branch:** `claude/transparency-lab`.
- **Clone:** `E:\My Works\TurboTHR\XR-School-Projects\transparency-lab-claude`.
- **Preview route:** `/labs/transparency-lab`. This is not released (see "Release status").

The scene is the Blender set built and approved earlier (`transparency-scene-claude`). Its layout is unchanged: same table, sheets, cars, torch, front-row objects, bookcase, board and window.

## What the child does

| Stage | What happens | Fallback (keyboard or button) |
| --- | --- | --- |
| 1. Make a guess | For each sheet: will the car behind it be seen clearly, hazy, or not at all? | Choice buttons |
| 2. Look through | Select a sheet: the camera moves in to look through it at the car. The verdict on the guess is honest. | "Look through the … sheet" |
| 3. Torch test | The room dims. The torch moves from its place in the setup to stand in front of a sheet. The child switches it on and off and moves it between the clear, frosted and opaque sheets. A light meter behind each car shows how much light got through. | "Switch the torch on/off", "Move the torch to the … sheet" |
| 4. Name them | Match transparent, translucent and opaque to the three sheets. A wrong answer gets a hint and stays. | Choice buttons |
| 5. Sort the things | Drag the glass of water, frosted mug, blue block, wooden block and acrylic sheet into three trays. Each tray is marked by a mini sheet of its own kind. A wrong tray gets a hint, and the item goes back. | "… tray" choice buttons |
| 6. Quick quiz | Three questions; hint after a wrong answer | Choice buttons |

VR uses the same actions:
- **Trigger on a sheet:** look through it, or move the torch there.
- **Trigger on the torch:** switch it on or off.
- **Hold the trigger on an item:** carry it to a tray.

The HUD panel mirrors the caption and choices. No stage can be skipped.

## How light behaves per material

The lesson logic uses a lookup (`apps/web/lib/transparencyOptics.ts`), never the renderer.

| Sheet | Light passing | Meter | What the scene shows with the torch on |
| --- | --- | --- | --- |
| Clear (transparent) | 90% | 90% | The beam carries straight on behind the sheet, at the same width, and lights the car |
| Frosted (translucent) | 45% | 45% | The sheet glows; a wider, dimmer glow spreads behind it |
| Red (opaque) | 0% | 0% | A bright spot on the front of the sheet; nothing behind it |
| Torch off | | 0% everywhere | No beam, no glow; the lens goes dark |

How the scene keeps light from leaking:
- **Torch light:** the torch's own spot light is cut off at the front of the sheet it faces.
- **Light behind the sheet:** a second light behind the sheet carries what gets through, sized and dimmed from the lookup.
- **Result:** the opaque sheet really does stop the light.
- **Room lights:** they dim to 28% for the torch stage so the beam reads clearly, and come back afterwards.

## Rulings

- **Frosted is a milky see-through surface, not Three.js transmission.**
  - Transmission re-draws the whole scene into a full-resolution, multisampled, mipmapped target every frame, and on Quest once per eye. That is a full-screen extra pass the budget does not allow.
  - The car behind the frosted sheet looks faded and soft-edged rather than optically blurred.
  - The frosted sheet and mug share the look but not the material, so only the sheet the torch hits glows.
- **No ambient occlusion on desktop.**
  - The shared desktop pipeline's ambient-occlusion pass re-draws every object. This lesson sets `scene.userData.postProcessing = { ambientOcclusion: false }`.
  - Bloom and anti-aliasing stay. In a headset the pipeline is skipped anyway.
- **Draw calls kept down:**
  - **Room:** 17 primitives, because the board icons and the globe's brass use one vertex-colour material and a duplicate plant material was merged.
  - **Cars:** the three are one instanced model.
  - **Shadows:** only solid objects cast them.
  - **Trays:** each is one merged mesh.
- **Shown at `/labs/transparency-lab`, not released.** Release needs a module record and an update to the released count (44 in `scripts/lib/simulation-quality-data.ts` and the Python twin). It also needs quality-report entries, which the project rules say must not be hand-edited. Release is your call.

## Measurements

Headless Chrome 1280 × 800 on an RTX 4070, full desktop pipeline. The headset path draws less: no bloom or anti-aliasing passes.

| Stage | Draw calls | Triangles |
| --- | --- | --- |
| Guess | 76 | 114,093 |
| Look through | 58–62 | 90,386–94,218 |
| Torch off / on (clear, frosted, red) | 81 / 85–89 | 108,797–111,117 |
| Name | 76 | 114,093 |
| Sort | 77 | 102,472 |
| Quiz | 84 | 114,333 |

The budget is 120 draw calls and 250,000 triangles. The desktop frame rate is 60 fps, capped by the display.

## Assets

`apps/web/public/models/transparency-lab/`, with every file registered in its `SOURCES.json`:

| File | Triangles | Size | Licence |
| --- | --- | --- | --- |
| `room.glb` | 42,008 | 4.8 MB | CC0 (Poly Haven models and textures) plus XR School original |
| `props.glb` | 8,064 | 223 KB | CC0 (oak texture) plus original |
| `toy-car.glb` (placed three times) | 8,176 | 93 KB | XR School original |
| `torch.glb` | 3,724 | 36 KB | XR School original |
| `window-view.jpg` | | 455 KB | CC0, Poly Haven `symmetrical_garden_02` |

To rebuild from the Blender scene, run `scripts/blender/build-transparency-lab.sh`. It runs the `export_transparency_lab.py` export, then compresses with meshopt. The source `.blend` file is never modified.

## Tests

- **Unit:**
  - `transparency-optics` (4)
  - `transparency-lesson` (11)
  - `transparency-lab-scene` (14), covering torch on and off, the light per material, no leak past the opaque sheet, room dimming, picking, sorting and dispose
  - `transparency-lab-models` (8)
- **Full suite:** 187 files, 1,567 tests, all passing.
- **Browser** (`tests/e2e/transparency-lab.spec.ts`, all passing):
  - a keyboard-only, reduced-motion run through all six stages, with the budget checked at every stage
  - a pointer click on the clear sheet
  - a wrong sort that is refused with a hint

## Narration

12 lines in `NARRATIONS` in `TransparencyLabViewer.tsx`. Each stage has an opening line and a "done" line.
- **Generated:** on 2026-12-01, with your approval, using `scripts/generate-narration-assets.mjs` (voice en-IN Neerja, storyteller style) into `apps/web/public/narration/`. That is 11 new clips.
- **Shared line:** "Let's check what you learned. Choose the best answer." already had a clip from Force and Motion. The original file was kept, so that lesson's audio is unchanged.
- **Checked:** a full play-through requested all 12 clips, and every one loaded (HTTP 200).

## Screenshots

`docs/releases/transparency-lab-screens/`:
- start view (`t1-predict`)
- looking through the frosted sheet (`t2-look-frosted`)
- torch off, then on at the clear, frosted and red sheets (`t3-*`)
- sorted trays (`t5-sort`)
- quiz (`t6-quiz`)

## Not done or not tested

- **No headset test.** Controller grab, trigger on the torch and sheets, and teleport spots are written but have never been tried on a Quest. The real Quest frame rate is unmeasured.
- **Not released.** See "Rulings".
- **No testing with children yet.**
