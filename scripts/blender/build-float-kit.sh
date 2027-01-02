#!/usr/bin/env bash
# Build the headset-ready pond for "What Floats, What Sinks?": a light model and five pictures of light, compressed into the app.
# Usage: BLENDER=/path/to/blender scripts/blender/build-float-kit.sh [part ...]   (parts: near ground far things kit; default all)
set -uo pipefail
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
OUT="tmp/float-kit"
mkdir -p "$OUT"
for part in ${@:-near ground far things kit}; do
  timeout 900 "$BLENDER" --factory-startup -b --python-exit-code 1 --python scripts/blender/build_float_pond.py -- "$OUT/$part" --kit --parts "$part" > "$OUT/$part.log" 2>&1 &
done
wait
grep -hE "EXPORT|BAKED|RENDERED|KIT|Traceback|Error:|line [0-9]" "$OUT"/*.log | grep -v HIPEW
node scripts/optimize-model.mjs "$OUT/kit/pond-kit.glb" pond --group float-or-sink --source "scripts/blender/build_float_pond.py + export_float_kit.py" \
  --author "XR School project" --license XR-School-original --modifications "Original procedural models; morning light painted in; meshopt compression"
node scripts/make-float-pictures.mjs "$OUT"
