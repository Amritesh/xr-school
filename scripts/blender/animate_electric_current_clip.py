"""Render a short look-test clip of station 2: current flows, the switch opens and everything stops, then it closes.

Opens the master scene built by build_electric_current_lab.py (never saves it). The yellow charge beads and arrow
cones of the closed circuit move along the three leads in conventional direction (+ through the switch and bulb
back to −). When the switch lever flips open the beads stop everywhere at once and the bulb fades; when it closes,
they start again together. Beads are already in the wires: nothing drains out of the cell.

This is the look reference for the playable chapter, where the same motion is driven at runtime along the wire
paths in s2-circuit-kit.glb.

Run:
  blender -b tmp/electric-current/electric_current_lab.blend -P scripts/blender/animate_electric_current_clip.py -- \
      <out.mp4> [--samples 32] [--frames 120] [--stills 30,62,75,100]
  --stills writes PNGs of those frames next to <out> instead of the video (quick look checks).
"""
import math
import os
import sys

import bpy
from mathutils import Vector
from mathutils.geometry import interpolate_bezier

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(ARGS[0])
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 32
FRAMES = int(ARGS[ARGS.index("--frames") + 1]) if "--frames" in ARGS else 120
STILLS = [int(f) for f in ARGS[ARGS.index("--stills") + 1].split(",")] if "--stills" in ARGS else []
FPS = 24
SPEED = 0.10  # metres per second along the leads
objs = bpy.data.objects
scene = bpy.context.scene

# switch timing (frames): open, then close again
OPEN_AT, CLOSE_AT, FLIP = round(FRAMES * 0.45), round(FRAMES * 0.72), 5


def polyline(curve_obj):
    sp = curve_obj.data.splines[0]
    bps = list(sp.bezier_points)
    pts = []
    for a, b in zip(bps, bps[1:]):
        pts.extend(interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, 32)[:-1])
    pts.append(bps[-1].co.copy())
    return [curve_obj.matrix_world @ p for p in pts]


# ----------------------------------------------------------------- the loop: + post, A, switch, B, bulb, C, − post
wires = [polyline(objs[n]) for n in ("Wire_A", "Wire_B", "Wire_C")]
plus = objs["Battery_PositiveTerminal_SnapPoint"].matrix_world.translation
if (wires[0][0] - plus).length > (wires[2][-1] - plus).length:  # leads run the other way: reverse the loop
    wires = [list(reversed(w)) for w in reversed(wires)]
loop, lengths = [], []
for w in wires:  # the jump across each component counts as zero length: current passes through it
    for i, p in enumerate(w):
        if loop and i > 0:
            lengths.append(lengths[-1] + (p - loop[-1]).length)
        else:
            lengths.append(lengths[-1] if lengths else 0.0)
        loop.append(p)
total = lengths[-1]


def at(s):
    """Position and tangent at arc length s (wrapping round the loop)."""
    s %= total
    for i in range(1, len(loop)):
        if lengths[i] >= s and lengths[i] > lengths[i - 1]:
            f = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
            return loop[i - 1].lerp(loop[i], f), (loop[i] - loop[i - 1]).normalized()
    return loop[-1], (loop[-1] - loop[-2]).normalized()


def speed(frame):
    """1 while the switch is closed, 0 while open, eased over the flip."""
    def ease(x):
        x = min(1.0, max(0.0, x))
        return x * x * (3 - 2 * x)
    if frame < OPEN_AT:
        return 1.0
    if frame < CLOSE_AT:
        return 1.0 - ease((frame - OPEN_AT) / FLIP)
    return ease((frame - CLOSE_AT - FLIP) / FLIP)


distance = [0.0]
for f in range(1, FRAMES + 1):
    distance.append(distance[-1] + SPEED / FPS * speed(f))

# ----------------------------------------------------------------- beads and arrows
markers = sorted([o for o in objs if o.name.startswith("S2_Charge")], key=lambda o: o.name)
for o in markers:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
    o.rotation_mode = "QUATERNION"
for k, o in enumerate(markers):
    start = total * k / len(markers)
    for f in range(1, FRAMES + 1):
        p, tangent = at(start + distance[f])
        o.location = p
        o.keyframe_insert("location", frame=f)
        if "_Arrow" in o.name:
            o.rotation_quaternion = tangent.to_track_quat("Z", "Y")
            o.keyframe_insert("rotation_quaternion", frame=f)

# ----------------------------------------------------------------- switch lever (−24° closed, +24° open)
lever = objs["Switch_Lever"]
for frame, angle in ((OPEN_AT, -24), (OPEN_AT + FLIP, 24), (CLOSE_AT, 24), (CLOSE_AT + FLIP, -24)):
    lever.rotation_euler[1] = math.radians(angle)
    lever.keyframe_insert("rotation_euler", index=1, frame=frame)

# ----------------------------------------------------------------- bulb: glow, halo and light fade with the current
def own_glow(o):
    m = o.active_material.copy()
    o.active_material = m
    return next(n for n in m.node_tree.nodes if n.type == "EMISSION").inputs["Strength"]


fades = [(own_glow(objs[n]), None) for n in ("Bulb_Bulb_Emitter", "Bulb_Bulb_Glow")]
halo = objs["Bulb_Halo"]
light = objs["Bulb_Light"].data
for socket, _ in fades:
    on = socket.default_value
    for frame, level in ((OPEN_AT, 1), (OPEN_AT + FLIP + 2, 0.02), (CLOSE_AT + FLIP, 0.02), (CLOSE_AT + 2 * FLIP, 1)):
        socket.default_value = on * level
        socket.keyframe_insert("default_value", frame=frame)
on_scale, on_energy = halo.scale.copy(), light.energy
for frame, level in ((OPEN_AT, 1), (OPEN_AT + FLIP + 2, 0.0), (CLOSE_AT + FLIP, 0.0), (CLOSE_AT + 2 * FLIP, 1)):
    halo.scale = on_scale * max(level, 0.001)
    halo.keyframe_insert("scale", frame=frame)
    light.energy = on_energy * level
    light.keyframe_insert("energy", frame=frame)

# ----------------------------------------------------------------- render
for c in bpy.data.collections:
    if c.name == "S2_State_Open":
        c.hide_render = True
    elif c.name == "S2_State_Closed":
        c.hide_render = False
    elif c.name.startswith("Pixi_"):
        c.hide_render = c.name != "Pixi_S2"
scene.camera = objs["CAM_S2_Closed"]
scene.frame_start, scene.frame_end = 1, FRAMES
scene.render.fps = FPS
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1280, 720, 100
print("CLIP loop", round(total, 3), "m;", len(markers), "markers; open", OPEN_AT, "close", CLOSE_AT)
if STILLS:
    scene.render.resolution_percentage = 50
    for f in STILLS:
        scene.frame_set(f)
        scene.render.filepath = os.path.splitext(OUT)[0] + f"_{f:03d}.png"
        bpy.ops.render.render(write_still=True)
    sys.exit(0)
settings = scene.render.image_settings
if hasattr(settings, "media_type"):
    settings.media_type = "VIDEO"
settings.file_format = "FFMPEG"
scene.render.ffmpeg.format = "MPEG4"
scene.render.ffmpeg.codec = "H264"
scene.render.ffmpeg.constant_rate_factor = "HIGH"
scene.render.filepath = OUT
bpy.ops.render.render(animation=True)
print("CLIP written", OUT)
