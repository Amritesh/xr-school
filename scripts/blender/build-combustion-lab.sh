#!/bin/sh
# Fetches the CC0 Poly Haven sources (once) and rebuilds the Combustion and Flame master lab scene + previews.
# Usage: BLENDER=/path/to/blender sh scripts/blender/build-combustion-lab.sh [--render]
set -e
python -I scripts/blender/fetch_combustion_sources.py tmp/combustion-lab/sources
"${BLENDER:-blender}" -b --python scripts/blender/build_combustion_lab.py -- tmp/combustion-lab "$@" > /dev/null
echo "Scene: tmp/combustion-lab/combustion_lab.blend"
