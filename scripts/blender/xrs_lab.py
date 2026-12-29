"""The shared XR School lab classroom for Blender kit scripts: room, benches, pedestals, dressing, light, cameras.

The lilac classroom first built for Electric Current (build_electric_current_lab.py) as a reusable module, so a
new chapter re-dresses the same room instead of copying it. Usage from a kit script in scripts/blender/:

    import xrs_style as xs
    import xrs_lab as lab
    lab.init(src_dir)                  # Poly Haven sources folder (models/, hdri/)
    lab.build_room(); lab.set_dressing(); ...

The room is 12 x 9 x 3.4 m (Blender Z up, metres). The learner starts at LEARNER facing +Y; windows on the left
(-X) wall look out on a garden HDRI; the back (+Y) wall holds a display board between two wall shelves.
"""
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import xrs_style as xs

LEARNER = Vector((0.0, -1.8, 0.0))
W, D, H = 12.0, 9.0, 3.4
SRC = None
M = {}
C = {}  # collections: env, lib, lc, pixi


def window_glass():
    """Library glass with a low IOR: a thin pane then shows the garden instead of mirroring the lit room."""
    m = xs.mat("glass").copy()
    m.name = "XRS_Glass_WindowPane"
    next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["IOR"].default_value = 1.05
    return m


# Shared classroom looks (design language 3.5): room and prop paint plus the room's light. "chalk_ink" is the owner's
# choice for every classroom chapter (2026-12-22); "lilac" is the first look, the default until each is repainted.
#   prop: frames, stands, boxes    dark: bases and housings    mat: matte ground behind glows    panel: exhibit boards
#   fill / window / wash: light energy (W); wash lights the back, left and right walls so off-white stays off-white
THEMES = {
    "lilac": dict(
        wall="#AA98E1", ceiling="#F4F0FF", skirting="#5B3FC4", cabinet="#EFE9FF", prop=xs.BRAND["purple"],
        dark=xs.BRAND["night_raised"], mat=xs.BRAND["night_raised"], panel="#B4A3EC", blind=xs.BRAND["purple_deep"],
        board=xs.BRAND["night"],
        fill=70, fill_colour=(1.0, 0.97, 0.92), window=120, sun=1.2, wash=None),
    "chalk_ink": dict(
        wall="#EFEBE1", ceiling="#F7F4EC", skirting="#1E2A4A", cabinet="#F3EFE6", prop="#22357A",
        dark="#141C36", mat="#141C36", panel="#D9D2C3", blind="#1E2A4A", board="#10172E",
        fill=50, fill_colour=(0.86, 0.92, 1.0), window=90, sun=1.0, wash=(30, 18, 21)),
}
LOOK = THEMES["lilac"]


def init(src, root, theme="lilac"):
    """Sets the sources folder and makes the room materials and shared collections under `root`."""
    global LOOK
    T = LOOK = THEMES[theme]
    global SRC
    SRC = src
    B = xs.BRAND
    M.update({
        "wall": xs.flat(T["wall"], "ClassroomWall", 0.8),
        "ceiling": xs.flat(T["ceiling"], "Ceiling", 0.9),
        "skirting": xs.flat(T["skirting"], "Skirting", 0.6),
        "floor": xs.mat("wood", "#D9A877", dark="#B98250", grain_scale=0.22, label="Floor"),
        "benchtop": xs.mat("wood", grain_scale=0.9, label="Bench"),
        "cabinet": xs.mat("painted_metal", T["cabinet"], label="Cabinet"),
        "purple_metal": xs.mat("painted_metal", T["prop"]),  # the theme's prop paint (purple in "lilac")
        "chrome": xs.mat("chrome"),
        "white_plastic": xs.mat("plastic", B["paper"], label="White"),
        "rubber_grey": xs.mat("rubber", "#55505F", label="Grey"),
        "pinboard": xs.mat("fabric", "#C9A27A", label="Cork"),
        "paper": xs.flat("#FFFDF7", "Paper", 0.7),
        "night_board": xs.flat(T["board"], "NightBoard", 0.35),
        "window_glass": window_glass(),
        "dark_metal": xs.mat("painted_metal", T["dark"], label="Dark"),
        "mat": xs.flat(T["mat"], "BenchMat", 0.75),
        "exhibit_panel": xs.flat(T["panel"], "ExhibitPanel", 0.8),
        "blind": xs.mat("fabric", T["blind"], label="Blind"),
    })
    C["env"] = xs.collection("00_Environment", root)
    C["lib"] = xs.collection("LIB_Sources")
    C["ui"] = xs.collection("07_UI_Reference", root)
    C["pixi"] = xs.collection("Pixi_Poses", C["ui"])
    C["lc"] = xs.collection("08_Lighting_Camera", root)
    return M


def finish_library():
    """Hides the imported-source library collection (duplicated props stay)."""
    C["lib"].hide_render = True
    C["lib"].hide_viewport = True
    bpy.context.view_layer.layer_collection.children["LIB_Sources"].exclude = True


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
    """Replace imported materials whose name contains a key with a library preset (design language 7.2).

    A rule key of "*" matches every slot.
    """
    for o in [root] + list(root.children_recursive):
        if o.type != "MESH":
            continue
        for slot in o.material_slots:
            for key, material in rules:
                if slot.material and (key == "*" or key in slot.material.name):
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


def adopt(group, objs):
    """Parent objects that were built at local coordinates (group at origin) to the group."""
    for o in objs:
        if o.parent is None and o is not group:
            o.parent = group
    return group


def built_since(before):
    return [o for o in bpy.data.objects if o not in before]


def kit(name, coll, size=0.06):
    """Starts a prop built around its own origin. Call done(...) to parent the parts and place it."""
    before = set(bpy.data.objects)
    g = xs.empty(name, (0, 0, 0), coll, size=size)

    def done(loc=(0, 0, 0), rot_z=0.0, scale=None):
        adopt(g, built_since(before))
        return place(g, loc, rot_z, scale)
    return g, done


def point_light(name, loc, colour, energy, radius=0.01, coll=None):
    d = bpy.data.lights.new(name, "POINT")
    d.energy, d.shadow_soft_size = energy, radius
    d.color = colour
    o = bpy.data.objects.new(name, d)
    (coll or C["lc"]).objects.link(o)
    o.location = loc
    return o


def area_light(name, loc, target, energy, colour, size, coll=None, shape="SQUARE", size_y=None):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.color, d.size = energy, colour, size
    if size_y:
        d.shape, d.size_y = "RECTANGLE", size_y
    o = bpy.data.objects.new(name, d)
    (coll or C["lc"]).objects.link(o)
    o.location = loc
    t = xs.empty(name + "_Target", target, coll or C["lc"])
    c = o.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = t, "TRACK_NEGATIVE_Z", "UP_Y"
    return o


# --------------------------------------------------------------------------- furniture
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


# --------------------------------------------------------------------------- room
def build_room():
    c = C["env"]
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
    xs.box("ExitDoor", (0.96, 0.05, 2.16), (2.9, -D / 2 - 0.12, 1.08), c, M["purple_metal"], bev=0.006)
    for j, (dx, dz, sx, sz) in enumerate([(-0.52, 0, 0.08, 2.24), (0.52, 0, 0.08, 2.24), (0, 1.12, 1.12, 0.08)]):
        xs.box(f"ExitDoor_Frame{j}", (sx, 0.14, sz), (2.9 + dx, -D / 2 - 0.06, 1.1 + dz), c, M["white_plastic"],
               bev=0.008)
    xs.box("ExitDoor_PushBar", (0.7, 0.05, 0.05), (2.9, -D / 2 - 0.07, 1.0), c, M["chrome"], bev=0.01)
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


def display_frame():
    """Back-wall display: purple frame and night board. Returns the y of the board's face for the chapter's art."""
    c = C["env"]
    y = D / 2 - 0.03
    xs.box("Display_Frame", (2.9, 0.06, 1.4), (0, y, 1.95), c, M["purple_metal"], bev=0.02)
    xs.box("Display_Board", (2.75, 0.03, 1.26), (0, y - 0.03, 1.95), c, M["night_board"], bev=0.006)
    return y - 0.05


def wall_shelves(name, x0, x1, levels, c):
    y = D / 2 - 0.16
    for k, z in enumerate(levels):
        xs.box(f"{name}_Board{k}", (x1 - x0, 0.3, 0.035), ((x0 + x1) / 2, y, z), c, M["benchtop"], bev=0.008)
        for xb in (x0 + 0.12, x1 - 0.12):
            xs.box(f"{name}_Bracket{k}_{xb:.2f}", (0.03, 0.22, 0.1), (xb, y + 0.03, z - 0.06), c, M["purple_metal"],
                   bev=0.008)


def set_dressing(seed=11):
    """Shelves, books, microscope, plants, clock, stools and a pin board (the shared classroom look)."""
    random.seed(seed)
    c = C["env"]
    wall_shelves("WallShelf_L", -3.7, -1.9, (1.35, 1.85), c)
    wall_shelves("WallShelf_R", 1.9, 3.7, (1.35, 1.85), c)
    place(import_model("painted_wooden_shelves", c, "PH_Shelves_L"), (-4.9, 4.31, 0.0), 0)
    place(import_model("wooden_display_shelves_01", c, "PH_Shelves_R"), (4.6, 4.33, 0.0), 90)
    books = import_model("book_encyclopedia_set_01", c, "PH_Books")
    place(books, (-3.3, 4.36, 1.37), 180)
    place(duplicate(books, c, "PH_Books_2"), (2.35, 4.36, 1.87), 180)
    place(duplicate(books, c, "PH_Books_3"), (3.25, 4.36, 1.37), 180)
    place(import_model("vintage_microscope", c, "PH_Microscope"), (-2.3, 4.3, 1.37), 200)
    for i, (slug, loc, rz, sc) in enumerate([("potted_plant_01", (-5.4, 3.9, 0.0), 0.6, 1.0),
                                             ("potted_plant_02", (5.4, 3.9, 0.0), 2.0, 1.0),
                                             ("potted_plant_02", (-5.75, 1.0, 0.97), 1.2, 0.45),
                                             ("potted_plant_02", (2.9, 4.33, 1.87), 0.4, 0.4)]):
        place(import_model(slug, c, f"PH_Plant_{i}"), loc, math.degrees(rz), sc)
    place(import_model("wall_clock", c, "PH_WallClock"), (5.98, 0.9, 2.6), -90)
    for i, (x, y) in enumerate(((-3.8, -0.9), (3.9, 0.9))):
        place(import_model("metal_stool_02", c, f"PH_Stool_{i}"), (x, y, 0.0), random.uniform(0, 180))
    xs.box("PinBoard", (0.03, 1.4, 0.9), (5.98, -0.6, 1.65), c, M["pinboard"], bev=0.01)
    for i in range(6):
        xs.box(f"PinBoard_Note{i}", (0.005, random.uniform(0.18, 0.28), random.uniform(0.2, 0.3)),
               (5.96, -1.1 + (i % 3) * 0.48, 1.85 - (i // 3) * 0.4), c, M["paper"],
               rot=(random.uniform(-6, 6), 0, 0), bev=0)


# --------------------------------------------------------------------------- lighting, cameras, Pixi
def build_lighting(exterior_strength=1.3, exterior_rotation=0.0):
    xs.studio_world(0.35, exterior=os.path.join(SRC, "hdri", "pretoria_gardens_4k.hdr"),
                    exterior_strength=exterior_strength, exterior_rotation=exterior_rotation)
    sun = bpy.data.lights.new("Sun_Windows", "SUN")
    sun.energy, sun.angle, sun.color = LOOK["sun"], math.radians(4), (1.0, 0.95, 0.86)
    o = bpy.data.objects.new("Sun_Windows", sun)
    C["lc"].objects.link(o)
    o.rotation_euler = (math.radians(52), 0, math.radians(-68))
    for i, (x, y) in enumerate([(-3.0, -1.5), (3.0, -1.5), (-3.0, 2.0), (3.0, 2.0), (0.0, -3.2), (0.0, 1.6)]):
        area_light(f"Ceiling_Fill{i}", (x, y, 3.3), (x, y, 0.0), LOOK["fill"], LOOK["fill_colour"], 1.4, shape="RECTANGLE",
                   size_y=0.5)
    for i, yc in enumerate((-2.6, 0.0, 2.6)):
        area_light(f"Window_Light{i}", (-5.9, yc, 1.85), (0.0, yc, 0.9), LOOK["window"], (0.88, 0.94, 1.0), 1.8)
    for (nm, loc, tgt, length), power in zip((("Back", (0, 3.3, 3.25), (0, 4.5, 1.7), 9),
                                              ("Left", (-4.8, 0, 3.25), (-6, 0, 1.7), 7),
                                              ("Right", (4.8, 0, 3.25), (6, 0, 1.7), 7)), LOOK["wash"] or ()):
        w = area_light(f"Wall_Wash_{nm}", loc, tgt, power, (1.0, 0.98, 0.94), 0.3, shape="RECTANGLE", size_y=0.3)
        if nm == "Back":
            w.data.size = length
        else:
            w.data.size_y = length
        w.data.spread = math.radians(110)


def cam_world(cams, name):
    """A camera entry (station, position, target, lens) with station-local points moved into the world."""
    st, pos, tgt, lens = cams[name]
    bpy.context.view_layer.update()
    m = bpy.data.objects[f"S{st}_Root"].matrix_world if st else Matrix()
    return st, m @ Vector(pos), m @ Vector(tgt), lens


def build_cameras(cams, active="CAM_Hero"):
    for name in cams:
        _st, pos, tgt, lens = cam_world(cams, name)
        d = bpy.data.cameras.new(name)
        d.lens, d.clip_start = lens, 0.02
        cam = bpy.data.objects.new(name, d)
        C["lc"].objects.link(cam)
        cam.location = pos
        t = xs.empty(name + "_Target", tgt, C["lc"])
        c = cam.constraints.new("TRACK_TO")
        c.target, c.track_axis, c.up_axis = t, "TRACK_NEGATIVE_Z", "UP_Y"
    bpy.context.scene.camera = bpy.data.objects[active]


def pixi_pose(n, cams, cam, depth, expr, pose, side=-0.6, lift=0.12):
    """Pixi placed from a station camera: left third of the frame at `depth` metres, facing the viewer."""
    _st, pos, tgt, lens = cam_world(cams, cam)
    fwd = (tgt - pos).normalized()
    right = fwd.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(fwd)
    half_w = depth * 18.0 / lens
    world = pos + fwd * depth + right * (side * half_w) + up * (lift * half_w * 0.5625)
    coll = xs.collection(f"Pixi_S{n}", C["pixi"])
    xs.build_pixi(coll, world, face_towards=pos, expr=expr, pose=pose, name=f"Pixi_S{n}")
    return coll


def hero_pixi(loc=(-0.75, -0.95, 1.32), face=(0.3, -3.4, 1.5), faces=("curious", "careful")):
    """The hero Pixi plus hidden face sets (glow parts per expression) for the runtime, as in Electric Current."""
    hero = xs.collection("Pixi_S0_Hero", C["pixi"])
    xs.build_pixi(hero, loc, face_towards=face, expr="happy", pose="wave", name="Pixi_Hero")
    for expr in faces:
        xs.PIXI_EXPRESSIONS[f"{expr}_face"] = dict(xs.PIXI_EXPRESSIONS[expr], look=xs.PIXI_EXPRESSIONS["happy"]["look"])
        before = set(bpy.data.objects)
        xs.build_pixi(hero, loc, face_towards=face, expr=f"{expr}_face", pose="wave", name=f"PixiFace_{expr}")
        for o in set(bpy.data.objects) - before:
            is_glow = o.type == "MESH" and any(s.material and s.material.name.startswith("XRS_Glow")
                                               for s in o.material_slots)
            if o.type == "MESH" and not is_glow:
                bpy.data.objects.remove(o, do_unlink=True)
            elif o.type == "MESH":
                o["xrs_face"] = expr
                o.hide_render = True
    for o in hero.objects:
        if o.name.startswith("Pixi_Hero") and any(s.material and s.material.name.startswith("XRS_Glow")
                                                  for s in o.material_slots):
            o["xrs_face"] = "happy"
    return hero
