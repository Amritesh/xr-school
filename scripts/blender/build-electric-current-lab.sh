#!/bin/sh
# Fetches the CC0 Poly Haven sources (once) and rebuilds the Electric Current lab scene + previews.
# Usage: BLENDER=/path/to/blender sh scripts/blender/build-electric-current-lab.sh [--render] [--samples 128]
set -e
python -I scripts/blender/fetch_electric_current_sources.py tmp/electric-current/sources
"${BLENDER:-blender}" -b --python scripts/blender/build_electric_current_lab.py -- tmp/electric-current "$@" > /dev/null
echo "Scene: tmp/electric-current/electric_current_lab.blend"
