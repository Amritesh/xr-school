"""Render shots from the pond saved by build_float_pond.py --save.

Usage: blender --factory-startup -b <pond.blend> --python scripts/blender/render_float_pond.py -- <out> --only 1,2a [--samples N] [--percent P]
"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xrs_style as xs  # noqa: E402

A = sys.argv[sys.argv.index("--") + 1:]


def arg(flag, default):
    return A[A.index(flag) + 1] if flag in A else default


xs.render_settings(samples=int(arg("--samples", 96)), exposure=.06)
sc = bpy.context.scene
sc.render.resolution_percentage = int(arg("--percent", 100))
for k in arg("--only", "1").split(","):
    for c in bpy.data.collections:
        if c.name.startswith("Shot_"):
            c.hide_render = c.name != "Shot_" + k
    sc.camera = bpy.data.objects["CAM_" + k]
    sc.render.filepath = os.path.join(os.path.abspath(A[0]), f"shot-{k}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", k, flush=True)
