#!/usr/bin/env bash
# Build the headset-ready hill lake for Light and Mirrors and compress it into the app.
# Usage: BLENDER=/path/to/blender scripts/blender/build-light-world-kit.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
OUT="tmp/light-world-kit"
"$BLENDER" -b --python-exit-code 1 --python scripts/blender/build_light_world.py -- "$OUT" --kit | grep -E "EXPORT|Traceback|Error:" || true
node scripts/optimize-model.mjs "$OUT/light-world.glb" light-world --group light-and-mirrors \
  --source "scripts/blender/build_light_world.py + export_light_world_kit.py" --author "XR School project" \
  --license XR-School-original --modifications "Original procedural model; sunlight and shadows baked into vertex colours; meshopt compression"
