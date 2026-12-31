#!/usr/bin/env bash
# Build the headset-ready kitchen garden for Plant Pollination and compress it into the app.
# Usage: BLENDER=/path/to/blender scripts/blender/build-pollination-kit.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
OUT="tmp/pollination-kit"
"$BLENDER" --factory-startup -b --python-exit-code 1 --python scripts/blender/build_pollination_garden.py -- "$OUT" --kit | grep -E "STILL|EXPORT|BAKED|KIT|Traceback|Error|line [0-9]" || true
node scripts/optimize-model.mjs "$OUT/pollination-garden.glb" pollination-garden --group plant-pollination \
  --source "scripts/blender/build_pollination_garden.py + export_pollination_kit.py" --author "XR School project" \
  --license XR-School-original --modifications "Original procedural model; morning light baked into vertex colours and one ground picture; meshopt compression"
mkdir -p apps/web/lib/pollen
cp "$OUT/gardenAnchors.json" apps/web/lib/pollen/gardenAnchors.json
