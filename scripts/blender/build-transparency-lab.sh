#!/usr/bin/env bash
# Re-export the Transparency Lab models from the authored Blender scene and compress them into the app.
# Usage: scripts/blender/build-transparency-lab.sh [path/to/transparency_lab_xr.blend]
set -euo pipefail
cd "$(dirname "$0")/../.."
SCENE="${1:-E:/My Works/TurboTHR/XR-School-Projects/transparency-scene-claude/transparency_lab_xr.blend}"
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
G=transparency-lab
OUT="tmp/$G"
rm -rf "$OUT"
"$BLENDER" -b "$SCENE" -P scripts/blender/export_transparency_lab.py -- "$OUT"
node scripts/optimize-model.mjs "$OUT/room.glb" room --group $G \
  --source "Poly Haven: potted_plant_02, potted_plant_04, wooden_display_shelves_01, book_encyclopedia_set_01 models; walnut_veneer, oak_veneer_01, plastered_wall_04, laminate_floor_02 textures; plus XR School original room, table and board (transparency-scene-claude/scripts/build_scene.py)" \
  --author "Poly Haven contributors; XR School project" --license CC0-1.0 \
  --modifications "Joined into one static mesh per material; books and plants decimated; tints baked into 1K textures; meshopt compression"
node scripts/optimize-model.mjs "$OUT/props.glb" props --group $G \
  --source "XR School original (transparency-scene-claude/scripts/build_scene.py); oak_veneer_01 texture from Poly Haven" \
  --author "XR School project; Poly Haven contributors" --license CC0-1.0 \
  --modifications "Stands and mug handle joined; tint baked into 1K texture; meshopt compression"
node scripts/optimize-model.mjs "$OUT/toy-car.glb" toy-car --group $G --source "transparency-scene-claude/scripts/build_scene.py" \
  --author "XR School project" --license XR-School-original \
  --modifications "Original procedural model; 25 parts joined, one primitive per material; meshopt compression"
node scripts/optimize-model.mjs "$OUT/torch.glb" torch --group $G --source "transparency-scene-claude/scripts/build_scene.py" \
  --author "XR School project" --license XR-School-original --modifications "Original procedural model; parts joined; meshopt compression"
cp "$OUT/window-view.jpg" "apps/web/public/models/$G/window-view.jpg"
echo "Now update the window-view.jpg entry (bytes, sha256) in apps/web/public/models/$G/SOURCES.json"
