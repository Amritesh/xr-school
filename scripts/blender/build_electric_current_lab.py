"""Builds the Electric Current discovery lab (six stations) on the XR School design language.

Run headless (after scripts/blender/fetch_electric_current_sources.py):
  blender -b --python scripts/blender/build_electric_current_lab.py -- <out_dir> [--render] [--only CAM_Hero,CAM_S1]
      [--samples 96]

Writes <out_dir>/electric_current_lab.blend and, with --render, <out_dir>/renders/<camera>.png.

Layout (Blender Z up, metres): the learner starts at (0, -1.8) facing +Y. Every station faces the start
point. 1 current loop on the hero bench at the back, 2 circuit kit front left, 3 conductors front right,
4 fix the torch on the left near the windows, 5 everyday uses on the right, 6 safety on the front wall.
Pixi has one pose per station in 06_UI_Reference/Pixi_Poses (the runtime moves one Pixi between them).
Science glows: sci-energy yellow for current and light, sci-heat orange for heating. Magnetism has no
science colour yet (design language section 14), so the electromagnet shows its effect physically:
paper clips held by the nail.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xrs_style as xs  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["tmp/electric-current"]
OUT = os.path.abspath(ARGS[0])
RENDER = "--render" in ARGS
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
EXTERIOR_STRENGTH = float(ARGS[ARGS.index("--ext") + 1]) if "--ext" in ARGS else 1.3
EXTERIOR_ROTATION = float(ARGS[ARGS.index("--extrot") + 1]) if "--extrot" in ARGS else 0.0
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 96
SRC = os.path.abspath(os.path.join("tmp", "electric-current", "sources"))
os.makedirs(OUT, exist_ok=True)
random.seed(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
SCENE.name = "ElectricCurrentLab"
SCENE.unit_settings.system = "METRIC"
SCENE.render.fps = 24

LEARNER = Vector((0.0, -1.8, 0.0))
B, S = xs.BRAND, xs.SCIENCE

# --------------------------------------------------------------------------- collections (brief section 4)
ROOT = xs.collection("ELECTRIC_CURRENT_LAB")
C_ENV = xs.collection("00_Environment", ROOT)
C_S = {
    1: xs.collection("S1_CurrentFlow", ROOT),
    2: xs.collection("S2_CircuitKit", ROOT),
    3: xs.collection("S3_ConductorsTest", ROOT),
    4: xs.collection("S4_TorchStation", ROOT),
    5: xs.collection("S5_Appliances", ROOT),
    6: xs.collection("S6_SafetyStation", ROOT),
}
C_S2_OPEN = xs.collection("S2_State_Open", C_S[2])
C_S2_CLOSED = xs.collection("S2_State_Closed", C_S[2])
C_UI = xs.collection("06_UI_Reference", ROOT)
C_PIXI = xs.collection("Pixi_Poses", C_UI)
C_LC = xs.collection("07_Lighting_Camera", ROOT)

# --------------------------------------------------------------------------- materials (library presets only)

def clear_plastic():
    """See-through torch body: near-air IOR so the parts inside read clearly instead of a mirror-like shell."""
    m = xs.mat("glass").copy()
    m.name = "XRS_Glass_ClearPlastic"
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["IOR"].default_value = 1.02
    p.inputs["Roughness"].default_value = 0.02
    return m


def window_glass():
    """Library glass with a low IOR: a thin pane then shows the garden instead of mirroring the lit room."""
    m = xs.mat("glass").copy()
    m.name = "XRS_Glass_WindowPane"
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["IOR"].default_value = 1.05
    return m


M = {
    "wall": xs.flat("#AA98E1", "ClassroomWall", 0.8),  # classroom-wall tint inside the environment clamp
    "ceiling": xs.flat("#F4F0FF", "Ceiling", 0.9),
    "skirting": xs.flat("#5B3FC4", "Skirting", 0.6),
    "floor": xs.mat("wood", "#D9A877", dark="#B98250", grain_scale=0.22, label="Floor"),
    "benchtop": xs.mat("wood", grain_scale=0.9, label="Bench"),
    "cabinet": xs.mat("painted_metal", "#EFE9FF", label="Cabinet"),
    "purple_metal": xs.mat("painted_metal"),
    "night_metal": xs.mat("painted_metal", B["night_raised"], label="Night"),
    "chrome": xs.mat("chrome"),
    "steel": xs.mat("brushed_metal", "#9EA4AE", label="Steel"),
    "aluminium": xs.mat("brushed_metal", "#D8DCE3", label="Aluminium"),
    "copper": xs.mat("brushed_metal", "#C8743F", label="Copper"),
    "glass": xs.mat("glass"),
    "white_plastic": xs.mat("plastic", B["paper"], label="White"),
    "grey_plastic": xs.mat("plastic", "#3A3550", label="Grey"),
    "yellow_plastic": xs.mat("plastic"),
    "blue_plastic": xs.mat("plastic", "#3D6BFF", label="Blue"),
    "red_plastic": xs.mat("plastic", "#E5323E", label="Red"),
    "ceramic": xs.mat("ceramic", "#F7F3FF", label="White"),
    "rubber_red": xs.mat("rubber", "#D92B37", label="Red"),
    "rubber_black": xs.mat("rubber", "#26242E", label="Black"),
    "rubber_grey": xs.mat("rubber", "#55505F", label="Grey"),
    "wood": xs.mat("wood", grain_scale=4.0, label="Sample"),
    "fabric": xs.mat("fabric", "#5B3FC4", label="Purple"),
    "water": xs.mat("water"),
    "paper": xs.flat("#FFFDF7", "Paper", 0.7),
    "backdrop": xs.flat("#7E66D6", "Backdrop", 0.75),
    "safety_panel": xs.flat("#EDE7FA", "SafetyPanel", 0.7),
    "pinboard": xs.mat("fabric", "#C9A27A", label="Cork"),
    "night_board": xs.flat(B["night"], "NightBoard", 0.35),
    "window_glass": window_glass(),
    "clear_plastic": clear_plastic(),
    # science glows
    "energy": xs.glow(S["energy"], 4.0, "Energy"),
    "energy_soft": xs.glow(S["energy"], 2.0, "EnergySoft"),
    "filament": xs.glow("#FFE7A0", 18.0, "Filament"),
    "filament_dim": xs.glow("#FFB347", 3.0, "FilamentDim"),
    "heat": xs.glow(S["heat"], 4.0, "Heat"),
    "bulb_halo": xs.glow_card(S["energy"], 0.8, "BulbHalo"),
    "bulb_glow": xs.glow("#FFE38A", 6.0, "BulbGlow"),
    "bulb_glow_dim": xs.glow("#FFB54A", 1.4, "BulbGlowDim"),
    "heat_halo": xs.glow_card(S["heat"], 0.8, "HeatHalo"),
    # icons (flat printed signs, not glows)
    "sign_yellow": xs.mat("plastic", B["yellow"], label="Sign"),
    "sign_night": xs.mat("plastic", B["night"], label="SignNight"),
    "sign_white": xs.mat("plastic", "#FFFFFF", label="SignWhite"),
    "sign_blue": xs.mat("plastic", "#2F6BFF", label="SignBlue"),
    "sign_green": xs.mat("plastic", "#2FBF5B", label="SignGreen"),
    "ghost": xs.glow("#FFFFFF", 1.2, "GhostPath"),
}


# --------------------------------------------------------------------------- small helpers
def slab(name, pts, depth, coll, material, loc=(0, 0, 0), rot=(0, 0, 0), bev=0.002):
    """Extruded 2D shape. pts are (x, z) in the object's XZ plane; the front face looks down -Y."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, 0.0, z)) for x, z in pts]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]:
        v.co.y += depth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    if bev:
        xs.bevel(o, bev, 2)
    o.location = loc
    o.rotation_euler = tuple(math.radians(a) for a in rot)
    return xs.assign(o, material)


def circle_pts(r, n=40, cx=0.0, cz=0.0, a0=0.0, a1=math.tau):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cz + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n)]


BOLT = [(0.08, 0.5), (-0.22, -0.02), (-0.02, -0.02), (-0.12, -0.5), (0.24, 0.07), (0.04, 0.07), (0.2, 0.5)]


def scaled(pts, s, dx=0.0, dz=0.0):
    return [(x * s + dx, z * s + dz) for x, z in pts]


def import_model(slug, coll, name=None):
    """Imports a Poly Haven glTF, parents its meshes under one empty and returns the empty."""
    folder = os.path.join(SRC, "models", slug)
    path = next(os.path.join(folder, f) for f in os.listdir(folder) if f.endswith(".gltf"))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    root = xs.empty(name or f"PH_{slug}", (0, 0, 0), coll)
    for o in new:
        xs.link(o, coll)
        if o.parent is None:
            o.parent = root
    return root


def resurface(root, rules):
    """Replace imported materials whose name contains a key with a library preset (design language 7.2)."""
    for o in [root] + list(root.children_recursive):
        if o.type != "MESH":
            continue
        for slot in o.material_slots:
            for key, material in rules:
                if slot.material and key in slot.material.name:
                    slot.material = material
                    break


def place(obj, loc, rot_z=0.0, scale=None):
    obj.location = loc
    obj.rotation_euler = (0, 0, math.radians(rot_z))
    if scale is not None:
        obj.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return obj


def duplicate(root, coll, name):
    mapping, stack = {}, [root]
    while stack:
        src = stack.pop()
        dup = src.copy()
        coll.objects.link(dup)
        mapping[src] = dup
        stack.extend(src.children)
    for src, dup in mapping.items():
        if src.parent in mapping:
            dup.parent = mapping[src.parent]
    mapping[root].parent = None
    mapping[root].name = name
    return mapping[root]


def station_frame(n, loc, face=LEARNER):
    """Group empty for a station; its local -Y (front) faces the learner's start point."""
    g = xs.group(f"S{n}_Root", C_S[n], loc, xs.yaw_towards(loc, face))
    return g


def adopt(group, objs):
    """Parent objects that were built at local coordinates (group at origin) to the group."""
    for o in objs:
        if o.parent is None and o is not group:
            o.parent = group
    return group


def built_since(before):
    return [o for o in bpy.data.objects if o not in before]


def point_light(name, loc, colour, energy, radius=0.01, coll=None):
    d = bpy.data.lights.new(name, "POINT")
    d.energy, d.shadow_soft_size = energy, radius
    d.color = colour
    o = bpy.data.objects.new(name, d)
    (coll or C_LC).objects.link(o)
    o.location = loc
    return o


def area_light(name, loc, target, energy, colour, size, coll=None, shape="SQUARE", size_y=None):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.color, d.size = energy, colour, size
    if size_y:
        d.shape, d.size_y = "RECTANGLE", size_y
    o = bpy.data.objects.new(name, d)
    (coll or C_LC).objects.link(o)
    o.location = loc
    t = xs.empty(name + "_Target", target, coll or C_LC)
    c = o.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = t, "TRACK_NEGATIVE_Z", "UP_Y"
    return o


# --------------------------------------------------------------------------- reusable kit props
def terminal_post(name, loc, coll, cap):
    parts = [xs.cyl(name + "_Base", 0.011, 0.008, (loc[0], loc[1], loc[2] + 0.004), coll, M["chrome"]),
             xs.cyl(name + "_Cap", 0.0085, 0.016, (loc[0], loc[1], loc[2] + 0.016), coll, cap)]
    snap = xs.empty(name + "_SnapPoint", (loc[0], loc[1], loc[2] + 0.026), coll, size=0.02, kind="SPHERE")
    return parts + [snap]


def plus_sign(name, loc, coll, size=0.014, minus=False, rot=(0, 0, 0)):
    bar = size * 0.24
    objs = [xs.box(name + "_H", (size, bar, bar * 0.5), loc, coll, M["sign_white"], bev=0)]
    if not minus:
        objs.append(xs.box(name + "_V", (bar, size, bar * 0.5), loc, coll, M["sign_white"], bev=0))
    return objs


def cell(name, loc, coll, length=0.062, r=0.017, axis="X", positive_dir=1):
    """A chunky 1.5 V cell (D size): night wrap, yellow band, chrome + nub and - plate."""
    rot = (0, 90, 0) if axis == "X" else (90, 0, 0)
    d = Vector((1, 0, 0)) if axis == "X" else Vector((0, 1, 0))
    c = Vector(loc)
    objs = [xs.cyl(name + "_Body", r, length * 0.9, c, coll, M["night_metal"], rot=rot),
            xs.cyl(name + "_Band", r * 1.01, length * 0.22, c + d * positive_dir * length * 0.3, coll,
                   M["yellow_plastic"], rot=rot, bev=0.0005)]
    objs.append(xs.cyl(name + "_Positive", r * 0.32, length * 0.08, c + d * positive_dir * length * 0.48, coll,
                       M["chrome"], rot=rot))
    objs.append(xs.cyl(name + "_Negative", r * 0.92, length * 0.03, c - d * positive_dir * length * 0.465, coll,
                       M["chrome"], rot=rot))
    return objs


def battery_holder(name, loc, coll, rot_z=0.0):
    """Two cells end to end in a tray; red (+) and black (-) posts with printed + and - marks."""
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.08)
    xs.box(name + "_Tray", (0.17, 0.05, 0.022), (0, 0, 0.011), coll, M["grey_plastic"])
    for side in (-1, 1):
        xs.box(name + f"_End{side}", (0.012, 0.05, 0.045), (side * 0.079, 0, 0.0225), coll, M["grey_plastic"])
    for i, x in enumerate((-0.034, 0.034)):
        cell(name + f"_Cell{i}", (x, 0, 0.034), coll)
    terminal_post("Battery_PositiveTerminal" if name == "Battery" else name + "_PositiveTerminal",
                  (0.07, -0.04, 0.0), coll, M["rubber_red"])
    terminal_post("Battery_NegativeTerminal" if name == "Battery" else name + "_NegativeTerminal",
                  (-0.07, -0.04, 0.0), coll, M["rubber_black"])
    xs.box(name + "_PostPlate", (0.17, 0.04, 0.006), (0, -0.04, 0.003), coll, M["grey_plastic"], bev=0.001)
    plus_sign(name + "_Plus", (0.045, -0.04, 0.0065), coll)
    plus_sign(name + "_Minus", (-0.045, -0.04, 0.0065), coll, minus=True)
    adopt(g, built_since(before))
    return place(g, loc, rot_z)


_BULB = None


def bulb_holder(name, loc, coll, state="off", rot_z=0.0, scale=0.55, k=1.0):
    """Small bulb in a ceramic holder with two posts. state: 'off', 'dim' or 'on'."""
    global _BULB
    if _BULB is None:
        _BULB = import_model("lightbulb_01", C_LIB, "PH_Lightbulb")
        resurface(_BULB, [("glass", M["glass"]), ("base", M["aluminium"])])
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.06)
    xs.box(name + "_Base", (0.09, 0.07, 0.016), (0, 0, 0.008), coll, M["white_plastic"])
    xs.lathe(name + "_Holder", [(0.0, 0.016), (0.022, 0.016), (0.022, 0.03), (0.018, 0.036), (0.016, 0.05),
                                (0.0, 0.05)], coll, M["ceramic"])
    xs.cyl(name + "_SocketRing", 0.0165, 0.006, (0, 0, 0.051), coll, M["chrome"])
    terminal_post(name + "_TerminalA", (-0.033, -0.022, 0.016), coll, M["chrome"])
    terminal_post(name + "_TerminalB", (0.033, -0.022, 0.016), coll, M["chrome"])
    bulb = duplicate(_BULB, coll, name + "_Bulb")
    place(bulb, (0, 0, 0.05 + 0.017 * scale), 0, scale)
    fil_z = 0.05 + (0.017 + 0.045) * scale
    if state != "off":
        fil = xs.torus(name + "_Bulb_Emitter", 0.006 * scale / 0.55, 0.0013, (0, 0, fil_z), coll,
                       M["filament"] if state == "on" else M["filament_dim"], rot=(90, 0, 0), minor=8)
        fil.visible_shadow = False
        inner = xs.sphere(name + "_Bulb_Glow", 0.019 * scale, (0, 0, fil_z + 0.004 * scale), coll,
                          M["bulb_glow"] if state == "on" else M["bulb_glow_dim"], scale=(1, 1, 1.1), sub=0)
        inner.visible_shadow = False
    adopt(g, built_since(before))
    place(g, loc, rot_z, k)
    bpy.context.view_layer.update()
    if state != "off":
        world = g.matrix_world @ Vector((0, 0, fil_z))
        point_light(name + "_Light", world, (1.0, 0.82, 0.45), (6.0 if state == "on" else 0.8) * k * k, 0.008 * k,
                    coll)
        halo = xs.sphere(name + "_Halo", 0.07 * scale / 0.55 * k * (1.0 if state == "on" else 0.6), world, coll,
                         M["bulb_halo"], sub=0)
        halo.visible_shadow = False
    return g


def toggle_switch(name, loc, coll, closed=True, rot_z=0.0):
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.06)
    xs.box(name + "_Base", (0.12, 0.07, 0.016), (0, 0, 0.008), coll, M["white_plastic"])
    xs.box(name + "_Housing", (0.05, 0.04, 0.03), (0, 0.006, 0.031), coll, M["purple_metal"])
    lever = xs.cyl("Switch_Lever" if name == "Switch" else name + "_Lever", 0.0045, 0.05, (0, 0, 0), coll,
                   M["chrome"])
    knob = xs.sphere(name + "_Knob", 0.011, (0, 0, 0.026), coll, M["red_plastic"])
    knob.parent = lever
    lever.location = (0, 0.006, 0.05)
    lever.rotation_euler = (0, math.radians(-24 if closed else 24), 0)
    terminal_post(name + "_TerminalA", (-0.045, -0.022, 0.016), coll, M["chrome"])
    terminal_post(name + "_TerminalB", (0.045, -0.022, 0.016), coll, M["chrome"])
    adopt(g, built_since(before))
    return place(g, loc, rot_z)


def wire(name, pts, coll, colour="red", ends=True):
    """Insulated lead: rubber tube with chrome ferrule ends (curve-based, as the brief asks)."""
    m = M["rubber_red"] if colour == "red" else M["rubber_black"]
    t = xs.tube(name, [Vector(p) for p in pts], 0.0042, coll, m, resolution=20)
    objs = [t]
    if ends:
        for i, (a, b) in enumerate(((pts[0], pts[1]), (pts[-1], pts[-2]))):
            a, b = Vector(a), Vector(b)
            d = (a - b).normalized()
            fer = xs.cyl(f"{name}_End{i}", 0.0055, 0.018, a - d * 0.004, coll, M["chrome"], bev=0.001)
            fer.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
            objs.append(fer)
    return objs


def charge_beads(name, curve_obj, coll, count, radius=0.0055, arrows_every=0, arrow_scale=1.0):
    """Teaching markers for current: sci-energy beads along a path; cones show conventional direction."""
    objs = []
    for i, (p, tan) in enumerate(xs.points_along(curve_obj, count, 0.3)):
        if arrows_every and i % arrows_every == 0:
            a = xs.cyl(f"{name}_Arrow{i}", radius * 1.6 * arrow_scale, radius * 3.2 * arrow_scale, p, coll,
                       M["energy"], r2=0.0, bev=0)
            a.rotation_euler = tan.to_track_quat("Z", "Y").to_euler()
        else:
            a = xs.sphere(f"{name}_Bead{i}", radius, p, coll, M["energy"], sub=0, seg=16)
        a.visible_shadow = False
        objs.append(a)
    return objs


def crocodile_clip(name, loc, coll, rot_z=0.0, colour="red"):
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.03)
    for side in (-1, 1):
        jaw = xs.box(f"{name}_Jaw{side}", (0.045, 0.012, 0.004), (0.0, 0, side * 0.004), coll, M["chrome"], bev=0.001)
        jaw.rotation_euler = (0, math.radians(side * 6), 0)
    xs.cyl(name + "_Boot", 0.008, 0.03, (-0.035, 0, 0), coll, M["rubber_red"] if colour == "red" else M["rubber_black"],
           rot=(0, 90, 0), r2=0.0055)
    adopt(g, built_since(before))
    return place(g, loc, rot_z)


def lab_bench(name, coll, length, depth=0.8, height=0.92):
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.2)
    xs.box(name + "_Top", (length, depth, 0.05), (0, 0, height - 0.025), coll, M["benchtop"], bev=0.012)
    xs.box(name + "_Cabinet", (length - 0.08, depth - 0.1, height - 0.15), (0, 0.03, (height - 0.15) / 2 + 0.1), coll,
           M["cabinet"], bev=0.01)
    xs.box(name + "_Kick", (length - 0.16, depth - 0.2, 0.1), (0, 0.06, 0.05), coll, M["rubber_grey"], bev=0.005)
    n = max(2, int(length / 0.6))
    w = (length - 0.08) / n
    for i in range(n):
        x = -length / 2 + 0.04 + w * (i + 0.5)
        xs.box(f"{name}_Door{i}", (w - 0.02, 0.02, height - 0.2), (x, -depth / 2 + 0.06, (height - 0.15) / 2 + 0.1),
               coll, M["cabinet"], bev=0.006)
        xs.box(f"{name}_Handle{i}", (0.14, 0.025, 0.02), (x, -depth / 2 + 0.04, height - 0.22), coll,
               M["chrome"], bev=0.006)
    adopt(g, built_since(before))
    return g


def pedestal(name, coll, loc, size=(0.5, 0.5, 0.9)):
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.2)
    xs.box(name + "_Body", size, (0, 0, size[2] / 2), coll, M["cabinet"], bev=0.03)
    xs.box(name + "_Top", (size[0] + 0.04, size[1] + 0.04, 0.04), (0, 0, size[2] + 0.02), coll, M["benchtop"], bev=0.01)
    adopt(g, built_since(before))
    return place(g, loc)


def board(name, coll, size, loc):
    """Wooden circuit base board with a purple painted rim."""
    return [xs.box(name, size, loc, coll, M["benchtop"], bev=0.006)]


# --------------------------------------------------------------------------- room
C_LIB = xs.collection("LIB_Sources")


def build_room():
    W, D, H = 12.0, 9.0, 3.4
    c = C_ENV
    xs.box("Floor", (W, D, 0.1), (0, 0, -0.05), c, M["floor"], bev=0)
    xs.box("Ceiling", (W, D, 0.1), (0, 0, H + 0.05), c, M["ceiling"], bev=0)
    xs.box("Wall_Back", (W, 0.2, H), (0, D / 2 + 0.1, H / 2), c, M["wall"], bev=0)
    xs.box("Wall_Right", (0.2, D, H), (W / 2 + 0.1, 0, H / 2), c, M["wall"], bev=0)
    xs.box("Wall_Front_L", (W / 2 + 2.4, 0.2, H), ((-W / 2 + 2.4) / 2, -D / 2 - 0.1, H / 2), c, M["wall"], bev=0)
    xs.box("Wall_Front_R", (W / 2 - 3.4, 0.2, H), ((3.4 + W / 2) / 2, -D / 2 - 0.1, H / 2), c, M["wall"], bev=0)
    xs.box("Wall_Front_Top", (1.0, 0.2, H - 2.2), (2.9, -D / 2 - 0.1, 2.2 + (H - 2.2) / 2), c, M["wall"], bev=0)
    xL = -W / 2 - 0.1
    xs.box("Wall_Left_Low", (0.2, D, 0.95), (xL, 0, 0.475), c, M["wall"], bev=0)
    xs.box("Wall_Left_High", (0.2, D, H - 2.75), (xL, 0, 2.75 + (H - 2.75) / 2), c, M["wall"], bev=0)
    for i, (a, b) in enumerate([(-4.5, -3.5), (-1.7, -0.9), (0.9, 1.7), (3.5, 4.5)]):
        xs.box(f"Wall_Left_Pier{i}", (0.2, b - a, 1.8), (xL, (a + b) / 2, 1.85), c, M["wall"], bev=0)
    for i, yc in enumerate((-2.6, 0.0, 2.6)):
        for j, (dy, dz, sy, sz) in enumerate([(0, -0.9, 1.84, 0.07), (0, 0.9, 1.84, 0.07), (-0.9, 0, 0.07, 1.84),
                                              (0.9, 0, 0.07, 1.84), (0, 0, 0.05, 1.8), (0, 0.25, 1.8, 0.05)]):
            xs.box(f"Window{i}_Frame{j}", (0.09, sy, sz), (xL + 0.03, yc + dy, 1.85 + dz), c, M["white_plastic"],
                   bev=0.008)
        g = xs.box(f"Window{i}_Glass", (0.008, 1.8, 1.8), (xL + 0.02, yc, 1.85), c, M["window_glass"], bev=0)
        g.visible_shadow = False  # glass would otherwise block the sun in Cycles
        xs.box(f"Window{i}_Sill", (0.28, 2.0, 0.04), (xL + 0.2, yc, 0.95), c, M["white_plastic"], bev=0.008)
    xs.box("Skirt_Back", (W, 0.02, 0.1), (0, D / 2 - 0.01, 0.05), c, M["skirting"], bev=0)
    xs.box("Skirt_Right", (0.02, D, 0.1), (W / 2 - 0.01, 0, 0.05), c, M["skirting"], bev=0)
    # exit door on the front wall
    xs.box("ExitDoor", (0.96, 0.05, 2.16), (2.9, -D / 2 - 0.12, 1.08), c, M["purple_metal"], bev=0.006)
    for j, (dx, dz, sx, sz) in enumerate([(-0.52, 0, 0.08, 2.24), (0.52, 0, 0.08, 2.24), (0, 1.12, 1.12, 0.08)]):
        xs.box(f"ExitDoor_Frame{j}", (sx, 0.14, sz), (2.9 + dx, -D / 2 - 0.06, 1.1 + dz), c, M["white_plastic"],
               bev=0.008)
    xs.box("ExitDoor_PushBar", (0.7, 0.05, 0.05), (2.9, -D / 2 - 0.07, 1.0), c, M["chrome"], bev=0.01)
    # ceiling lights and an everyday ceiling fan
    lights = import_model("mounted_fluorescent_lights", c, "PH_CeilingLight_0")
    for o in list(lights.children):
        if o.type == "MESH" and "lights_a" not in o.name:
            bpy.data.objects.remove(o)
    place(lights, (-3.0, -1.5, H))
    for k, (x, y) in enumerate([(3.0, -1.5), (-3.0, 2.0), (3.0, 2.0)]):
        place(duplicate(lights, c, f"PH_CeilingLight_{k + 1}"), (x, y, H))
    fan = import_model("ceiling_fan", c, "PH_CeilingFan")
    resurface(fan, [("ceiling_fan", M["white_plastic"])])
    place(fan, (0.0, 0.3, H))


def display_board():
    """Back-wall board: the circuit as symbols (cell, lamp, loop). No words in the world."""
    c = C_ENV
    y = 4.5 - 0.03
    xs.box("Display_Frame", (2.9, 0.06, 1.4), (0, y, 1.95), c, M["purple_metal"], bev=0.02)
    xs.box("Display_Board", (2.75, 0.03, 1.26), (0, y - 0.03, 1.95), c, M["night_board"], bev=0.006)
    yf = y - 0.05
    loop = [(-0.75, 1.55), (0.75, 1.55), (0.75, 2.35), (-0.75, 2.35)]
    for i in range(4):
        a, b = loop[i], loop[(i + 1) % 4]
        cx, cz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        sx, sz = abs(a[0] - b[0]) + 0.03, abs(a[1] - b[1]) + 0.03
        if i == 3:  # left side: leave a gap for the cell symbol
            for zz, hh in ((1.71, 0.33), (2.2, 0.33)):
                xs.box(f"Display_Loop{i}_{zz}", (0.03, 0.01, hh), (-0.75, yf, zz), c, M["energy_soft"], bev=0)
            continue
        if i == 1:  # right side: gap for the lamp symbol
            for zz, hh in ((1.66, 0.25), (2.24, 0.25)):
                xs.box(f"Display_Loop{i}_{zz}", (0.03, 0.01, hh), (0.75, yf, zz), c, M["energy_soft"], bev=0)
            continue
        xs.box(f"Display_Loop{i}", (sx, 0.01, sz), (cx, yf, cz), c, M["energy_soft"], bev=0)
    # cell symbol: long thin plate (+) over short thick plate (-)
    xs.box("Display_CellLong", (0.32, 0.012, 0.03), (-0.75, yf, 1.98), c, M["sign_white"], bev=0)
    xs.box("Display_CellShort", (0.16, 0.012, 0.06), (-0.75, yf, 1.9), c, M["sign_white"], bev=0)
    # lamp symbol: ring with a cross
    xs.torus("Display_Lamp", 0.17, 0.016, (0.75, yf, 1.95), c, M["sign_white"], rot=(90, 0, 0), minor=8)
    for a in (45, -45):
        xs.box(f"Display_LampX{a}", (0.3, 0.012, 0.03), (0.75, yf, 1.95), c, M["sign_white"], rot=(0, a, 0), bev=0)
    # direction chevrons along the top (conventional current: + to - through the lamp)
    for i, x in enumerate((-0.35, 0.0, 0.35)):
        slab(f"Display_Arrow{i}", [(-0.05, -0.06), (0.06, 0.0), (-0.05, 0.06)], 0.01, c, M["energy"],
             loc=(x, yf - 0.006, 2.35), bev=0)
    # side panels: a green "closed" tick and a red "open" cross (icons, paired with captions in the HUD)
    for side, icon in ((-1, "tick"), (1, "cross")):
        x = side * 1.12
        xs.cyl(f"Display_{icon}_Disc", 0.13, 0.012, (x, yf, 1.95), c,
               M["sign_green"] if icon == "tick" else M["red_plastic"], rot=(90, 0, 0))
        if icon == "tick":
            slab("Display_Tick", [(-0.07, 0.0), (-0.04, 0.03), (-0.01, -0.0), (0.07, 0.08), (0.1, 0.05), (-0.01, -0.06)],
                 0.01, c, M["sign_white"], loc=(x - 0.015, yf - 0.012, 1.95), bev=0)
        else:
            for a in (45, -45):
                xs.box(f"Display_Cross{a}", (0.16, 0.01, 0.035), (x, yf - 0.012, 1.95), c, M["sign_white"],
                       rot=(0, a, 0), bev=0)


def wall_shelves(name, x0, x1, levels, c):
    y = 4.5 - 0.16
    for k, z in enumerate(levels):
        xs.box(f"{name}_Board{k}", (x1 - x0, 0.3, 0.035), ((x0 + x1) / 2, y, z), c, M["benchtop"], bev=0.008)
        for xb in (x0 + 0.12, x1 - 0.12):
            xs.box(f"{name}_Bracket{k}_{xb:.2f}", (0.03, 0.22, 0.1), (xb, y + 0.03, z - 0.06), c, M["purple_metal"],
                   bev=0.008)


def set_dressing():
    c = C_ENV
    wall_shelves("WallShelf_L", -3.7, -1.9, (1.35, 1.85), c)
    wall_shelves("WallShelf_R", 1.9, 3.7, (1.35, 1.85), c)
    shelves = import_model("painted_wooden_shelves", c, "PH_Shelves_L")
    place(shelves, (-4.9, 4.31, 0.0), 0)
    shelves2 = import_model("wooden_display_shelves_01", c, "PH_Shelves_R")
    place(shelves2, (4.6, 4.33, 0.0), 90)
    books = import_model("book_encyclopedia_set_01", c, "PH_Books")
    place(books, (-3.3, 4.36, 1.37), 180)
    place(duplicate(books, c, "PH_Books_2"), (2.35, 4.36, 1.87), 180)
    place(duplicate(books, c, "PH_Books_3"), (3.25, 4.36, 1.37), 180)
    micro = import_model("vintage_microscope", c, "PH_Microscope")
    place(micro, (-2.3, 4.3, 1.37), 200)
    board_ = import_model("circuit_board", c, "PH_CircuitBoard_Shelf")
    place(board_, (-2.6, 4.42, 1.87), 0, 0.9)
    board_.rotation_euler = (math.radians(75), 0, 0)
    for i, (slug, loc, rz, sc) in enumerate([("potted_plant_01", (-5.4, 3.9, 0.0), 0.6, 1.0),
                                             ("potted_plant_02", (5.4, 3.9, 0.0), 2.0, 1.0),
                                             ("potted_plant_02", (-5.75, 1.0, 0.97), 1.2, 0.45),
                                             ("potted_plant_02", (2.9, 4.33, 1.87), 0.4, 0.4)]):
        p = import_model(slug, c, f"PH_Plant_{i}")
        place(p, loc, math.degrees(rz), sc)
    clock = import_model("wall_clock", c, "PH_WallClock")
    place(clock, (5.98, 0.9, 2.6), -90)
    for i, (x, y) in enumerate(((-3.8, -0.9), (3.9, 0.9))):
        st = import_model("metal_stool_02", c, f"PH_Stool_{i}")
        place(st, (x, y, 0.0), random.uniform(0, 180))
    # pin board with paper notes on the right wall
    xs.box("PinBoard", (0.03, 1.4, 0.9), (5.98, -0.6, 1.65), c, M["pinboard"], bev=0.01)
    for i in range(6):
        xs.box(f"PinBoard_Note{i}", (0.005, random.uniform(0.18, 0.28), random.uniform(0.2, 0.3)),
               (5.96, -1.1 + (i % 3) * 0.48, 1.85 - (i // 3) * 0.4), c, M["paper"],
               rot=(random.uniform(-6, 6), 0, 0), bev=0)


# --------------------------------------------------------------------------- station 1: what is current?
def station1():
    n, c = 1, C_S[1]
    before = set(bpy.data.objects)
    lab_bench("S1_Bench", c, 2.4)
    top = 0.92
    # giant cell on the left, axis along Y, + toward the back; the lamp on the right; two glass tubes join them
    cx, zc = -0.86, top + 0.105
    xs.box("S1_BigCell_Cradle", (0.2, 0.3, 0.04), (cx, 0.0, top + 0.02), c, M["purple_metal"])
    cell("S1_BigCell", (cx, 0.0, zc), c, length=0.34, r=0.075, axis="Y", positive_dir=1)
    plus_sign("S1_BigCell_Plus", (cx + 0.12, 0.13, top + 0.041), c, size=0.05)
    plus_sign("S1_BigCell_Minus", (cx + 0.12, -0.13, top + 0.041), c, size=0.05, minus=True)
    k = 3.0
    lx = 0.84
    bulb_holder("S1_Lamp", (lx, 0.0, top), c, state="on", scale=0.55, k=k, rot_z=90)
    tz = top + 0.042 * k
    tx = lx + 0.022 * k
    paths = {
        "Back": [(cx, 0.19, zc), (cx, 0.3, zc), (-0.55, 0.37, zc), (0.45, 0.37, zc), (tx - 0.05, 0.3, zc),
                 (tx, 0.033 * k, tz)],
        "Front": [(tx, -0.033 * k, tz), (tx - 0.05, -0.3, zc), (0.45, -0.37, zc), (-0.55, -0.37, zc), (cx, -0.3, zc),
                  (cx, -0.19, zc)],
    }
    for side, pts in paths.items():
        v = [Vector(p) for p in pts]
        core = xs.tube(f"S1_{side}_Core", v, 0.0035, c, M["copper"])
        xs.tube(f"S1_{side}_Glass", v, 0.03, c, M["glass"])
        charge_beads(f"S1_{side}_Charge", core, c, 18, radius=0.015, arrows_every=4)
        for p in pts[2:4]:
            xs.cyl(f"S1_{side}_Stand", 0.008, zc - top, (p[0], p[1], top + (zc - top) / 2), c, M["chrome"], bev=0)
    # familiar torch nearby
    torch = import_model("small_plastic_torch", c, "PH_Torch")
    place(torch, (0.25, -0.33, top + 0.028), 70)
    pts = built_since(before)
    g = station_frame(n, (0.0, 1.45, 0.0))
    adopt(g, pts)
    xs.marker_ring("S1_Marker", (0, 0, 0), 0.22, c).parent = g
    bpy.data.objects["S1_Marker"].location = (cx, 0.0, top + 0.042)
    return g


# --------------------------------------------------------------------------- station 2: build a circuit
def station2():
    n, c = 2, C_S[2]
    before = set(bpy.data.objects)
    lab_bench("S2_Bench", c, 1.6)
    top = 0.92
    board("S2_Board", c, (0.78, 0.46, 0.025), (0, 0.02, top + 0.0125))
    bt = top + 0.025
    battery_holder("Battery", (-0.24, 0.1, bt), c)
    toggle_switch("Switch", (0.0, -0.12, bt), C_S2_CLOSED, closed=True)
    bulb_holder("Bulb", (0.25, 0.1, bt), C_S2_CLOSED, state="on")
    # closed state: three leads, current markers on them
    w1 = wire("Wire_A", [(-0.17, 0.06, bt + 0.026), (-0.16, -0.05, bt + 0.03), (-0.045, -0.142, bt + 0.042)],
              C_S2_CLOSED, "red")
    w2 = wire("Wire_B", [(0.045, -0.142, bt + 0.042), (0.17, -0.06, bt + 0.05), (0.217, 0.078, bt + 0.042)],
              C_S2_CLOSED, "red")
    w3 = wire("Wire_C", [(0.283, 0.078, bt + 0.042), (0.3, 0.24, bt + 0.04), (-0.1, 0.25, bt + 0.03),
                         (-0.31, 0.06, bt + 0.026)], C_S2_CLOSED, "black")
    for i, w in enumerate((w1[0], w2[0], w3[0])):
        charge_beads(f"S2_Charge{i}", w, C_S2_CLOSED, 7, radius=0.0075, arrows_every=3)
    # open state: switch open, bulb off, the black lead lies loose; a ghost path shows where it goes
    toggle_switch("Switch_Open", (0.0, -0.12, bt), C_S2_OPEN, closed=False)
    bulb_holder("Bulb_Off", (0.25, 0.1, bt), C_S2_OPEN, state="off")
    wire("Wire_A_Open", [(-0.17, 0.06, bt + 0.026), (-0.16, -0.05, bt + 0.03), (-0.045, -0.142, bt + 0.042)],
         C_S2_OPEN, "red")
    wire("Wire_B_Open", [(0.045, -0.142, bt + 0.042), (0.17, -0.06, bt + 0.05), (0.217, 0.078, bt + 0.042)],
         C_S2_OPEN, "red")
    wire("Wire_C_Loose", [(0.283, 0.078, bt + 0.042), (0.33, 0.2, bt + 0.01), (0.2, 0.3, bt + 0.006),
                          (0.04, 0.3, bt + 0.006)], C_S2_OPEN, "black")
    ghost = xs.tube("Wire_C_GhostPath", [Vector((0.02, 0.3, bt + 0.008)), Vector((-0.2, 0.27, bt + 0.02)),
                                         Vector((-0.31, 0.06, bt + 0.03))], 0.001, C_S2_OPEN, M["ghost"])
    for i, (pt, _t) in enumerate(xs.points_along(ghost, 12, 0.5)):
        xs.sphere(f"Wire_C_GhostDot{i}", 0.0042, pt, C_S2_OPEN, M["ghost"], sub=0, seg=12)
    bpy.data.objects.remove(ghost)
    xs.marker_ring("S2_Marker_Open", (-0.31, 0.06, bt + 0.006), 0.04, C_S2_OPEN)
    # spare leads and a hint card holder on the bench
    wire("S2_SpareLead", [(0.55, -0.18, top + 0.006), (0.62, -0.05, top + 0.006), (0.52, 0.08, top + 0.006),
                          (0.64, 0.2, top + 0.006)], c, "red")
    g = station_frame(n, (-2.7, -0.35, 0.0))
    adopt(g, built_since(before))
    return g


# --------------------------------------------------------------------------- station 3: conductors and insulators
def station3():
    n, c = 3, C_S[3]
    before = set(bpy.data.objects)
    lab_bench("S3_Bench", c, 1.8)
    top = 0.92
    board("S3_Board", c, (0.62, 0.3, 0.025), (-0.3, 0.1, top + 0.0125))
    bt = top + 0.025
    battery_holder("S3_Battery", (-0.48, 0.15, bt), c)
    bulb_holder("S3_Bulb", (-0.12, 0.15, bt), c, state="on")
    # sample gap: two crocodile clips gripping a copper strip
    xs.box("S3_SampleSlot", (0.2, 0.07, 0.012), (-0.3, -0.0, bt + 0.006), c, M["grey_plastic"])
    xs.box("S3_InTest_Copper", (0.16, 0.026, 0.004), (-0.3, -0.0, bt + 0.02), c, M["copper"], bev=0.001)
    crocodile_clip("S3_ClipLeft", (-0.405, -0.0, bt + 0.02), c, 0, "red")
    crocodile_clip("S3_ClipRight", (-0.195, -0.0, bt + 0.02), c, 180, "black")
    w1 = wire("S3_Lead1", [(-0.41, 0.11, bt + 0.026), (-0.47, 0.05, bt + 0.03), (-0.44, -0.0, bt + 0.02)], c, "red",
              ends=False)
    w2 = wire("S3_Lead2", [(-0.155, -0.0, bt + 0.02), (-0.1, 0.04, bt + 0.04), (-0.087, 0.128, bt + 0.042)], c,
              "black", ends=False)
    w3 = wire("S3_Lead3", [(-0.153, 0.128, bt + 0.042), (-0.2, 0.27, bt + 0.05), (-0.48, 0.28, bt + 0.04),
                           (-0.55, 0.11, bt + 0.026)], c, "black")
    for i, w in enumerate((w1[0], w2[0], w3[0])):
        charge_beads(f"S3_Charge{i}", w, c, 5, radius=0.0068, arrows_every=0)
    # sample rack: copper, aluminium, steel nail, plastic ruler, rubber block, dry wood, glass rod
    xs.box("S3_SampleRack", (0.62, 0.16, 0.03), (0.33, 0.12, top + 0.015), c, M["white_plastic"])
    rz = top + 0.03
    xs.box("S3_Sample_Aluminium", (0.035, 0.12, 0.004), (0.08, 0.12, rz + 0.002), c, M["aluminium"], bev=0.001)
    nail = xs.cyl("S3_Sample_SteelNail", 0.004, 0.11, (0.16, 0.12, rz + 0.005), c, M["steel"], rot=(90, 0, 0), bev=0)
    xs.cyl("S3_Sample_SteelNail_Head", 0.009, 0.003, (0.16, 0.177, rz + 0.005), c, M["steel"], rot=(90, 0, 0), bev=0)
    xs.cyl("S3_Sample_SteelNail_Tip", 0.004, 0.012, (0.16, 0.059, rz + 0.005), c, M["steel"], rot=(-90, 0, 0), r2=0.0,
           bev=0)
    xs.box("S3_Sample_PlasticRuler", (0.04, 0.13, 0.004), (0.24, 0.12, rz + 0.002), c, M["blue_plastic"], bev=0.001)
    for k in range(8):
        xs.box(f"S3_Ruler_Tick{k}", (0.012 if k % 2 else 0.02, 0.0016, 0.001), (0.232 + (0.004 if k % 2 else 0), 0.065 + k * 0.015,
               rz + 0.0045), c, M["sign_white"], bev=0)
    xs.box("S3_Sample_RubberBlock", (0.05, 0.07, 0.03), (0.33, 0.12, rz + 0.015), c, M["rubber_grey"])
    xs.box("S3_Sample_DryWood", (0.035, 0.12, 0.02), (0.41, 0.12, rz + 0.01), c, M["wood"])
    xs.cyl("S3_Sample_GlassRod", 0.008, 0.12, (0.49, 0.12, rz + 0.008), c, M["glass"], rot=(90, 0, 0), bev=0.002)
    xs.marker_ring("S3_Marker", (0.08, 0.12, rz + 0.006), 0.05, c)
    # two sorting trays with printed icons: lit bulb (conductor) and crossed bolt (insulator)
    for side, (icon, colour) in ((-1, ("conductor", M["sign_yellow"])), (1, ("insulator", M["grey_plastic"]))):
        x = 0.33 + side * 0.17
        tx = f"S3_Tray_{icon.capitalize()}"
        xs.box(tx + "_Base", (0.3, 0.2, 0.012), (x, -0.17, top + 0.006), c, colour)
        for dy, sx, sy in ((-0.095, 0.3, 0.012), (0.095, 0.3, 0.012)):
            xs.box(tx + f"_Wall{dy}", (sx, sy, 0.035), (x, -0.17 + dy, top + 0.0175), c, colour)
        for dx in (-0.145, 0.145):
            xs.box(tx + f"_Side{dx}", (0.012, 0.2, 0.035), (x + dx, -0.17, top + 0.0175), c, colour)
        plate = (x, -0.274, top + 0.04)
        xs.cyl(tx + "_IconDisc", 0.03, 0.006, plate, c, M["sign_night"], rot=(90, 0, 0))
        slab(tx + "_IconBolt", scaled(BOLT, 0.042), 0.004, c, M["sign_yellow"] if icon == "conductor" else M["sign_white"],
             loc=(plate[0], plate[1] - 0.006, plate[2]), bev=0)
        if icon == "insulator":
            xs.box(tx + "_IconBar", (0.05, 0.004, 0.007), (plate[0], plate[1] - 0.01, plate[2]), c, M["red_plastic"],
                   rot=(0, 45, 0), bev=0)
    # already sorted: copper strip in the conductor tray, a plastic spoon handle in the insulator tray
    xs.box("S3_Sorted_CopperStrip", (0.12, 0.026, 0.004), (0.16, -0.17, top + 0.014), c, M["copper"], bev=0.001,
           rot=(0, 0, 15))
    xs.box("S3_Sorted_Eraser", (0.05, 0.03, 0.015), (0.5, -0.16, top + 0.019), c, M["rubber_grey"], rot=(0, 0, -20))
    g = station_frame(n, (2.7, -0.35, 0.0))
    adopt(g, built_since(before))
    return g


# --------------------------------------------------------------------------- station 4: fix the torch
# A big see-through torch lying on a cradle, its long axis across the learner's view, head to the right.
# Real torch wiring, conventional direction: cell + -> bulb tip -> filament -> bulb collar -> reflector -> switch
# -> side strip -> tail plate -> spring -> back cell - -> through both cells -> front cell +.
# Each part that can be faulty has an intact and a faulty variant; the runtime swaps them (see the export NAMED map).
TORCH_X0 = -0.02         # torch centred on the bench; the spares tray sits in front of its head
TORCH_Y, TORCH_Z = 0.05, 0.92 + 0.085
CELL_R, CELL_L = 0.03, 0.12
STRIP_D = Vector((0, 0.0, 0.038))      # radial offset of the strip: along the top, so its bent tab shows in silhouette
GAUGE_D = Vector((0, -1.0, 0.0))       # cell gauges face the learner


def tx(x):
    return x + TORCH_X0


def on_axis(x, off=Vector((0, 0, 0))):
    return Vector((tx(x), TORCH_Y, TORCH_Z)) + off


def torch_gauge(name, x, coll, full):
    """Charge gauge printed on a cell's label: white frame, green full bar or a red empty sliver."""
    rot = (90, 0, 0)
    c = on_axis(x, GAUGE_D * (CELL_R + 0.0012))
    objs = [xs.box(name + "_GaugeFrame", (0.08, 0.026, 0.0016), c, coll, M["sign_white"], rot=rot, bev=0)]
    fill = 0.07 if full else 0.01
    d = GAUGE_D * 0.0012
    objs.append(xs.box(name + "_GaugeFill", (fill, 0.017, 0.0016), c + d + Vector((-0.035 + fill / 2, 0, 0)), coll,
                       M["sign_green"] if full else M["red_plastic"], rot=rot, bev=0))
    return objs


def torch_cell(name, x, coll, full=True):
    objs = cell(name, on_axis(x), coll, length=CELL_L, r=CELL_R)
    return objs + torch_gauge(name, x, coll, full)


def torch_bulb(name, coll, x_tip, broken=False):
    """Bulb lying along X: metal base with a centre tip, glass envelope, two supports and a coiled filament."""
    objs = [xs.cyl(name + "_Tip", 0.006, 0.004, on_axis(x_tip + 0.002), coll, M["aluminium"], rot=(0, 90, 0)),
            xs.cyl(name + "_Base", 0.017, 0.036, on_axis(x_tip + 0.022), coll, M["aluminium"], rot=(0, 90, 0))]
    gc = on_axis(x_tip + 0.07)
    objs.append(xs.sphere(name + "_Glass", 0.034, gc, coll, M["glass"], scale=(1.15, 1, 1)))
    for side in (-1, 1):
        objs.append(xs.tube(name + f"_Support{side}", [on_axis(x_tip + 0.04, Vector((0, side * 0.006, 0))),
                                                       on_axis(x_tip + 0.07, Vector((0, side * 0.012, 0.006)))],
                            0.0011, coll, M["steel"], resolution=2))
    # the coil between the supports; broken: two halves with a clear gap, the right half drooping
    pts = []
    for i in range(41):
        t = i / 40
        a = t * 8 * math.tau
        pts.append(on_axis(x_tip + 0.07, Vector((0, -0.012 + 0.024 * t, 0.006 + 0.0035 * math.sin(a)))
                           + Vector((0.0035 * math.cos(a), 0, 0))))
    if broken:
        objs.append(xs.tube(name + "_FilamentA", pts[:14], 0.0011, coll, M["steel"], resolution=2))
        droop = [p + Vector((0, 0, -0.016 * (1 - k / 13) ** 2)) for k, p in enumerate(pts[28:])]
        objs.append(xs.tube(name + "_FilamentB", droop, 0.0011, coll, M["steel"], resolution=2))
    else:
        objs.append(xs.tube(name + "_Filament", pts, 0.0011, coll, M["steel"], resolution=2))
    return objs


def torch_strip(name, coll, x_tail, x_front, bent):
    """Copper strip along the body; its tail tab touches the tail plate, or is bent away leaving a gap."""
    rot = (0, 0, 0)
    tab_len = 0.03
    main_from = x_tail + tab_len
    c = on_axis((main_from + x_front) / 2, STRIP_D)
    objs = [xs.box(name + "_Main", (x_front - main_from, 0.012, 0.0025), c, coll, M["copper"], rot=rot, bev=0)]
    if bent:
        # the tail tab is lifted 35 degrees away from the body: its end stops ~25 mm short of the tail plate
        tab = xs.box(name + "_Tab", (tab_len, 0.012, 0.0025), on_axis(main_from, STRIP_D), coll, M["copper"], bev=0)
        tab.rotation_mode = "XYZ"
        out = STRIP_D.normalized()
        tab.location = on_axis(main_from, STRIP_D) + Vector((-tab_len / 2 * math.cos(math.radians(35)), 0, 0)) \
            + out * (tab_len / 2 * math.sin(math.radians(35)))
        tab.rotation_euler = (0, math.radians(35), 0)
        objs.append(tab)
    else:
        objs.append(xs.box(name + "_Tab", (tab_len, 0.012, 0.0025), on_axis(x_tail + tab_len / 2, STRIP_D), coll,
                           M["copper"], rot=rot, bev=0))
        objs.append(xs.box(name + "_Foot", (0.004, 0.012, 0.03), on_axis(x_tail + 0.002, STRIP_D * 0.5), coll,
                           M["copper"], rot=rot, bev=0))
    return objs


def bead_path(name, pts, coll):
    """A runtime bead path (exported as <name>_Path); not rendered."""
    t = xs.tube(name, pts, 0.002, coll, M["energy"], resolution=8)
    t.hide_render = True
    return t


def station4():
    n, c = 4, C_S[4]
    before = set(bpy.data.objects)
    lab_bench("S4_Bench", c, 1.8)
    top = 0.92
    # positions along the torch (local x before TORCH_X0)
    x_tail, x_plate = -0.43, -0.405
    x_spring0, x_spring1 = -0.403, -0.372
    back_c, front_c = -0.31, -0.185
    x_plus = front_c + CELL_L / 2 + 0.006           # front cell's + nub tip
    x_tip = x_plus + 0.003                           # bulb tip touches it
    x_fil = x_tip + 0.07
    x_ref0, x_ref1 = x_tip + 0.1, x_tip + 0.19
    x_switch = -0.235                                # slide switch over the front cell
    # cradle
    for k, x in enumerate((-0.32, -0.02)):
        xs.box(f"S4_Cradle{k}", (0.045, 0.12, 0.05), (tx(x), TORCH_Y, top + 0.025), c, M["purple_metal"], bev=0.006)
    # see-through body: tube, flared head, opaque tail cap and head ring
    body = [(0.0, x_tail), (0.046, x_tail), (0.046, x_tip + 0.02), (0.09, x_ref1), (0.09, x_ref1 + 0.02)]
    xs.lathe("S4_Torch_Body", [(r, z) for r, z in body], c, M["clear_plastic"], loc=(TORCH_X0, TORCH_Y, TORCH_Z), rot=(0, 90, 0))
    xs.cyl("S4_TailCap", 0.05, 0.022, on_axis(x_tail - 0.008), c, M["purple_metal"], rot=(0, 90, 0))
    xs.cyl("S4_HeadRing", 0.095, 0.022, on_axis(x_ref1 + 0.012), c, M["purple_metal"], rot=(0, 90, 0))
    xs.cyl("S4_Lens", 0.088, 0.004, on_axis(x_ref1 + 0.02), c, M["clear_plastic"], rot=(0, 90, 0))
    # tail plate and spring
    xs.cyl("S4_TailPlate", 0.034, 0.003, on_axis(x_plate), c, M["chrome"], rot=(0, 90, 0))
    spring = []
    for i in range(121):
        t = i / 120
        a = t * 5 * math.tau
        spring.append(on_axis(x_spring0 + (x_spring1 - x_spring0) * t,
                              Vector((0, 0.017 * math.cos(a), 0.017 * math.sin(a)))))
    xs.tube("S4_Spring", spring, 0.0018, c, M["chrome"], resolution=3)
    # cells: the back one is always good; the front one is flat in round 1; a fresh one waits in the spares tray
    torch_cell("S4_Cell_Back", back_c, c, full=True)
    torch_cell("S4_Cell_Flat", front_c, c, full=False)
    # bulb (broken in round 3) and reflector
    torch_bulb("S4_Bulb_Broken", c, x_tip, broken=True)
    xs.lathe("S4_Reflector", [(0.036, x_ref0), (0.05, (x_ref0 + x_ref1) / 2), (0.08, x_ref1)], c, M["aluminium"],
             loc=(TORCH_X0, TORCH_Y, TORCH_Z), rot=(0, 90, 0))
    # top strip: tail plate -> switch (bent in round 2), then a fixed piece from the switch down to the bulb collar
    torch_strip("S4_Strip_Bent", c, x_plate, x_switch - 0.02, bent=True)
    fixed = torch_strip("S4_Strip_Fixed", c, x_plate, x_switch - 0.02, bent=False)
    for o in fixed:
        o["xrs_keep"] = 1
        o.hide_render = True
    x_collar = x_tip + 0.03
    xs.box("S4_Strip_Front", (x_collar - (x_switch + 0.02), 0.012, 0.0025),
           on_axis((x_collar + x_switch + 0.02) / 2, STRIP_D), c, M["copper"], bev=0)
    xs.box("S4_Strip_FrontTab", (0.0025, 0.012, 0.038 - 0.017), on_axis(x_collar, Vector((0, 0, (0.038 + 0.017) / 2))),
           c, M["copper"], bev=0)
    # slide switch: housing on the body, a purple button that slides along the torch (+3 cm is on)
    xs.box("S4_SwitchHousing", (0.07, 0.024, 0.01), on_axis(x_switch, STRIP_D.normalized() * 0.05), c,
           M["grey_plastic"], bev=0.002)
    xs.box("S4_Button", (0.03, 0.02, 0.016), on_axis(x_switch - 0.015, STRIP_D.normalized() * 0.058), c,
           M["purple_metal"], bev=0.003)
    xs.box("S4_SwitchContact", (0.03, 0.01, 0.004), on_axis(x_switch, STRIP_D.normalized() * 0.041), c, M["chrome"],
           bev=0)
    # light: emitter inside the bulb, halo anchor and a beam cone in front of the lens (shown when lit)
    glow = xs.sphere("S4_Torch_Glow", 0.018, on_axis(x_fil), c, M["bulb_glow"], sub=0)
    halo = xs.sphere("S4_Torch_Halo", 0.07, on_axis(x_fil), c, M["bulb_halo"], sub=0)
    beam_mat = bpy.data.materials.get("XRS_TorchBeam") or xs.flat(S["energy"], "TorchBeamBase", 0.5).copy()
    beam_mat.name = "XRS_TorchBeam"
    p = next(nd for nd in beam_mat.node_tree.nodes if nd.type == "BSDF_PRINCIPLED")
    p.inputs["Alpha"].default_value = 0.16
    p.inputs["Emission Color"].default_value = xs.rgba(S["energy"])
    p.inputs["Emission Strength"].default_value = 1.2
    beam_mat.surface_render_method = "BLENDED"
    beam = xs.lathe("S4_Torch_Beam", [(0.08, 0.0), (0.17, 0.34)], c, beam_mat,
                    loc=tuple(on_axis(x_ref1 + 0.024)), rot=(0, 90, 0))
    for o in (glow, halo, beam):
        o["xrs_keep"] = 1
        o.hide_render = True
        o.visible_shadow = False
    # spares tray in front of the torch head: a fresh cell and a new bulb, lying the same way as in the torch
    tray = Vector((tx(0.14), TORCH_Y - 0.25, top))
    xs.box("S4_SpareTray", (0.3, 0.14, 0.018), tray + Vector((0, 0, 0.009)), c, M["grey_plastic"], bev=0.004)
    for o in torch_cell("S4_Cell_Fresh", front_c, c, full=True):
        o.location = o.location + Vector((tray.x - 0.06 - tx(front_c), tray.y - TORCH_Y, top + 0.018 + CELL_R - TORCH_Z))
    for o in torch_bulb("S4_Bulb_New", c, x_tip):
        o.location = o.location + Vector((tray.x + 0.07 - tx(x_tip + 0.05), tray.y - TORCH_Y,
                                          top + 0.018 + 0.036 - TORCH_Z))
    xs.marker_ring("S4_Marker", (tx(x_plate + 0.02), TORCH_Y - 0.06, top + 0.002), 0.05, c)
    # bead paths (conventional current), joined end to start
    strip_tail = on_axis(x_plate + 0.03, STRIP_D)
    p1 = [on_axis(x_plus), on_axis(x_tip + 0.03), on_axis(x_fil)]
    p2 = [on_axis(x_fil), on_axis(x_collar + 0.004, Vector((0, 0, 0.017))), on_axis(x_collar, STRIP_D),
          on_axis(x_switch, STRIP_D), on_axis((x_switch + x_plate) / 2, STRIP_D), strip_tail]
    p3 = [strip_tail, on_axis(x_plate + 0.004, STRIP_D * 0.5), on_axis(x_spring1 + 0.004),
          on_axis(back_c), on_axis(front_c), on_axis(x_plus)]
    bead_path("S4_Torch_Path1", p1, c)
    bead_path("S4_Torch_Path2", p2, c)
    bead_path("S4_Torch_Path3", p3, c)
    g = station_frame(n, (-4.6, -2.8, 0.0))
    adopt(g, built_since(before))
    return g


# --------------------------------------------------------------------------- station 5: everyday uses
def table_fan(name, coll, loc):
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.1)
    xs.cyl(name + "_Base", 0.11, 0.03, (0, 0, 0.015), coll, M["white_plastic"])
    xs.cyl(name + "_Stand", 0.015, 0.2, (0, 0, 0.13), coll, M["chrome"])
    xs.sphere(name + "_Motor", 0.055, (0, 0.04, 0.25), coll, M["white_plastic"], scale=(1, 1.3, 1))
    xs.cyl(name + "_Hub", 0.022, 0.03, (0, -0.03, 0.25), coll, M["purple_metal"], rot=(90, 0, 0))
    for k in range(4):
        blade = xs.sphere(f"{name}_Blade{k}", 0.065, (0, -0.035, 0.25), coll, M["blue_plastic"], scale=(0.42, 0.06, 1.0),
                          sub=1)
        a = k * math.pi / 2 + 0.3
        blade.location = (math.sin(a) * 0.07, -0.035, 0.25 + math.cos(a) * 0.07)
        blade.rotation_euler = (0, a, math.radians(18))
    for k, r in enumerate((0.135, 0.09, 0.045)):
        xs.torus(f"{name}_CageRing{k}", r, 0.0022, (0, -0.06, 0.25), coll, M["chrome"], rot=(90, 0, 0), minor=6)
    xs.torus(name + "_CageRim", 0.135, 0.0035, (0, -0.0, 0.25), coll, M["chrome"], rot=(90, 0, 0), minor=6)
    for k in range(12):
        a = k * math.tau / 12
        xs.tube(f"{name}_CageSpoke{k}", [Vector((0, -0.075, 0.25)), Vector((math.cos(a) * 0.1, -0.07, 0.25 + math.sin(a) * 0.1)),
                                         Vector((math.cos(a) * 0.135, 0.0, 0.25 + math.sin(a) * 0.135))], 0.0018,
                coll, M["chrome"], resolution=6)
    adopt(g, built_since(before))
    return place(g, loc)


def electromagnet(name, coll, loc):
    """Iron nail wrapped in copper wire, a cell, and paper clips held at the tip; a bell dome beside it."""
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=0.1)
    xs.box(name + "_Base", (0.36, 0.22, 0.025), (0, 0, 0.0125), coll, M["benchtop"])
    xs.box(name + "_NailStand", (0.03, 0.04, 0.06), (-0.11, 0.03, 0.055), coll, M["purple_metal"])
    xs.cyl(name + "_Nail", 0.0055, 0.2, (-0.01, 0.03, 0.085), coll, M["steel"], rot=(0, 90, 0), bev=0)
    xs.cyl(name + "_NailHead", 0.012, 0.004, (-0.11, 0.03, 0.085), coll, M["steel"], rot=(0, 90, 0), bev=0)
    pts = []
    turns = 16
    for i in range(turns * 10 + 1):
        t = i / (turns * 10)
        a = t * turns * math.tau
        pts.append(Vector((-0.08 + 0.13 * t, 0.03 + 0.0085 * math.sin(a), 0.085 + 0.0085 * math.cos(a))))
    xs.tube(name + "_Coil", pts, 0.0017, coll, M["copper"], resolution=3)
    for o in cell(name + "_Cell", (-0.02, -0.06, 0.042), coll, length=0.062, r=0.017):
        pass
    wire(name + "_LeadA", [(-0.08, 0.03, 0.095), (-0.1, -0.02, 0.07), (-0.055, -0.06, 0.045)], coll, "red", ends=False)
    wire(name + "_LeadB", [(0.05, 0.03, 0.095), (0.06, -0.02, 0.07), (0.015, -0.06, 0.045)], coll, "black", ends=False)
    # paper clips: two held at the tip, three still on the base
    def clip(nm, loc_, rot):
        cp = [Vector((0, 0, 0)), Vector((0.026, 0, 0)), Vector((0.03, 0, 0.004)), Vector((0.026, 0, 0.008)),
              Vector((0.004, 0, 0.008)), Vector((0.0, 0, 0.004)), Vector((0.004, 0, 0.0016)), Vector((0.022, 0, 0.0016))]
        t_ = xs.tube(nm, cp, 0.0009, coll, M["chrome"], resolution=6)
        t_.location = loc_
        t_.rotation_euler = tuple(math.radians(a) for a in rot)
        return t_
    clip(name + "_ClipHeld0", (0.092, 0.03, 0.08), (0, 70, 0))
    clip(name + "_ClipHeld1", (0.1, 0.032, 0.055), (10, 80, 20))
    for k in range(3):
        clip(name + f"_ClipLoose{k}", (0.07 + k * 0.03, -0.06 + k * 0.012, 0.0265), (90, 0, k * 40))
    # electric bell dome and striker
    xs.cyl(name + "_BellPost", 0.006, 0.07, (0.13, 0.06, 0.06), coll, M["chrome"], bev=0)
    xs.lathe(name + "_BellDome", [(0.0, 0.0), (0.04, 0.0), (0.04, 0.01), (0.034, 0.03), (0.02, 0.04), (0.0, 0.042)],
             coll, M["chrome"], loc=(0.13, 0.06, 0.095))
    adopt(g, built_since(before))
    return place(g, loc)


def station5():
    n, c = 5, C_S[5]
    before = set(bpy.data.objects)
    xs.box("S5_Plinth_Backdrop", (2.2, 0.06, 1.0), (0, 0.55, 1.4), c, M["backdrop"], bev=0.02)
    xs.box("S5_Floor_Mat", (2.3, 1.1, 0.01), (0, 0.05, 0.005), c, M["fabric"], bev=0.004)
    xs_ = (-0.81, -0.27, 0.27, 0.81)
    for i, x in enumerate(xs_):
        pedestal(f"S5_Pedestal{i}", c, (x, 0.05, 0.0), size=(0.42, 0.42, 0.86))
    tops = 0.9
    # 1 light: desk lamp, lit
    lamp = import_model("desk_lamp_arm_01", c, "PH_DeskLamp")
    place(lamp, (xs_[0] + 0.02, 0.1, tops), 200, 0.62)
    resurface(lamp, [("desk_lamp_arm_01_light", M["bulb_glow"]), ("desk_lamp_arm_01", M["purple_metal"])])
    # 2 movement: table fan
    table_fan("S5_Fan", c, (xs_[1], 0.05, tops))
    # 3 heat: kettle with a heat glow under it (enclosed element)
    kettle = import_model("vintage_electric_kettle", c, "PH_Kettle")
    place(kettle, (xs_[2], 0.05, tops + 0.024), 160, 0.9)
    resurface(kettle, [("glass", M["glass"]), ("vintage_electric_kettle", M["chrome"])])
    xs.cyl("S5_Kettle_HeatPlate", 0.17, 0.024, (xs_[2], 0.05, tops + 0.012), c, M["night_metal"])
    xs.torus("S5_Kettle_HeatRing", 0.15, 0.007, (xs_[2], 0.05, tops + 0.025), c, M["heat"], minor=8)
    for k_ in range(3):
        a_ = math.radians(60 + k_ * 30)
        pts_ = [Vector((xs_[2] + 0.05 * (k_ - 1), 0.05, tops + 0.36 + j * 0.035)) +
                Vector((0.012 * math.sin(j * 1.7 + k_), 0, 0)) for j in range(5)]
        xs.tube(f"S5_Kettle_HeatWave{k_}", pts_, 0.0035, c, M["heat"], resolution=8)
    # 4 magnetic effect: electromagnet with clips + bell
    em = electromagnet("S5_Electromagnet", c, (xs_[3], 0.05, tops))
    em.scale = (1.25, 1.25, 1.25)
    pts = built_since(before)
    g = station_frame(n, (4.5, -2.6, 0.0))
    adopt(g, pts)
    # lights and glows placed after the group moves
    g.matrix_world  # noqa: B018
    bpy.context.view_layer.update()
    lamp_head = g.matrix_world @ Vector((xs_[0] - 0.08, 0.02, tops + 0.36))
    point_light("S5_DeskLamp_Light", lamp_head, (1.0, 0.85, 0.55), 25.0, 0.03, c)
    pool = xs.sphere("S5_DeskLamp_LightPool", 0.13, g.matrix_world @ Vector((xs_[0] - 0.02, 0.05, tops + 0.004)), c,
                     M["bulb_halo"], scale=(1, 1, 0.05), sub=0)
    pool.visible_shadow = False
    heat = g.matrix_world @ Vector((xs_[2], 0.05, tops + 0.02))
    card = xs.sphere("S5_Kettle_HeatHalo", 0.16, heat, c, M["heat_halo"], scale=(1, 1, 0.25), sub=0)
    card.visible_shadow = False
    point_light("S5_Kettle_HeatLight", heat + Vector((0, 0, 0.03)), (1.0, 0.45, 0.1), 3.0, 0.05, c)
    return g


# --------------------------------------------------------------------------- station 6: safety
def hand_pts(s=1.0):
    pts = [(-0.2, -0.5), (0.2, -0.5), (0.24, 0.05), (0.42, 0.2), (0.36, 0.28), (0.2, 0.16), (0.2, 0.5), (0.12, 0.5),
           (0.1, 0.18), (0.06, 0.55), (-0.02, 0.55), (-0.04, 0.18), (-0.08, 0.5), (-0.16, 0.5), (-0.18, 0.15),
           (-0.22, 0.4), (-0.3, 0.38), (-0.26, -0.1)]
    return scaled(pts, s)


def icon(kind, coll, loc, rot=(0, 0, 0), r=0.13, name=None):
    """Round printed pictogram facing -Y: dry hands, water, adult help, frayed cable, socket."""
    name = name or f"Icon_{kind}"
    disc_m = {"dry": M["sign_green"], "adult": M["sign_green"], "water": M["sign_blue"],
              "wet_hands": M["sign_blue"], "frayed": M["red_plastic"], "socket": M["red_plastic"]}[kind]
    root = xs.empty(name, (0, 0, 0), coll, size=r)
    parts = [xs.cyl(name + "_Disc", r, 0.012, (0, 0.006, 0), coll, disc_m, rot=(90, 0, 0))]
    f = r / 0.13
    if kind in ("dry", "wet_hands"):
        parts.append(slab(name + "_Hand", hand_pts(0.17 * f), 0.006, coll, M["sign_white"], loc=(-0.01 * f, -0.006, 0), bev=0))
        if kind == "wet_hands":
            drop = circle_pts(0.022 * f, 20, 0, -0.01 * f, math.radians(-20), math.radians(200)) + [(0.0, 0.035 * f)]
            parts.append(slab(name + "_Drop", drop, 0.006, coll, M["sign_blue"], loc=(0.06 * f, -0.011, -0.05 * f), bev=0))
    elif kind == "water":
        drop = circle_pts(0.05 * f, 30, 0, -0.02 * f, math.radians(-20), math.radians(200)) + [(0.0, 0.08 * f)]
        parts.append(slab(name + "_Drop", drop, 0.006, coll, M["sign_white"], loc=(0, -0.006, 0), bev=0))
    elif kind == "adult":
        for k_, (dx, sc) in enumerate(((-0.035, 1.0), (0.05, 0.7))):
            parts.append(xs.cyl(f"{name}_Head{k_}", 0.02 * sc * f, 0.006, ((dx * f), -0.003, 0.045 * sc * f), coll,
                                M["sign_white"], rot=(90, 0, 0), bev=0))
            body = [(-0.028, -0.07), (0.028, -0.07), (0.028, 0.0), (0.016, 0.018), (-0.016, 0.018), (-0.028, 0.0)]
            parts.append(slab(f"{name}_Body{k_}", scaled(body, sc * f), 0.006, coll, M["sign_white"],
                              loc=(dx * f, -0.006, -0.01 * f - (1 - sc) * 0.03 * f), bev=0))
    elif kind == "frayed":
        parts.append(xs.box(name + "_CableL", (0.08 * f, 0.006, 0.026 * f), (-0.05 * f, -0.005, 0), coll,
                            M["sign_white"], bev=0))
        parts.append(xs.box(name + "_CableR", (0.05 * f, 0.006, 0.026 * f), (0.07 * f, -0.005, 0), coll,
                            M["sign_white"], bev=0))
        parts.append(slab(name + "_Spark", scaled(BOLT, 0.09 * f, dx=0.012 * f), 0.006, coll, M["sign_yellow"],
                          loc=(0, -0.01, 0), bev=0))
    elif kind == "socket":
        parts.append(xs.box(name + "_Plate", (0.11 * f, 0.006, 0.11 * f), (0, -0.005, 0), coll, M["sign_white"],
                            bev=0.01 * f))
        for k_, (dx, dz, rr) in enumerate(((0, 0.022, 0.012), (-0.022, -0.016, 0.009), (0.022, -0.016, 0.009))):
            parts.append(xs.cyl(f"{name}_Hole{k_}", rr * f, 0.006, (dx * f, -0.01, dz * f), coll, M["sign_night"],
                                rot=(90, 0, 0), bev=0))
    for prt in parts:
        prt.parent = root
    root.location = loc
    root.rotation_euler = tuple(math.radians(v) for v in rot)
    return root


def station6():
    n, c = 6, C_S[6]
    before = set(bpy.data.objects)
    # wall panel behind (local +Y is the wall side)
    xs.box("S6_Panel", (2.4, 0.04, 1.6), (0, 0.32, 1.4), c, M["safety_panel"], bev=0.02)
    xs.box("S6_PanelRim", (2.5, 0.03, 1.7), (0, 0.345, 1.4), c, M["purple_metal"], bev=0.02)
    # hazard sign, top centre
    tri = [(0.0, 0.5), (-0.5, -0.36), (0.5, -0.36)]
    slab("S6_Hazard_Border", scaled(tri, 0.46), 0.01, c, M["sign_night"], loc=(0, 0.29, 1.86), bev=0.004)
    slab("S6_Hazard_Fill", scaled(tri, 0.38, dz=-0.004), 0.01, c, M["sign_yellow"], loc=(0, 0.28, 1.86), bev=0.004)
    slab("S6_Hazard_Bolt", scaled(BOLT, 0.2, dz=-0.02), 0.008, c, M["sign_night"], loc=(0, 0.272, 1.86), bev=0)
    # warning-only wall socket (no interaction), Indian three-pin style
    sx, sz = -0.3, 1.12
    xs.box("S6_Socket_Plate", (0.12, 0.02, 0.16), (sx, 0.29, sz), c, M["white_plastic"], bev=0.01)
    for k_, (dx, dz, r) in enumerate(((0, 0.03, 0.009), (-0.026, -0.015, 0.006), (0.026, -0.015, 0.006))):
        xs.cyl(f"S6_Socket_Hole{k_}", r, 0.006, (sx + dx, 0.279, sz - 0.01 + dz), c, M["sign_night"], rot=(90, 0, 0),
               bev=0)
    xs.box("S6_Socket_Switch", (0.03, 0.02, 0.04), (sx, 0.278, sz + 0.055), c, M["red_plastic"], bev=0.004)
    # damaged cable behind a clear barrier on a shelf
    xs.box("S6_Shelf", (0.7, 0.36, 0.03), (0.6, 0.12, 0.95), c, M["benchtop"])
    xs.box("S6_ShelfCabinet", (0.6, 0.3, 0.92), (0.6, 0.14, 0.46), c, M["cabinet"])
    cable_a = [Vector((0.35, 0.12, 0.98)), Vector((0.47, 0.06, 0.985)), Vector((0.55, 0.1, 0.985))]
    cable_b = [Vector((0.65, 0.1, 0.985)), Vector((0.75, 0.16, 0.985)), Vector((0.87, 0.1, 0.98))]
    xs.tube("S6_DamagedCable_A", cable_a, 0.009, c, M["rubber_grey"])
    xs.tube("S6_DamagedCable_B", cable_b, 0.009, c, M["rubber_grey"])
    for k_ in range(7):
        a_ = (k_ - 3) * 0.12
        xs.tube(f"S6_FrayedStrand{k_}", [Vector((0.55, 0.1, 0.985)),
                                         Vector((0.6, 0.1 + a_ * 0.12, 0.985 + abs(a_) * 0.05 + 0.01)),
                                         Vector((0.63 + random.uniform(-0.01, 0.01), 0.1 + a_ * 0.25,
                                                 0.99 + random.uniform(0, 0.03)))], 0.0012, c, M["copper"], resolution=6)
    xs.box("S6_Barrier", (0.66, 0.01, 0.34), (0.6, -0.07, 1.13), c, M["glass"], bev=0.003)
    for side in (-1, 1):
        xs.box(f"S6_BarrierPost{side}", (0.025, 0.025, 0.36), (0.6 + side * 0.33, -0.07, 1.14), c, M["purple_metal"])
    # wall pictograms: keep dry, water warning, ask an adult
    icon("dry", c, (-0.95, 0.29, 1.5), name="S6_Icon_Dry")
    icon("water", c, (-0.62, 0.29, 1.5), name="S6_Icon_Water")
    icon("adult", c, (0.95, 0.29, 1.62), name="S6_Icon_Adult")
    # scenario card stand: four physical cards (the choice itself is answered in the HUD)
    xs.box("S6_CardStand", (1.0, 0.3, 0.05), (-0.5, -0.25, 0.86), c, M["benchtop"])
    xs.box("S6_CardStandCabinet", (0.9, 0.24, 0.835), (-0.5, -0.23, 0.4175), c, M["cabinet"])
    for k_, kind in enumerate(("wet_hands", "frayed", "socket", "water")):
        x = -0.86 + k_ * 0.24
        xs.box(f"S6_Card_{kind}", (0.2, 0.012, 0.15), (x, -0.22, 0.96), c, M["white_plastic"], rot=(-18, 0, 0),
               bev=0.004)
        icon(kind, c, (x, -0.232, 0.962), rot=(-18, 0, 0), r=0.055, name=f"S6_Card_{kind}_Icon")
    xs.marker_ring("S6_Marker", (-0.86, -0.25, 0.886), 0.12, c)
    g = station_frame(n, (-1.0, -4.08, 0.0), face=Vector((-1.0, 0.0, 0.0)))
    adopt(g, built_since(before))
    return g


# --------------------------------------------------------------------------- Pixi poses (one per station)
PIXI_POSES = {}


def pixi_pose(n, cam, depth, expr, pose, side=-0.6, lift=0.12):
    """Pixi placed from a station camera: left third of the frame at `depth` metres, facing the viewer."""
    st, pos, tgt, lens = CAMS[cam]
    bpy.context.view_layer.update()
    m = bpy.data.objects[f"S{st}_Root"].matrix_world if st else Matrix()
    pos, tgt = m @ Vector(pos), m @ Vector(tgt)
    fwd = (tgt - pos).normalized()
    right = fwd.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(fwd)
    half_w = depth * 18.0 / lens
    world = pos + fwd * depth + right * (side * half_w) + up * (lift * half_w * 0.5625)
    coll = xs.collection(f"Pixi_S{n}", C_PIXI)
    xs.build_pixi(coll, world, face_towards=pos, expr=expr, pose=pose, name=f"Pixi_S{n}")
    PIXI_POSES[n] = coll


# --------------------------------------------------------------------------- lighting, world, cameras
def build_lighting():
    xs.studio_world(0.35, exterior=os.path.join(SRC, "hdri", "pretoria_gardens_4k.hdr"),
                    exterior_strength=EXTERIOR_STRENGTH, exterior_rotation=EXTERIOR_ROTATION)
    sun = bpy.data.lights.new("Sun_Windows", "SUN")
    sun.energy, sun.angle, sun.color = 1.2, math.radians(4), (1.0, 0.95, 0.86)
    o = bpy.data.objects.new("Sun_Windows", sun)
    C_LC.objects.link(o)
    o.rotation_euler = (math.radians(52), 0, math.radians(-68))
    for i, (x, y) in enumerate([(-3.0, -1.5), (3.0, -1.5), (-3.0, 2.0), (3.0, 2.0), (0.0, -3.2), (0.0, 1.6)]):
        area_light(f"Ceiling_Fill{i}", (x, y, 3.3), (x, y, 0.0), 70, (1.0, 0.97, 0.92), 1.4, shape="RECTANGLE",
                   size_y=0.5)
    for i, yc in enumerate((-2.6, 0.0, 2.6)):
        area_light(f"Window_Light{i}", (-5.9, yc, 1.85), (0.0, yc, 0.9), 120, (0.88, 0.94, 1.0), 1.8)


CAMS = {
    # name: (station or None, position, target, lens); station cameras are in the station's local frame
    "CAM_Hero": (None, (0.25, -3.6, 1.62), (0.0, 1.4, 1.05), 22),
    "CAM_Overview": (None, (4.8, -4.2, 3.0), (-0.6, 0.6, 0.6), 16),
    "CAM_Learner": (None, (0.0, -1.8, 1.45), (0.0, 1.6, 1.1), 24),
    "CAM_S1": (1, (0.1, -1.75, 1.72), (-0.05, 0.0, 1.0), 28),
    "CAM_S2": (2, (0.08, -0.95, 1.45), (-0.03, 0.04, 0.95), 30),
    "CAM_S2_Closed": (2, (0.08, -0.95, 1.45), (-0.03, 0.04, 0.95), 30),
    "CAM_S3": (3, (0.02, -1.05, 1.5), (0.0, 0.0, 0.95), 28),
    "CAM_S4": (4, (-0.06, -0.82, 1.38), (-0.06, -0.06, 0.98), 30),
    "CAM_S5": (5, (0.0, -1.75, 1.45), (0.0, 0.1, 1.08), 26),
    "CAM_S6": (6, (0.0, -2.0, 1.45), (-0.05, 0.1, 1.25), 24),
}


def build_cameras():
    bpy.context.view_layer.update()
    for name, (st, pos, tgt, lens) in CAMS.items():
        if st:
            m = bpy.data.objects[f"S{st}_Root"].matrix_world
            pos, tgt = m @ Vector(pos), m @ Vector(tgt)
        d = bpy.data.cameras.new(name)
        d.lens, d.clip_start = lens, 0.02
        cam = bpy.data.objects.new(name, d)
        C_LC.objects.link(cam)
        cam.location = pos
        t = xs.empty(name + "_Target", tgt, C_LC)
        c = cam.constraints.new("TRACK_TO")
        c.target, c.track_axis, c.up_axis = t, "TRACK_NEGATIVE_Z", "UP_Y"
    SCENE.camera = bpy.data.objects["CAM_Hero"]


def show_for(cam):
    """Per-camera visibility: Pixi pose for that station; S2 open or closed state."""
    st = CAMS[cam][0]
    for n, coll in PIXI_POSES.items():
        coll.hide_render = not (n == st or (st is None and n == 0))
    C_S2_OPEN.hide_render = cam == "CAM_S2_Closed"
    C_S2_CLOSED.hide_render = cam != "CAM_S2_Closed"


# --------------------------------------------------------------------------- main
_BULB = import_model("lightbulb_01", C_LIB, "PH_Lightbulb")
resurface(_BULB, [("glass", M["glass"]), ("base", M["aluminium"])])
build_room()
display_board()
set_dressing()
station1()
station2()
station3()
station4()
station5()
station6()
C_LIB.hide_render = True
C_LIB.hide_viewport = True
bpy.context.view_layer.layer_collection.children["LIB_Sources"].exclude = True

# Pixi: hero (learner front-left), then one pose per station in each station's local frame
bpy.context.view_layer.update()
hero_coll = xs.collection("Pixi_S0_Hero", C_PIXI)
xs.build_pixi(hero_coll, (-0.75, -0.95, 1.32), face_towards=(0.3, -3.4, 1.5), expr="happy", pose="wave",
              name="Pixi_Hero")
# Face sets for the runtime Pixi (export: Face_<expr> nodes). Each holds every glow part, built for that expression
# with the hero's pupil direction so glints stay on the pupils; hidden in renders.
for _expr in ("curious", "careful"):
    xs.PIXI_EXPRESSIONS[f"{_expr}_face"] = dict(xs.PIXI_EXPRESSIONS[_expr], look=xs.PIXI_EXPRESSIONS["happy"]["look"])
    _before = set(bpy.data.objects)
    xs.build_pixi(hero_coll, (-0.75, -0.95, 1.32), face_towards=(0.3, -3.4, 1.5), expr=f"{_expr}_face", pose="wave",
                  name=f"PixiFace_{_expr}")
    for _o in set(bpy.data.objects) - _before:
        glow = _o.type == "MESH" and any(s.material and s.material.name.startswith("XRS_Glow") for s in _o.material_slots)
        if _o.type == "MESH" and not glow:
            bpy.data.objects.remove(_o, do_unlink=True)
        elif _o.type == "MESH":
            _o["xrs_face"] = _expr
            _o.hide_render = True
for _o in hero_coll.objects:
    if _o.name.startswith("Pixi_Hero") and any(s.material and s.material.name.startswith("XRS_Glow")
                                                for s in _o.material_slots):
        _o["xrs_face"] = "happy"
PIXI_POSES[0] = hero_coll
pixi_pose(1, "CAM_S1", 1.25, "curious", "point", side=-0.8, lift=0.4)
pixi_pose(2, "CAM_S2", 0.95, "curious", "point", side=-0.8, lift=0.33)
pixi_pose(3, "CAM_S3", 1.0, "happy", "wave", side=-0.8, lift=0.4)
pixi_pose(4, "CAM_S4", 0.9, "curious", "rest", side=0.8, lift=0.6)
pixi_pose(5, "CAM_S5", 1.0, "happy", "wave", side=-0.78, lift=0.6)
pixi_pose(6, "CAM_S6", 1.05, "careful", "rest", side=-0.82, lift=0.1)

build_lighting()
build_cameras()
xs.render_settings(samples=SAMPLES, exposure=-0.85)
SCENE.render.resolution_x, SCENE.render.resolution_y = 1600, 900
show_for("CAM_Hero")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "electric_current_lab.blend"))

if RENDER:
    os.makedirs(os.path.join(OUT, "renders"), exist_ok=True)
    for name in CAMS:
        if ONLY and name not in ONLY:
            continue
        show_for(name)
        SCENE.camera = bpy.data.objects[name]
        SCENE.render.filepath = os.path.join(OUT, "renders", f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("rendered", name, flush=True)
print("DONE", flush=True)
