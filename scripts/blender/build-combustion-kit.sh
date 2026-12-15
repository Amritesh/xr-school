#!/usr/bin/env bash
# Rebuild the master scene, export the Combustion lab station GLBs and compress them into the app.
# Usage: BLENDER=/path/to/blender scripts/blender/build-combustion-kit.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
G=combustion-lab
OUT="tmp/$G/export"
python -I scripts/blender/fetch_combustion_sources.py "tmp/$G/sources"
"$BLENDER" -b --python scripts/blender/build_combustion_lab.py -- "tmp/$G" > /dev/null
rm -rf "$OUT"
"$BLENDER" -b "tmp/$G/combustion_lab.blend" -P scripts/blender/export_combustion_kit.py -- "$OUT" | grep EXPORT
PH_AUTHORS="Poly Haven contributors (see tmp/combustion-lab/sources/SOURCES.json and docs/releases/combustion-flame-blender-scene.md); XR School project"
MODS="Decimated Poly Haven meshes; plain materials merged into shared vertex-colour materials; box-projected textures baked to 1K with UVs; text converted to mesh; meshopt compression"
SRC="scripts/blender/build_combustion_lab.py + export_combustion_kit.py"
node scripts/optimize-model.mjs "$OUT/lab-room.glb" lab-room --group $G \
  --source "$SRC; Poly Haven: chemistry_set, vintage_microscope, potted_plant_01, potted_plant_02, book_encyclopedia_set_01, painted_wooden_shelves, wooden_display_shelves_01, mounted_fluorescent_lights, metal_stool_02, wall_clock; laminate_floor_02, painted_plaster_wall, wood_table_001, kitchen_wood textures" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s1-bench.glb" s1-bench --group $G \
  --source "$SRC; Poly Haven: magnifying_glass_01, korean_fire_extinguisher_01; wood_table_001, kitchen_wood textures" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s2-triangle.glb" s2-triangle --group $G --source "$SRC; wood_table_001 texture (Poly Haven)" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s3-zones.glb" s3-zones --group $G --source "$SRC; Poly Haven: magnifying_glass_01; wood_table_001 texture" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s4-types.glb" s4-types --group $G --source "$SRC; Poly Haven: bunsen_burner; wood_table_001, kitchen_wood textures" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s5-uses.glb" s5-uses --group $G --source "$SRC; wood_table_001, kitchen_wood, laminate_floor_02 textures (Poly Haven)" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
node scripts/optimize-model.mjs "$OUT/s6-safety.glb" s6-safety --group $G \
  --source "$SRC; Poly Haven: fire_alarm, korean_fire_extinguisher_01; kitchen_wood, wood_table_001 textures" \
  --author "$PH_AUTHORS" --license CC0-1.0 --modifications "$MODS"
