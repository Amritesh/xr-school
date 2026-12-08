#!/usr/bin/env bash
# Rebuild the master scene, export the Electric Current station GLBs and Pixi, and compress them into the app.
# Usage: BLENDER=/path/to/blender scripts/blender/build-electric-current-kit.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
G=electric-current-lab
OUT="tmp/electric-current/export"
python -I scripts/blender/fetch_electric_current_sources.py tmp/electric-current/sources
"$BLENDER" -b --python scripts/blender/build_electric_current_lab.py -- tmp/electric-current > /dev/null
rm -rf "$OUT"
"$BLENDER" -b tmp/electric-current/electric_current_lab.blend -P scripts/blender/export_electric_current_kit.py -- "$OUT" \
  | grep "EXPORT .*glb\|EXPORT TOTAL"
PH_AUTHORS="Poly Haven contributors (see tmp/electric-current/sources/SOURCES.json and docs/releases/electric-current-blender-scene.md); XR School project"
MODS="Decimated Poly Haven meshes; library materials merged into shared vertex-colour materials; glass as alpha blend; glow cards replaced by anchors; wires exported as paths; meshopt compression"
SRC="scripts/blender/build_electric_current_lab.py + export_electric_current_kit.py"
kit() {  # kit <file> <extra source text>
  node scripts/optimize-model.mjs "$OUT/$1.glb" "$1" --group $G --source "$SRC; $2" \
    --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
}
kit lab-room "Poly Haven: ceiling_fan, circuit_board, potted_plant_01, potted_plant_02, book_encyclopedia_set_01, painted_wooden_shelves, wooden_display_shelves_01, mounted_fluorescent_lights, metal_stool_02, wall_clock, vintage_microscope"
kit s1-current-flow "Poly Haven: lightbulb_01, small_plastic_torch"
kit s2-circuit-kit "Poly Haven: lightbulb_01"
kit s3-conductors "Poly Haven: lightbulb_01"
kit s4-torch "custom geometry only"
kit s5-appliances "Poly Haven: desk_lamp_arm_01, vintage_electric_kettle"
kit s6-safety "custom geometry only"
node scripts/optimize-model.mjs "$OUT/pixi.glb" pixi --group pixi \
  --source "scripts/blender/xrs_style.py (pixi) + export_electric_current_kit.py; XR School design language section 5" \
  --author "XR School project" --license XR-School-original \
  --modifications "Hero pose; subdivision applied then decimated to 5k triangles; four materials (shell, visor, glow, outline); meshopt compression"
