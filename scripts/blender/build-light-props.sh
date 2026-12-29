#!/usr/bin/env bash
# Build the equipment for the Light chapter and compress it into the app.
# Needs tmp/light/sources from fetch_light_sources.py. Usage: scripts/blender/build-light-props.sh [--look]
set -euo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
OUT="tmp/light-props"
"$BLENDER" -b --python-exit-code 1 --python scripts/blender/build_light_props.py -- tmp/light/sources "$OUT" "$@" 2>&1 | grep -E "PROPS|Traceback|Error|line [0-9]+" || true
node scripts/optimize-model.mjs "$OUT/light-props.glb" light-props --group light-and-mirrors \
  --source "scripts/blender/build_light_props.py; toy horse from https://polyhaven.com/a/horse_statue_01" --author "XR School project; Rico Cilliers (Poly Haven)" \
  --license "XR-School-original; CC0-1.0 (toy horse)" --modifications "Horse simplified and repainted; all paint and contact shade baked into one texture; meshopt compression"
