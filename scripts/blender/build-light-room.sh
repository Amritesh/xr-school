#!/usr/bin/env bash
# Bake the Chalk & ink classroom for Light and Mirrors and compress it into the app.
# Needs tmp/light/light_lab.blend from build-light-lab.sh. Usage: scripts/blender/build-light-room.sh [--samples 96]
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
OUT="tmp/light-room"
"$BLENDER" -b tmp/light/light_lab.blend --python-exit-code 1 --python scripts/blender/export_light_room.py -- "$OUT" "$@" 2>&1 | grep -E "EXPORT|Traceback|Error|line [0-9]+" || true
node scripts/optimize-model.mjs "$OUT/light-room.glb" light-room --group light-and-mirrors \
  --source "scripts/blender/build_light_lab.py + export_light_room.py; props from polyhaven.com" --author "XR School project; Poly Haven" \
  --license "XR-School-original; CC0-1.0 (Poly Haven props)" --modifications "Simplified, joined, light baked into textures; meshopt compression"
