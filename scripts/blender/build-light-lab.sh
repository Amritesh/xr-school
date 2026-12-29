#!/bin/sh
# Fetches the Light and Mirrors sources (once) and rebuilds the lab scene + previews.
# Usage: BLENDER=/path/to/blender sh scripts/blender/build-light-lab.sh [--render] [--samples 128] [--only CAM_S1]
set -e
python -I scripts/blender/fetch_light_sources.py tmp/light/sources
"${BLENDER:-blender}" -b --python scripts/blender/build_light_lab.py -- tmp/light "$@" > /dev/null
echo "Scene: tmp/light/light_lab.blend"
