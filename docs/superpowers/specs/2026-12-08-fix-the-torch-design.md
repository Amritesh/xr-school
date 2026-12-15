# Fix the Torch — station 4 design (replaces Resistance)

Date: 2026-12-08 · Chapter: Electric Current (Grades 6–7) · Branch: `claude/electric-current`

## Why

The owner found the Resistance station unclear ("if I am confused, kids will have no idea") and resistance is not
really in the CBSE Class 6–7 syllabus. A broken torch that the child diagnoses and repairs teaches the chapter's core
idea — a bulb lights only when the path is complete and something pushes the charge — by doing, in about 90 seconds.

## Goals

- One clear job per moment: press the button, tap the part you suspect, fix it, press again.
- The fault is visible: the child sees *why* it fails (beads stop at the break), not just that it fails.
- One or two lines of explanation per fix, in the station 2 coach style.
- Fits the 8–10 minute chapter: ~90 s for the station.

Non-goals: resistance, series/parallel, cell voltage numbers. Anti-goal: trial-and-error guessing (the station 2
problem): every wrong tap gets a reason, and two wrong taps light the arrow on the right part.

## Approach (owner's pick: see-through torch)

Considered: (a) a big see-through torch on the bench — chosen; (b) a real torch opened up with parts in a tray —
rejected: the fault stays hidden, so it becomes guessing which part to swap.

## The station

**3D set (Blender, approved by render before any code):** on the station 4 bench, one oversized torch (~0.5 m long,
lying on a cradle) with a clear plastic body. Inside, readable: two cells end to end, the spring at the back, a
metal strip along the side, a slide button (the switch), the bulb with a visible filament, and the reflector at the
front. Beside it a small spares tray: a fresh cell and a new bulb. Parts are separate nodes so the code can show each
fault: a flat cell with an empty gauge on its label, the strip bent away from the cell (a visible gap), a bulb whose
filament is snapped (intact and broken variants). One current-flow path loops through cells → strip → switch →
bulb → spring.

**Three rounds, one fault each, in order:**

| Round | Fault | What the child sees when they press the button | Fix | Why line |
|---|---|---|---|---|
| 1 | Flat cell | Dark bulb, no beads anywhere; the cell's gauge is empty | "Put in a fresh cell" | A flat cell has no push left, so no charge moves anywhere. |
| 2 | Loose contact | Dark bulb; beads run up to the gap and stop | "Press the strip back" | A gap breaks the path. Current needs a complete path, with no gaps. |
| 3 | Broken bulb | Dark bulb; beads stop at the bulb, the filament is snapped | "Fit a new bulb" | The thin wire inside the bulb is broken, so the path breaks inside the bulb. |

Each round: **Press the button** → torch stays dark → **"Which part stopped the current? Tap it."** → the child taps a
part (cells, strip, bulb, button). Right part: it is shown close up with the fault and the fix button appears. Wrong
part: "This part looks fine. Look where the beads stop." Two wrong taps: the arrow points at the faulty part (Show me
also works). After the fix: **Press the button** → torch lights, beads flow all round → next round. After round 3 the
station is complete.

**Tray:** the station 2 coach card — one step in yellow, its why line, one primary button, plus Hint / Reset / Show me.
The four suspect parts are offered as "Look at the cells / strip / bulb / button" only during the "find it" moment.
Hovering any button moves the arrow onto its part (as now). Parts wear name tags in 3D (as in station 3).

**Guide steps:** "Torch 1: find and fix the fault", "Torch 2: …", "Torch 3: …".

## Knock-on changes

- Scene id `resistance` → `torch`; station name "Fix the torch"; title "Fix the Torch".
- Lesson state, reducer, Show me script, evidence ids (`torch-cell-fixed`, `torch-contact-fixed`, `torch-bulb-fixed`),
  sounds, guide, input, scene adapter, viewer, VR HUD lines.
- Quiz question 4 becomes: "A torch does not light. What could be wrong?" — options "The cell is flat or a contact is
  loose" (correct), "The torch is too heavy", "The room is too bright".
- Narration: two new lines for station 4 (opening + follow-up); generated with the same voice **after the owner
  approves the wording**. Quiz question 4 audio regenerated too.
- Curriculum: the simulation no longer lists `concept-resistance`; station 4 stage text updated; catalog, search,
  quality data and report regenerated.
- Release note budget table updated; station 4 stays at or under ~60 draws.
- `s4-resistance.glb` replaced by `s4-torch.glb`; licences as before (own geometry, CC0 only if anything is imported).

## Left to the builder

Exact torch proportions and colours (XR School design language: punchy, high contrast, no bloom), the close-up
camera move on inspection, bead speeds, and the wording of non-key feedback lines.

## Not covered / risks

Quest not tested (as for the rest of the chapter). Round order is fixed, so a second play-through repeats the same
faults — acceptable for a 90-second station.
