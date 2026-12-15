# Electric Current chapter brief (Grades 6–7)

Text of the brief PDF supplied by the project owner on 2026-12-08 (`electric_current_xr_chapter_brief_grades_6_7.pdf`, 9 pages), kept here so builders can read it without the PDF. Where it conflicts with the XR School design language, the design language wins (owner instruction: keep the finalized design elements); see `docs/releases/electric-current-blender-scene.md`.

```text

=== PAGE 1 ===
XR Science Series • Electric Current • Grades 6–7
1
ELECTRIC CURRENT
Complete XR Chapter Brief, Story, Activities & Blender Build Guide
Grades 6–7 • Meta Quest • Blender 3D • Six interactive scenes
Creative direction: Build one bright, friendly Electricity Discovery Lab with a reusable room and six activity stations. Use recognizable
real-world props, optimized materials, simple hand/controller interactions and safe virtual low-voltage circuits. No character models are
required.
Safety: All learner-built circuits are virtual extra-low-voltage battery circuits. Never ask children to touch mains sockets, household
wiring, exposed conductors or damaged electrical equipment.

=== PAGE 2 ===
XR Science Series • Electric Current • Grades 6–7
2
1. Chapter story and learning outcomes
Story title: The Mystery of the Missing Current. The learner enters an electricity discovery lab. A lamp is not working because its circuit
is incomplete. The learner becomes a junior circuit investigator, discovers what current is, builds a working circuit, tests materials,
explores resistance, finds electricity in everyday life and completes a safety challenge.
Suggested duration: 8–12 minutes, with optional free exploration.
Learning objectives
• Describe electric current as the flow of electric charge through a conducting path.
• Identify a cell/battery, wires, switch and bulb in a simple circuit.
• Distinguish a closed circuit (complete path) from an open circuit (broken path).
• Classify familiar materials as conductors or insulators.
• Understand that resistance opposes current and that material, length and thickness affect resistance.
• Recognize light, heating and magnetic effects of current and everyday applications.
• Apply basic electrical safety rules and know when to ask an adult.
Key vocabulary and science accuracy
Current: flow of electric charge. Circuit: complete conducting path. Cell: source of electrical energy. Switch: opens/closes a circuit.
Conductor: lets charge move relatively easily. Insulator: strongly resists charge movement. Resistance: opposition to current.
Ammeter: measures current and is connected in series in a simple circuit.
Use conventional current direction consistently in diagrams (positive to negative through the external circuit). If electrons are mentioned,
explain they drift in the opposite direction in metal wires. A bulb lights only with a complete conducting path and suitable power source. Do
not present the simple battery circuit as a model of household mains electricity. Bulb brightness is only a qualitative indicator, not a
calibrated current measurement.

=== PAGE 3 ===
XR Science Series • Electric Current • Grades 6–7
3
2. Scene reference board
This generated board is the overall style and composition reference, not a technical circuit diagram. Follow the written science
requirements if small labels in the image are unclear.
Environment: bright school science lab, central workbench, rear display board, a few shelves and six clearly separated stations. Blue/cyan
is the interface colour; warm yellow indicates active current/light; green and red indicate success/open-circuit feedback. Keep labels large
and uncluttered for headset readability.

=== PAGE 4 ===
XR Science Series • Electric Current • Grades 6–7
4
3. Six scene storyboards, activities and narration
Scene 1 — What is electric current? (60–75 sec)
Visual setup: Show a transparent oversized wire loop with glowing charge markers moving around it, connected to a cell and lamp. Add
a familiar battery-powered torch nearby.
XR activity: Learner traces the path from cell through wire and lamp and back. Show a simple arrow for conventional current direction.
Narration: “Welcome to the electricity lab! Electric current is the flow of electric charge through a conducting path. In our simple circuit,
the battery provides energy that helps charge move around the complete loop. When the circuit works, the lamp can glow.”
Feedback / learning check: Choose which diagram shows a complete path. The glowing markers are a teaching visualization, not
literally visible inside wires.
Scene 2 — Build a working circuit (90–120 sec)
Visual setup: Use recognizable AA cell/battery holder, red and black insulated leads, small bulb in holder and chunky switch.
XR activity: Grab/connect components into a loop. Bulb glows only when connections are correct and switch is closed. Opening switch or
removing a wire turns it off. Add reset and hint.
Narration: “A circuit needs a complete path. Connect one side of the battery to the lamp, and the other side back to the battery. Close the
switch to complete the path. The lamp lights. Open the switch and the current stops.”
Feedback / learning check: Large snap targets; wire ends snap to highlighted terminals; incorrect connections gently return.
Scene 3 — Conductors and insulators (90 sec)
Visual setup: Testing station with copper, aluminium, steel, plastic, rubber, dry wood and glass samples.
XR activity: Insert each sample into a virtual low-voltage test circuit. An indicator responds; sort samples into conductor and insulator
trays.
Narration: “Some materials let electric charge move through them easily. They are conductors, like copper and aluminium. Other
materials resist the movement of charge and are insulators, like rubber and plastic. That is why wires have metal inside and insulating
covering outside.”
Feedback / learning check: Explain that moisture and contamination can change how some materials behave. Dry wood and glass are
generally insulating in ordinary classroom conditions.
Scene 4 — Resistance in action (90 sec)
Visual setup: Low-voltage circuit with lamp, simulated meter and interchangeable short/long and thick/thin wire samples.
XR activity: Change one variable at a time while battery voltage stays fixed. Show qualitative meter/brightness changes; avoid false
precision.
Narration: “Resistance is how much a material or component opposes electric current. For the same material, a longer wire usually has
more resistance. A thicker wire usually has less resistance. Different materials also resist current differently.”
Feedback / learning check: Ask learner to predict which sample has more resistance, then test. Brightness is approximate feedback.
Scene 5 — Electricity around us (60–90 sec)
Visual setup: Four miniature exhibits: lamp, electric fan, enclosed heater/kettle model and electric bell/electromagnet.
XR activity: Select each exhibit to reveal light, movement, heating or magnetic effect through a simple animation.
Narration: “Electric current is useful in many ways. It can produce light in a lamp, heat in a heater, movement in a fan and magnetic
effects in an electromagnet. Electricity helps power many things we use every day.”
Feedback / learning check: Match each device to light, heat, movement or magnetic effect.
Scene 6 — Be an electricity safety expert (60–90 sec)
Visual setup: Safety corner with hazard sign, dry-hands icon, damaged cable behind barrier, water-near-electricity warning and
adult-help symbol. Socket is warning-only.
XR activity: Respond to scenario cards: wet hands, frayed cable, object near socket, appliance near water. Choose safe action: stay
away and tell an adult.
Narration: “Electricity is useful, but it can be dangerous. Never touch sockets or exposed wires. Keep electrical equipment away from
water. Do not use damaged cables. If you notice a problem, stay away and tell a trusted adult.”
Feedback / learning check: Reward safe choices. Do not simulate electric shock or teach children to repair or handle electrical
equipment.

=== PAGE 5 ===
XR Science Series • Electric Current • Grades 6–7
5
4. Blender asset inventory and scene build
Asset
Sourcing / modelling
Implementation
Lab room
Reuse existing room; improve bench, shelves and
display.
One reusable environment; static/baked lighting.
Battery/cell
Free low-voltage battery model or detailed custom AA
cell holder.
Clear + / – terminals.
Wires
Custom curve-based red/black insulated wires with metal
ends.
Large snap points; visible routing.
Bulb/lamp
Free bulb or custom glass bulb, base and filament.
Controlled emissive on/off state.
Switch
Recognizable toggle/rocker switch model.
Animated open/closed state.
Ammeter
Free analog meter or custom dial.
Simulated reading; series placement.
Material samples
Copper, aluminium, steel, plastic, rubber, dry wood,
glass.
Distinct shapes/materials; sorting trays.
Resistance samples
Custom short/long and thick/thin wire pieces.
One variable changes per test.
Appliances
Free fan, lamp, kettle/heater shell, bell/electromagnet
models.
Show light/heat/motion/magnetic effect.
Safety props
Warning sign, isolated damaged cable, water icon,
adult-help icon.
Warning only; no dangerous interaction.
Asset sourcing
Search BlenderKit free assets first, then Poly Haven, ambientCG, downloadable Sketchfab assets with compatible licenses and local
repositories. Verify each asset's license; record name, author, source URL and license. Download actual model/texture files when access
permits. Do not silently replace a required real prop with a cube if download fails; report the blocker and search term.
Material and lighting direction
Use matte rubber insulation, slightly reflective copper/aluminium/steel, clear bulb glass, ceramic or plastic lamp base and a clean
painted-metal/wood bench. Active current path glows warm yellow; inactive wires remain red/black. Use restrained emission, soft area
lights and baked/static lighting where possible. Avoid excessive transparent overlays and tiny text.
Suggested Blender collections
00_Environment, 01_Circuit_Kit, 02_Conductors_Test, 03_Resistance_Station, 04_Appliances, 05_Safety_Station, 06_UI_Reference,
07_Lighting_Camera. Use clear names such as Battery_PositiveTerminal, Switch_Lever, Bulb_Emitter and Wire_A_SnapPoint.

=== PAGE 6 ===
XR Science Series • Electric Current • Grades 6–7
6
5. Meta Quest compatibility, audio and assessment
XR interaction rules
• Inspect and reuse the existing XR framework and input system before adding components.
• Support controller ray selection and direct grab for large objects; do not require precise finger pinching for wire connectors.
• Use generous snap targets, clear hover/highlight states, confirmation sounds and haptics where supported.
• Provide guided mode with ghosted wire path and free-explore mode; include reset, hint and narration replay.
• Keep learner stationary or within a small turning area. Bring props into comfortable reach.
• Use labels plus icons; do not rely on colour alone for positive/negative or conductor/insulator.
• Use simulated circuit values. Profile materials, draw calls, transparency and performance on the actual Quest headset; do not assume
desktop performance.
Narration and sound cue sheet
• Scene 1: friendly guide intro and subtle laboratory ambience.
• Scene 2: wire snap clicks, switch click, gentle bulb-on chime and quiet off cue.
• Scene 3: sample placement ticks and soft correct/try-again feedback.
• Scene 4: subtle slider ticks and meter needle movement; no electrical arcing sounds.
• Scene 5: quiet fan whoosh, lamp chime, heater hum and bell ding when selected.
• Scene 6: calm safety narration and gentle alert for unsafe choices; no frightening shock sound.
Quick assessment
• What is electric current?
• What must be true for a bulb to light in the simple circuit?
• Name two conductors and two insulators.
• For the same material, which usually has more resistance: a longer or shorter wire?
• What should you do if you see a damaged cable?

=== PAGE 7 ===
XR Science Series • Electric Current • Grades 6–7
7
6. Production phases and acceptance checklist
Phase
Work
Exit criteria
1
Inspect existing repo, Blender, XR input, environment and
asset folders.
Inspection note and reuse plan.
2
Source free assets; verify licenses; build/reuse lab room.
Recognizable props imported; asset manifest.
3
Build circuit kit and open/closed circuit logic.
Correct bulb behaviour, reset and guided mode.
4
Build conductors/insulators and resistance stations.
Sorting and qualitative comparisons work.
5
Build everyday-use exhibits, safety challenge,
narration/audio.
Six scenes connected and playable.
6
Quest integration, optimization, QA and renders.
On-device test and final previews.
Acceptance checklist
I All six scenes share one visual identity and connected story.
I Final hero props are recognizable assets or detailed models, not wireframe placeholders.
I Closed circuit lights bulb; opening switch or disconnecting wire turns it off.
I Conductor/insulator results are scientifically appropriate and explained simply.
I Resistance test changes one factor at a time; no false precision.
I Everyday scene shows light, heat, movement and magnetic effects.
I Safety scene never asks children to interact with mains electricity or repair equipment.
I All interactions work with the project's actual Quest input setup.
I Asset sources and licenses are documented.
I Final materials and performance are tested on the target headset.

=== PAGE 8 ===
XR Science Series • Electric Current • Grades 6–7
8
7. Copy-ready master prompt for Claude / Blender agent
Attach this PDF and the reference board image to Claude. Ask it to inspect the project first, then implement in phases and render
previews after each scene.
ROLE: Act as a senior Blender technical artist, XR learning designer and Meta Quest developer. Build a complete Grade 6–7
chapter called ELECTRIC CURRENT.
FIRST ACTION — INSPECT THE EXISTING PROJECT Inspect the local repository, Blender version, XR framework/runtime, input
system, existing environment, interaction prefabs, asset folders, audio system and build pipeline. Reuse current working
systems. Do not replace architecture without explaining why. Produce an inspection summary and phased plan before
implementation.
VISUAL TARGET Use the attached reference image and this PDF. Build one bright, polished Electricity Discovery Lab with
central workbench, rear display board, shelves and six activity stations. No human characters. Use recognizable real-world
props, good optimized materials, soft lighting and large readable labels. Final hero props must not be wireframe or
primitive-only placeholders.
ASSET SOURCING Search BlenderKit free assets first, then Poly Haven, ambientCG, downloadable Sketchfab assets with
compatible licenses and local repositories. Download actual model/texture files when access permits. Verify license and
record asset name, author, source URL and license. Do not assume every result is free. Do not redistribute source assets
where prohibited. If login/API/terms block automatic download, report the blocker and exact search terms; never claim an
asset was downloaded if it was not.
BUILD SIX CONNECTED SCENES 1. What is electric current? Transparent demonstration wire loop with animated charge markers,
cell and lamp. Explain current as flow of electric charge. 2. Build a circuit. Learner connects low-voltage battery/cell,
wires, switch and bulb. Closed path + closed switch lights bulb; opening switch or disconnecting a wire turns it off. Add
guided ghost path, hint and reset. 3. Conductors and insulators. Test copper, aluminium, steel, plastic, rubber, dry wood
and glass in a simulated low-voltage circuit. Sort results and explain that moisture/contamination can affect behaviour.
4. Resistance in action. Compare same-material wire samples of different lengths and thicknesses, one variable at a time.
Keep voltage fixed. Use qualitative meter/brightness feedback and explain resistance opposes current. 5. Everyday uses.
Use recognizable lamp, fan, enclosed heater/kettle and electric bell/electromagnet to show light, movement, heat and
magnetic effects. 6. Electricity safety. Teach children to stay away from sockets, exposed/damaged wires and wet
electrical equipment; move away and tell a trusted adult. Mains sockets are warning-only visual props, never buildable
components.
SCIENCE REQUIREMENTS Define current as flow of electric charge. Use conventional current direction consistently; if
electron motion is mentioned, explain it is opposite in metal wires. A circuit must be a complete conducting path. An
ammeter is connected in series in a simple circuit. Explain conductors, insulators and resistance at an age-appropriate
level. Do not imply bulb brightness is a precise current measurement. Do not present the battery circuit as household
mains electricity.
SAFETY Only simulate extra-low-voltage battery circuits. Never teach children to touch mains sockets, household wiring,
exposed conductors or damaged equipment. Do not simulate electric shock as a frightening first-person event. Reward moving
away, alerting an adult and seeking help.
BLENDER IMPLEMENTATION Use real assets for battery, bulb, switch, meter, fan, lamp, kettle/heater shell, electric bell and
safety props where suitable. Custom-build circuit board, terminals, connectors, snap points and educational diagrams. Use
curve-based red/black insulated wires with metal ends, controlled bulb emission, organized collections and clear object
names.
XR IMPLEMENTATION Use existing project input. Support controller ray selection and generous grab/snap interactions.
Provide hover states, large targets, reset, hint, guided/free modes and narration replay. Keep learner stationary or
within a small turning area. Do not require precise pinching. Use icons plus labels.
AUDIO Create short friendly narration for each scene and quiet cues: wire snap, switch click, bulb-on chime, material test
confirmation, meter slider ticks, soft appliance ambience and calm safety feedback. Avoid harsh buzzing or dramatic shock
sounds.
DELIVERABLES Project inspection report; asset manifest with source/licence; organized Blender scene with imported assets;
six activity stations and functional circuit logic; narration and sound cue sheet; Quest integration; optimized on-device
build and performance notes; one rendered preview per scene plus hero lab render; list of assumptions, blockers and
unsourced assets.
QUALITY BAR A polished, recognizable educational XR experience, not a wireframe blockout. Prioritize clear learning,
scientific accuracy, simple interactions, child safety, asset licensing and on-device performance. Test in the actual
Quest pipeline.

=== PAGE 9 ===
XR Science Series • Electric Current • Grades 6–7
9
8. Separate scene reference image prompts
Generate one clean 16:9 reference image for each station if the agent needs more detailed visual guidance. Avoid labels and text in
generated images.
Scene 1 — Current flow
Polished stylized-realistic 3D educational science lab, transparent oversized demonstration wire loop with glowing charge
markers moving along it, battery and lamp connected in a complete circuit, warm yellow current path, clean bright
workbench, no people, no text, 16:9.
Scene 2 — Build a circuit
Close-up stylized-realistic 3D educational workbench with recognizable AA battery holder, red and black insulated wires
with metal ends, chunky toggle switch and small clear bulb in holder, components separated for assembly, bright science
lab, no people, no text, 16:9.
Scene 3 — Conductors and insulators
Clean 3D material testing station with separate copper strip, aluminium strip, steel nail, plastic ruler, rubber block,
dry wood and clear glass samples, simple low-voltage battery-bulb test circuit, bright lab bench, no people, no text,
16:9.
Scene 4 — Resistance
3D educational experiment station with low-voltage circuit, small lamp, analog meter and interchangeable wire samples
showing short/thick, long/thick and long/thin, simple slider, uncluttered lab, no people, no text, 16:9.
Scene 5 — Everyday uses
Stylized-realistic 3D educational exhibit of desk lamp, electric fan, closed electric kettle/heater casing and electric
bell/electromagnet on separate miniature plinths in a bright school science lab, no people, no text, 16:9.
Scene 6 — Safety
Bright school science safety station with electrical hazard warning sign, wall socket as warning-only prop, damaged cable
isolated behind clear barrier, water warning icon, dry-hands pictogram and adult-help symbol, no people, no text, 16:9.
Final note: the reference board and image prompts guide composition and style. The written science, interaction and safety
requirements in this PDF take precedence over any generated image details.
```
