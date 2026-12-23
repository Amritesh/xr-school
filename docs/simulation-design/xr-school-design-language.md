# XR School Design Language

Status: normative for every new chapter and every substantially revised one. Approved by the owner on
2026-12-06 from mock-up v3.

This document sets how XR School looks and feels, so that every chapter reads as part of one packaged
course, the way a strong education channel's videos and thumbnails all belong together. It sits beside two
other binding documents:

| Document | Governs |
| --- | --- |
| [simulation-authoring-standard.md](simulation-authoring-standard.md) | Learning loop, evidence, input, narration, assets, budgets, tests |
| [simulation-design-system.md](simulation-design-system.md) | Pedagogy, cue cards, instructor script, batch design |
| **This document** | Visual identity: host, marker, colours, type, shapes, materials, lighting, UI, thumbnails |

Where this document and the authoring standard disagree, the authoring standard wins on learning,
accessibility and performance, and this document wins on look.

Reference images live in [design-language/](design-language/). They are original Blender renders made for
the approval board; they show the intended look, not shipped assets.

---

## 1. Intent

- **One course, many chapters.** A child who has seen one XR School chapter recognises the next one at a
  glance: the same guide, the same marker, the same colours, the same type, the same materials.
- **Punchy, bright and fun.** High contrast, saturated colours, cheerful light. Children should want to
  look and click. Nothing gloomy, misty or washed out.
- **The look serves the science.** Visual consistency never overrides what a chapter has to teach. Each
  chapter keeps its own place, apparatus, activities and nature; it is drawn in the shared language.
- **Borrow principles, never another creator's art.** The language takes ideas that make strong education
  channels consistent (one hero per frame, a recurring guide, a signature pointer, fixed colour meaning,
  bold short titles). It never copies another channel's characters, fonts or illustration style.

### Anti-goals (a chapter that does any of these fails review even if it works)

- A chapter with its own art style, its own guide character or its own pointer.
- Grey, beige or pastel-washed scenes; dark, foggy or "dreamy" scenes; blown-out highlights.
- Bloom or any full-screen post-processing in the headset.
- A science colour used as decoration, or a decoration colour used for science.
- Photo-scanned textures with baked lighting next to clean stylised models.
- Text baked into the 3D world (canvas sprites render as black boxes through the shared pipeline).

---

## 2. Two layers

| Layer | What it is | Can a chapter change it? |
| --- | --- | --- |
| **Brand layer** | Pixi the host, the signature marker, brand colours, science colours, type, UI shell, thumbnail template | **No.** Only a change to this document changes it. |
| **World style** | Shape language, material library, lighting, value staging, colour clamping | **Within the rules.** A chapter chooses its place, props and tints inside the limits below. |

---

## 3. Colour

### 3.1 Brand tokens

| Token | Hex | Use |
| --- | --- | --- |
| `night` | `#160A33` | Dark base: launch screens, HUD panels, thumbnails edge, outlines |
| `night-raised` | `#241452` | Cards and raised panels on `night` |
| `night-line` | `#3D2A7A` | Inactive progress, quiet borders on `night` |
| `purple` | `#7A2CFF` | Brand colour, signature marker, primary button |
| `purple-deep` | `#4C1CC4` | Thumbnail backdrop centre, pressed states |
| `purple-glow` | `#B57BFF` | Marker glow card, focus ring on `night` |
| `yellow` | `#FFC300` | Highlight word, step numbers, secondary button, Pixi's body |
| `cyan` | `#00D9FF` | Setting chips, labels on `night` |
| `pink` | `#FF2E93` | Accent, button shadow, Pixi's ear pods |
| `paper` | `#F6F1FF` | Light base, text on dark |
| `text-muted-on-night` | `#D9CFFF` | Body text on `night` (passes 4.5:1) |
| `classroom-wall` | `#8E6CFF` | The first lab-classroom wall, still used by the chapters not yet repainted (see 3.5) |

The website homepage keeps its own lighter palette for now (`apps/web/app/home.css`). These tokens govern
lessons, launch screens, the lesson HUD and thumbnails. Aligning the website is an open decision (section 14).

### 3.1a Feedback colours

Feedback in the HUD has fixed colours, so a learner can tell at a glance whether they got it right.

| Token | Hex | Use |
| --- | --- | --- |
| `error` | `#FF4D5E` | Border, icon and tint of a wrong answer or a refused action |
| `error-text` | `#FFB3BA` | Text of that message on `night` (passes 4.5:1) |
| `success` | `#3EE06B` | A right answer or a finished step (flat UI only) |

- A wrong answer or a refused action is never green, yellow or the colour used for success. It is red with a
  ✕ icon (colour is never the only signal), and the message says what was wrong and how to fix it.
- Neutral notes ("the garden has enough water now") use `night-raised` with `paper` text.
- The VR panel follows the same rule (`bodyTone: 'error'` in `vrHudPanel.ts`).

### 3.2 Science colours (fixed meaning)

Invisible or abstract phenomena glow in one fixed colour in every chapter.

| Meaning | Token | Hex |
| --- | --- | --- |
| Heat, temperature, burning | `sci-heat` | `#FF6B00` |
| Air, oxygen and other gases | `sci-air` | `#00D9FF` |
| Force and motion | `sci-force` | `#FF2E93` |
| Water and other liquids | `sci-water` | `#1F6BFF` |
| Electricity, energy (a lit bulb's glow included) | `sci-energy` | `#FFC300` |
| Living things, cells, growth | `sci-life` | `#3EE06B` |
| Light rays and beams: torch beams, reflected and refracted rays, the spot where light lands | `sci-light` | `#FFF4D6` (halo `#FFD36B`) |

Rules:

- **In the 3D world, a glow in one of these hues means that science.** Brand UI may use the same hues on
  flat chips and buttons, which do not glow. Pixi's yellow body is a solid gloss surface, never emissive.
- Never use a science colour as decoration in the world (no cyan trim on a cupboard, no pink lamp).
- When two or more science colours appear in one scene, the HUD shows a colour key (see 9.3).
- Colour is never the only signal: pair it with a label, caption or shape (authoring standard, accessibility).
- A phenomenon not in the table (sound, magnetism, chemical change…) needs a new row in this document
  before it ships. Do not improvise a colour.
- `sci-light` (added 2026-12-18 for Light and Mirrors, owner's pick "sunbeam white") is a white-hot core with a
  pale-gold halo, because light itself is white: a beam is an unlit core tube plus a see-through halo sleeve
  (`xrs_style.beam_halo`), punchy without bloom. Only white light splitting (prism, rainbow, Newton's disc) shows
  the spectrum colours (`xrs_style.SPECTRUM`, violet to red); they are physics, not tokens, and never decorate.

### 3.3 Contrast

- Text: at least 4.5:1, or 3:1 at 24 px and above. Body text on `night` uses `paper` or `text-muted-on-night`.
- Every interactive target must stand out from its surroundings by lightness, not hue alone.
- Hero objects are the brightest and most saturated things in the frame (section 7).

### 3.4 Colours from reference images

A chapter may take colours from reference photos or concept art. Keep the **hue**; clamp **saturation (S)**
and **lightness (L)** in HSL to the layer's range:

| Layer | S | L | Examples |
| --- | --- | --- | --- |
| Environment (walls, floor, ground, sky, far props) | 25–65% | 40–80% | Classroom wall, field, village houses |
| Props (furniture, near objects the child does not use) | 35–75% | 35–75% | Shelves, chairs, fences |
| Hero (the objects the current stage acts on) | 60–100% | 40–70% | Candle, trolley, flower |
| Science glows | fixed tokens (3.2) | fixed | Oxygen motes, force arrows |

The brand layer is never tinted by reference colours. Night-sky and space chapters may take the
environment down to L 8% but must keep heroes inside the hero range and lit (section 7).

### 3.5 The shared classroom look: Chalk & ink

This is the look of **every chapter set in the shared classroom** (owner's choice, 2026-12-22), because purple walls,
stands and frames made the chapters look the same. Purple stays the brand: Pixi, buttons, the HUD and thumbnails.
It is no longer room or prop paint. Light and Mirrors has it first; Electric Current, Combustion and Magnets follow.

| Part | Hex | Notes |
| --- | --- | --- |
| Walls | `#EFEBE1` | Off-white, washed with light so they do not turn grey |
| Ceiling / cabinets | `#F7F4EC` / `#F3EFE6` | Warm whites |
| Skirting, blinds | `#1E2A4A` | Ink |
| Stands, boxes, frames | `#22357A` | Ink navy, `painted_metal`; bright enough to read as navy, not black |
| Bases, housings, bench mats | `#141C36` | Dark ink; mats are matte, the ground behind beams and other glows |
| Exhibit panels | `#D9D2C3` | Chalk, one step darker than the wall |
| Display board | `#10172E` | |

Shared light levels (Blender watts; the sun is a strength): ceiling fill 50 per light, windows 90 each, sun 1.0, wall
wash 30 back, 18 left, 21 right.

- These paints are fixed exceptions to the ranges in 3.4 (chalk is lighter, ink is darker).
- Put a glow in front of a mat, a board or an ink prop, never in front of bare wall or bench: that is where its
  contrast comes from.
- The values live in `THEMES["chalk_ink"]` in `scripts/blender/xrs_lab.py`; a chapter takes them with
  `lab.init(src, root, theme="chalk_ink")`. A chapter's own station lights stay in its build script.

---

## 4. Type

| Role | Font | Weight and size | Where |
| --- | --- | --- | --- |
| Display | **Nunito** | 900 (Black), uppercase on thumbnails | Thumbnail titles, launch titles, Pixi's speech bubble, step numbers |
| Accent | **Instrument Serif** | Italic 400 | Exactly one word of a launch title (links the lesson to the website's serif) |
| Body and UI | **Inter** | 500–800 | Captions, buttons, chips, HUD, body copy |

- Both Nunito and Instrument Serif are under the SIL Open Font License. Bundle them as `woff2` under
  `apps/web/public/fonts/` with a licence record. No font is fetched from the network at runtime (offline-first).
- Thumbnail titles: 2–4 words, uppercase, Nunito 900 at about 112 px on 1280×720, white with a 14 px
  `night` stroke drawn under the fill and a 10 px `night` drop shadow. One key word in `yellow`.
- Launch titles: Nunito 900, 76–84 px, sentence case, one accent word in Instrument Serif italic in `yellow`.
- No text inside the 3D world. Labels are HTML overlays anchored to world targets, or painted onto a
  model's texture as part of the object (a label printed on a bottle).

---

## 5. Pixi, the host

Pixi is the one guide in every chapter, launch card and thumbnail. The name is provisional and defined only
here; everywhere else refers to "Pixi" so a rename is one edit plus a search.

See [design-language/pixi-expressions.png](design-language/pixi-expressions.png) and
[design-language/pixi-on-backgrounds.jpg](design-language/pixi-on-backgrounds.jpg).

### 5.1 Model

| Part | Spec |
| --- | --- |
| Body | Sphere, 20 cm across, squashed 6% front to back; glossy `yellow` (roughness 0.2, coat 1.0) |
| Cap | Top 30% of the head; glossy `purple` |
| Visor (face) | Ellipsoid 16 × 10 × 13 cm on the front, protruding 1 cm; `#120726`, roughness 0.32, low coat (a soft reflection, never a mirror over the eyes) |
| Eyes | White, slightly emissive ovals (4.2 × 5 cm), black pupils (2.3 cm) with a white glint each |
| Brows | Short `yellow` emissive capsules above the eyes |
| Mouth | `yellow` emissive arc; pink tongue in the happy smile |
| Cheeks | Small `pink` emissive ovals at the visor's lower corners |
| Ear pods | `pink` glossy discs, 6 cm across, on both sides |
| Antenna | Chrome stem, 7 cm, tilted 16°, glowing `pink` ball tip |
| Hands | Two floating `purple` mitten ovals, no arms |
| Hover jet | `cyan` emissive cone below, with a thin `cyan` ring |
| Outline | Inverted-hull outline in `night` on body, visor, ear pods and hands, about 2% of body diameter |

Total height antenna tip to jet tip is about 38 cm. The outline and the dark visor are what make Pixi
readable on any background; never remove them.

### 5.2 Expressions

Faces are made by swapping and moving face parts (eye whites, pupil offset, brow angle and height, mouth
shape), so Pixi needs no facial rig.

| Expression | Face | Use |
| --- | --- | --- |
| Happy | Big smile with tongue, relaxed brows | Greeting, a correct step, end of a station |
| Curious | One brow up, pupils to the side, small smirk | Asking for a prediction, looking at the next thing to try |
| Surprised | Brows up, small pupils, round O mouth | A result that breaks the guess, safety moments |
| Careful *(to build)* | Brows angled down in the middle, flat mouth | Safety warnings |
| Proud *(to build)* | Eyes closed into happy arcs, wide smile | Completing the chapter |

### 5.3 Motion

| Motion | Spec | Reduced motion |
| --- | --- | --- |
| Idle hover | Bob 4 cm at 0.5 Hz, sway ±5° | Still |
| Wave | Raised hand rocks ±25°, 3 times | Hand raised, still |
| Point | Hand moves toward the target; the marker arrow appears | Marker only |
| Celebrate | One full spin and a jet burst | Expression change only |

### 5.4 Placement and behaviour

- Pixi floats at the learner's front-left, 0.8–1.2 m away, about 20 cm below eye height. In browser view,
  Pixi stays in the left third of the frame.
- Pixi never stands between the learner and the current target, never covers the central experiment zone,
  and never touches apparatus. Pixi is a guide, not a tool.
- Pixi is the narrator. The caption bar shows Pixi's avatar (9.2). New narration manifests use speaker
  `Pixi`; regenerating existing audio is an explicit human action (authoring standard, narration).
- Pixi does not answer questions, fabricate evidence or advance stages. It only reacts to lesson state.
- Chapter guest characters (Detective Snout in smell) may stay in their chapter as
  guests, rebuilt in this shape and material language, always alongside Pixi, never instead of Pixi.

### 5.5 Budget

At most 5,000 triangles and 4 draw calls after merging (shell, visor and face, emissive parts, outline).
One 512 px texture atlas at most. Pixi is loaded once by a shared module and reused by every chapter.

---

## 6. Signature marker

The marker tells the child "you can use this" and "look here". It is the same in the world, the HTML help
and the thumbnails, and it replaces every chapter-specific arrow or highlight.

- **Ring:** an emissive torus in `purple` lying on the surface around the target, radius = target footprint
  + 20%, tube about 5 mm per 10 cm of radius, with a soft `purple-glow` glow card under it. It pulses
  between 100% and 108% scale every 1.2 s; static under reduced motion.
- **Arrow:** a curved arrow with a round cap, `purple` fill, white outline (and a `night` outer outline on
  thumbnails). In the world it appears when Pixi points; in HTML it is the focus guide's edge arrow; on
  thumbnails it points at the key detail.
- **Next-step arrow (shipped now):** until the shared marker module exists, chapters mark the one thing to
  pick up or use next with the yellow bobbing arrow from `apps/web/lib/world-builder/guideArrow.ts` (as in
  Combustion, Electric Current and Rainwater), and the lesson panel says "Look for the yellow arrow". It
  points at the piece to pick up, then at the place the held piece goes, and hides when the step is done.
  Places a held piece can go are drawn in `purple`.
- Only the current stage's valid targets carry a ring. A finished or disabled target loses its ring.
- The marker is never used for decoration and never in a science colour.

---

## 7. World style

### 7.1 Shape language

- Real-world proportions and scale (anchored lab realism in the guided VR language still applies), drawn
  with simplified, rounded forms: chunky, soft, readable at a glance.
- Bevel every hard edge: width 2–4% of the object's smallest dimension, at least 3 segments.
- Drop detail smaller than 1 cm unless it is the science (a wick, a stigma, a filament).
- Silhouettes first: each hero must read as itself from 3 m away in the headset.
- Places stay real (a fort, a farm, a shop keep their real layout); they are simplified the same way.

### 7.2 Material library

One definition per material, shared by every chapter. A chapter may change a material's **colour** (inside
the ranges in 3.4); it may never change roughness, metalness, coat or transparency. Implement as named
presets in the shared material factory (`apps/web/lib/world-builder/materialFactory.ts`) and the matching
Blender library used by the kit scripts.

See [design-language/material-library.jpg](design-language/material-library.jpg).

| Preset | Metallic | Roughness | Coat | Other | Default colour |
| --- | --- | --- | --- | --- | --- |
| `chrome` | 1.0 | 0.06 | – | anisotropy 0.3 | `#F2F2F7` |
| `painted-metal` | 0.3 | 0.28 | 1.0 | fine noise bump | `purple` |
| `glass` | 0 | 0.0 | – | see headset note | clear |
| `wood` | 0 | 0.58 | 0.08 | soft, low-contrast grain texture, light `#D9954F`, dark `#8A4B22` (dark mixed 28%) | warm wood |
| `plastic` | 0 | 0.22 | 0.6 | – | `yellow` |
| `fabric` | 0 | 0.85 | – | sheen 1.0, weave bump | `pink` |
| `soil` | 0 | 0.95 | – | coarse bump | `#4A2E1F` |
| `water` | 0 | 0.0 | – | see headset note, IOR 1.33 | `#66C7FF` |
| `ceramic` | 0 | 0.12 | 1.0 | – | `cyan` |
| `brushed-metal` | 1.0 | 0.30 | – | anisotropy 0.6 | `#C9CDD6` (steel); copper `#C8743F`, aluminium `#D8DCE3` |
| `rubber` | 0 | 0.62 | – | fine noise bump | `#2B2B33`; wire insulation red `#D92B37` |

Further presets (skin, leaf, stone, paper, brick) are added here first, then implemented. A chapter
never defines its own one-off material.

**Headset note (glass and water).** Quest cannot afford real refraction in budget. In the headset, glass
and water are alpha-blended (glass opacity 0.15–0.25, water 0.5–0.6), glossy, reflect the shared
environment map, and do not bend light. Offline renders (thumbnails) may refract.

**Textures.** Allowed only when authored for the library: wood grain, fabric weave, soil and plaster noise,
printed labels. At most 1024 px (authoring standard). Never photo scans with baked lighting.

**Environment map.** All reflections use one shared studio environment map: the CC0 "studio" HDRI by
Greg Zaal (Poly Haven), shipped with Blender. Bundle a 1K copy with its `SOURCES.json` record.

### 7.3 Lighting and value staging

- **Bright and cheerful by default.** One warm key light (the Quest budget allows one shadow-casting key),
  a hemisphere or environment fill, and the shared environment map for reflections. Daylight-feeling
  classrooms and outdoor scenes; no dim rooms. (One exception, owner's pick 2026-12-18: Light and Mirrors pulls
  the blinds so its beams read; the walls and benches stay lit.)
- **One hero per stage.** The current hero is the brightest and most saturated object; the room is calmer.
  The marker and Pixi's face are the only other high-contrast elements.
- **No bloom, no fog, no full-screen post-processing** in the headset (authoring standard). Glow comes from
  emissive materials plus small additive glow cards, and only for science glows, the marker and Pixi's
  face and jet.
- Never let a highlight clip to white across a surface. If a frame looks misty or blown out, lower the
  light, not the saturation.

---

## 8. Launch screen

See the approved board (section 13) for the layout.

- `night` background with up to two large soft `purple` and `pink` circles at low opacity behind the content.
- Left column: chips (class in `yellow`, chapter in `cyan`, station count outlined), the title (section 4),
  one or two lines of description in `text-muted-on-night`, setting chips (on = `cyan` fill, off = outlined),
  then two buttons: **Start the experiment** (`purple`, 4 px white border, `pink` drop shadow) and
  **Enter VR** (`yellow`, dark text).
- Right column: the chapter's hero render in a 6 px white frame, tilted 3°, with a `purple` drop shadow;
  Pixi overlaps the lower-left corner with a `yellow` speech bubble saying one inviting line.
- All buttons are real `<button>` elements, at least 44 px tall.

---

## 9. Lesson HUD

See [design-language/lesson-frame.jpg](design-language/lesson-frame.jpg) for the world it sits over.

### 9.1 Panels

- Panels are `night` pills or rounded rectangles with a 3 px `purple` border. Corners: pills fully round,
  cards 20–30 px.
- Top-left: step number in a `yellow` circle, chapter name in Nunito 900, then the station progress as short
  bars (`yellow` done or current, `night-line` to come).
- Top-right: **Replay narration**, the sound controls (mute, volume, captions on/off) and **Restart**, which
  asks before it starts again from step 1. Every chapter builds its launch screen and HUD from the shared
  `SimulationExperienceShell`; never a chapter-made start page or HUD. Turn on `soundControls` (the shared
  `LessonSoundControls` from `apps/web/components/simulations/shared/LessonNarrationControls.tsx`, for any
  chapter that speaks through `narrationAudio.ts`), `confirmRestart` (the question asked before Restart),
  `feedbackTone` (red mistakes, 3.1a) and `steadyActions` (Back and Continue keep their places). Mute and
  volume apply to narration and sound effects and are kept between visits; the launch screen's Audio and
  Subtitles boxes set the same values.
- Chapter controls go in the bottom-right **"Or use a button" tray** (as in Transparency, Combustion,
  Electric Current and Rainwater), one button for every action the world offers.
- Bottom-right: the **button tray** (Back and Continue), a fixed size.
- Panels keep their size and their buttons keep their places while the learner works: a placed piece
  greys out its button instead of removing it, and a button that only sometimes applies (clear the leaves,
  resume) is shown disabled rather than appearing and pushing others.
- The centre 60% × 64% of the view stays clear for the experiment (existing safe-zone rule).

### 9.2 Caption bar

Bottom centre, up to 800 px wide: Pixi's avatar in a `yellow` circle, a small uppercase stage label in
`yellow` (for example "PREDICT, THEN TRY"), and the caption in Inter 700, 20 px. The bar has a 3 px
`yellow` border. It shows every narrated line as it is spoken, including when sound is muted or cannot
start, and sits between the lesson panel and the button tray.

### 9.3 Colour key

Top-right under the buttons, shown whenever two or more science colours or the marker are on screen:
one dot per colour in use with its plain name, plus the ring with "You can use this".

### 9.3a Keep targets out of the panels

Frame every stage so the objects the learner must look at or act on sit in the clear centre of the view.
Nothing the stage asks about may sit under the lesson panel (bottom left) or the button tray (bottom
right), and the completion card must be clearable so the finished scene can be seen. See "Rules from
learner testing" in `simulation-authoring-standard.md`.

### 9.4 Labels in the world

Short uppercase labels for science (for example **OXYGEN**) are HTML chips anchored to the world: science
colour fill, `night` text, Nunito 900, tilted −4°, with a `night` drop shadow.

The current shell tokens in `apps/web/components/simulation-experience/simulation-experience.css`
(`--experience-cyan`, `--experience-violet` and others) are replaced by the tokens in section 3 when the
shell is restyled.

---

## 10. Thumbnail template

Every chapter (and every station that is listed on its own) gets a thumbnail made from this template.
See [design-language/thumbnail-backdrop.jpg](design-language/thumbnail-backdrop.jpg) for the render layer.

| Element | Rule |
| --- | --- |
| Size and file | 1280 × 720 WebP at `apps/web/public/simulations/<slug>/thumbnail.webp`, recorded with its source and licence like any asset |
| Backdrop | Radial gradient, `purple-deep` centre to darkened edges, or the chapter hero rendered on that backdrop |
| Hero | One object from the chapter's own models, rendered in Blender with the material library, centred, filling about 50% of the height |
| Title | 2–4 words, top, rules in section 4; a question or a bold claim ("NO AIR, NO FIRE?") |
| Pointer | The marker arrow pointing at the key detail |
| Science chip | Optional one-word label (for example **OXYGEN**) in the matching science colour, tilted −4° |
| Badge | Bottom-left: `XR` tile (`purple`, white border, tilted −6°) and a `yellow` class chip ("CLASS 8 · CH 6") |
| Pixi | Bottom-right, about a third of the height, tilted 6°, expression matching the title's mood |
| Glow | Offline only and light: threshold 0.9, small radius. Never blow out the hero |

Thumbnails are generated by a shared script, so every chapter's thumbnail is built the same way.

---

## 11. Checklists

### 11.1 Building a new chapter (agent workflow)

1. Read this document, the authoring standard and the design system before planning.
2. List the chapter's science phenomena and map each to a science colour (3.2). If one has no colour, stop
   and propose a new row.
3. List heroes per stage, props and environment. Sketch the value staging: what is brightest in each stage.
4. If reference images are given, sample their main hues and clamp them per layer (3.4). Record the
   reference and the resulting tints in the chapter's design notes.
5. Model with the shape language (7.1) and only library materials (7.2). Add Pixi through the shared
   module; never a copy.
6. Place the marker on each stage's valid targets through the shared marker module.
7. Light with the default rig (7.3). Check every stage in the browser at 1280×800: hero brightest, nothing
   clipped, nothing gloomy.
8. Build the launch screen, HUD, captions and colour key from the shared shell (sections 8–9). No
   chapter-specific UI styling.
9. Generate the thumbnail with the shared script (10).
10. Run the review checklist below, then the authoring standard's checklist.

### 11.2 Review checklist

- [ ] Pixi appears (launch, caption bar, in-world guide, thumbnail); no other guide replaces Pixi.
- [ ] Every interactive target uses the shared ring; no other pointer or highlight style.
- [ ] Every glow is a science colour used for its meaning, the marker, or Pixi's face and jet.
- [ ] Colour key shown when two or more science colours or the marker are visible.
- [ ] Only library materials; no one-off materials, no photo-scanned textures.
- [ ] Reference colours clamped per layer; brand layer untouched.
- [ ] Shapes bevelled and simplified; heroes readable from 3 m.
- [ ] Bright default lighting; no bloom, fog or post-processing; no clipped highlights; no gloomy frames.
- [ ] Fonts: Nunito, Instrument Serif (one launch word), Inter; bundled locally.
- [ ] Launch screen, HUD and captions come from the shared shell with brand tokens.
- [ ] Thumbnail generated from the template.
- [ ] Contrast and reduced-motion rules met (authoring standard).
- [ ] Pixi and marker stay inside their budgets (5.5); the chapter stays inside the Quest budget.

---

## 12. What exists and what is still to build

Nothing in sections 4–10 is implemented yet. Build in this order; each step is its own reviewed change.

| # | Work | Where |
| --- | --- | --- |
| 1 | Brand tokens, bundled fonts and the shell restyle (launch, HUD, captions, colour key) | `apps/web/components/simulation-experience/`, `apps/web/public/fonts/` |
| 2 | Material library presets and the shared environment map | `materialFactory.ts`, Blender library module under `scripts/blender/` |
| 3 | Pixi: Blender build script, GLB with `SOURCES.json`, shared host module with expressions and motion | `scripts/blender/`, `apps/web/public/models/pixi/`, `apps/web/lib/world-builder/` |
| 4 | Shared marker module (ring, glow card, arrow) replacing per-chapter highlights | `apps/web/lib/world-builder/` |
| 5 | Thumbnail generator (Blender hero render plus template compositing) | `scripts/` |
| 6 | The next chapter built entirely on the language, as the test of this document | new chapter |
| 7 | Migrate released chapters, the most off-brand first: Ancient Fort, the Super Senses set, Rainwater (shared shell, tray and next-step arrow done 2026-12-15; Pixi, marker ring and world labels still to do) | per chapter |

A headset check on Quest is required after steps 3 and 6: Pixi's outline and glow cards, the glass
treatment and the bright default lighting must hold 72 FPS inside the draw-call and triangle budget.

---

## 13. Reference board

The approved mock-up (thumbnail, launch card, lesson frame, system sheet, Pixi sheet) is a private
claude.ai artifact owned by the project owner: "XR School Design Language Board". Ask the owner for access.
The images in [design-language/](design-language/) are exports from it.

---

## 14. Open decisions

- **Pixi's name** is provisional. Before public release: a trademark search in the education and toy
  classes, and a pronunciation check through the narration voice.
- **Website alignment.** Whether the homepage and library move to these punchier tokens, or keep their
  lighter editorial palette.
- **New science colours** for phenomena not yet covered (sound, magnetism, chemical change).
- **Guest characters.** Which existing chapter characters stay as guests once rebuilt.
