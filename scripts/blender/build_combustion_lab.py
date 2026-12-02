"""Builds the Combustion and Flame master lab scene (six stations) as a .blend and renders previews.

Run headless (after scripts/blender/fetch_combustion_sources.py):
  blender -b --python scripts/blender/build_combustion_lab.py -- <out_dir> [--render] [--only CAM_Hero,CAM_S1]

Writes <out_dir>/combustion_lab.blend and, with --render, <out_dir>/renders/<camera>.png.
Layout (Blender Z up, metres): learner stands at (0, -1.8) facing +Y. Back wall y = +4.5 holds the display
board; hero bench (Scene 1) sits in front of it. Fire triangle (2) front left, flame cutaway (3) front right,
complete vs incomplete (4) on the left wall bench, everyday uses (5) on the right wall bench, fire safety (6)
on the front wall beside the exit door.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["tmp/combustion-lab"]
OUT = os.path.abspath(ARGS[0])
RENDER = "--render" in ARGS
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
SRC = os.path.abspath(os.path.join("tmp", "combustion-lab", "sources"))
os.makedirs(OUT, exist_ok=True)
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
SCENE.name = "CombustionLab"
SCENE.render.fps = 24
SCENE.frame_start, SCENE.frame_end = 1, 120
SCENE.unit_settings.system = "METRIC"


# --------------------------------------------------------------------------- collections
def collection(name, parent=None):
    coll = bpy.data.collections.new(name)
    (parent or SCENE.collection).children.link(coll)
    return coll


C_ROOT = collection("COMBUSTION_LAB")
C_ROOM = collection("Room", C_ROOT)
C_DRESS = collection("SetDressing", C_ROOT)
C_LIGHT = collection("Lighting", C_ROOT)
C_CAM = collection("Cameras", C_ROOT)
C_ST = [collection(f"S{i}_{n}", C_ROOT) for i, n in enumerate(
    ["Intro_CandleDemo", "FireTriangle", "FlameZones", "CompleteVsIncomplete", "EverydayUses", "FireSafety"], 1)]
C_LIB = collection("LIB_FlameAssets")  # source collections for instancing; excluded from view layer


def link(obj, coll):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj


# --------------------------------------------------------------------------- materials
def hexc(value, alpha=1.0):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((value >> 16) & 255), ch((value >> 8) & 255), ch(value & 255), alpha)


MATS = {}
FLAME_GAIN = 1.8  # global flame emission multiplier (tuned for AgX)


def principled(name, colour, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, transmission=0.0,
               alpha=1.0, coat=0.0, sss=0.0, ior=1.45):
    if name in MATS:
        return MATS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hexc(colour) if isinstance(colour, int) else colour
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["IOR"].default_value = ior
    if transmission:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
    if sss:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        bsdf.inputs["Subsurface Radius"].default_value = (0.9, 0.55, 0.3)
        bsdf.inputs["Subsurface Scale"].default_value = 0.02
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = hexc(emit) if isinstance(emit, int) else emit
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    if transmission:
        try:
            mat.use_raytrace_refraction = True
        except AttributeError:
            pass
        mat.use_backface_culling = False
    mat.diffuse_color = bsdf.inputs["Base Color"].default_value
    MATS[name] = mat
    return mat


def glass(name, tint=(0.92, 0.97, 1.0, 1), alpha=0.14, rough=0.04):
    """Quest-friendly glass: alpha-blended, glossy coat for reflections (no refraction pass)."""
    if name in MATS:
        return MATS[name]
    mat = principled(name, tint, rough, coat=1.0, alpha=alpha, ior=1.5)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Coat Roughness"].default_value = 0.02
    bsdf.inputs["Specular IOR Level"].default_value = 0.9
    mat.use_backface_culling = False
    return mat


def fix_imported_glass():
    """Imported glTF glass uses transmission, which renders dark/invisible in EEVEE and is costly on Quest."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or mat.name in MATS:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                tw = node.inputs["Transmission Weight"]
                if tw.is_linked or tw.default_value > 0.3:
                    for link_ in list(tw.links):
                        mat.node_tree.links.remove(link_)
                    tw.default_value = 0.0
                    alpha = node.inputs["Alpha"]
                    if not alpha.is_linked:
                        alpha.default_value = 0.2
                    node.inputs["Coat Weight"].default_value = 1.0
                    mat.surface_render_method = "BLENDED"
                    mat.use_backface_culling = False


def textured(name, slug, scale=1.0, rough_mult=1.0, tint=None, bump=0.4, hsv=None):
    """PBR material from a Poly Haven texture set, box-projected in world space so any mesh tiles evenly."""
    if name in MATS:
        return MATS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    folder = os.path.join(SRC, "textures", slug)
    files = {f.split("_")[-2] if f.count("_") > 1 else f: f for f in os.listdir(folder)}

    def find(tag):
        for f in os.listdir(folder):
            if tag in f.lower():
                return os.path.join(folder, f)
        raise FileNotFoundError(f"{slug}: {tag}")

    geo = nt.nodes.new("ShaderNodeTexCoord")
    mul = nt.nodes.new("ShaderNodeVectorMath")
    mul.operation = "SCALE"
    mul.inputs["Scale"].default_value = scale
    nt.links.new(geo.outputs["Object"], mul.inputs[0])

    def img(path, non_color):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(path, check_existing=True)
        if non_color:
            node.image.colorspace_settings.name = "Non-Color"
        node.projection = "BOX"
        node.projection_blend = 0.2
        nt.links.new(mul.outputs[0], node.inputs["Vector"])
        return node

    diff = img(find("diff"), False)
    colour_out = diff.outputs["Color"]
    if hsv is not None:
        hue = nt.nodes.new("ShaderNodeHueSaturation")
        hue.inputs["Hue"].default_value, hue.inputs["Saturation"].default_value, hue.inputs["Value"].default_value = hsv
        nt.links.new(colour_out, hue.inputs["Color"])
        colour_out = hue.outputs["Color"]
    if tint is not None:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(colour_out, mix.inputs[6])
        mix.inputs[7].default_value = tint
        colour_out = mix.outputs[2]
    nt.links.new(colour_out, bsdf.inputs["Base Color"])
    rough = img(find("rough"), True)
    rmul = nt.nodes.new("ShaderNodeMath")
    rmul.operation = "MULTIPLY"
    rmul.inputs[1].default_value = rough_mult
    nt.links.new(rough.outputs["Color"], rmul.inputs[0])
    nt.links.new(rmul.outputs[0], bsdf.inputs["Roughness"])
    nor = img(find("nor_gl"), True)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = bump
    nt.links.new(nor.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    mat.diffuse_color = (0.6, 0.5, 0.4, 1)
    MATS[name] = mat
    return mat


def flame_material(name, base, mid, tip, strength, alpha, rim=0.0, height=1.0, z0=0.0, soft=0.75):
    """Emissive, semi-transparent flame shader; colour runs base->mid->tip along object Z (0..height)."""
    if name in MATS:
        return MATS[name]
    strength *= FLAME_GAIN
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.surface_render_method = "BLENDED"
    mat.use_backface_culling = False
    try:
        mat.use_transparency_overlap = True
    except AttributeError:
        pass
    nt = mat.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    out = nt.nodes["Material Output"]
    tex = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex.outputs["Object"], sep.inputs[0])
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value = z0
    rng.inputs["From Max"].default_value = height
    nt.links.new(sep.outputs["Z"], rng.inputs["Value"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = hexc(base) if isinstance(base, int) else base
    ramp.color_ramp.elements[1].color = hexc(tip) if isinstance(tip, int) else tip
    mid_el = ramp.color_ramp.elements.new(0.45)
    mid_el.color = hexc(mid) if isinstance(mid, int) else mid
    nt.links.new(rng.outputs["Result"], ramp.inputs["Fac"])
    emis = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(ramp.outputs["Color"], emis.inputs["Color"])
    emis.inputs["Strength"].default_value = strength
    emis.name = "FlameEmission"
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    # opacity = alpha, boosted at grazing angles when rim > 0 (gives the outer envelope a visible edge)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.45
    fac = nt.nodes.new("ShaderNodeMath")
    fac.operation = "MULTIPLY_ADD"  # opacity = alpha + facing * (rim - alpha * soft): soft core, optional rim
    fac.inputs[1].default_value = rim - alpha * soft
    fac.inputs[2].default_value = alpha
    nt.links.new(lw.outputs["Facing"], fac.inputs[0])
    # turbulence: 4D noise in object space, animated through W, modulates brightness
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 3.0 / max(height, 1e-4) * 0.08
    noise.inputs["Detail"].default_value = 3.0
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
    drv = noise.inputs["W"].driver_add("default_value").driver
    drv.type = "SCRIPTED"
    drv.expression = f"frame / 14 + {random.uniform(0, 40):.2f}"
    bright = nt.nodes.new("ShaderNodeMapRange")
    bright.inputs["To Min"].default_value = strength * 0.65
    bright.inputs["To Max"].default_value = strength * 1.35
    nt.links.new(noise.outputs["Fac"], bright.inputs["Value"])
    nt.links.new(bright.outputs["Result"], emis.inputs["Strength"])
    clamp = nt.nodes.new("ShaderNodeClamp")
    nt.links.new(fac.outputs[0], clamp.inputs["Value"])
    # fade the very top so tips dissolve instead of ending in a hard point
    fade = nt.nodes.new("ShaderNodeMapRange")
    fade.inputs["From Min"].default_value = 0.98
    fade.inputs["From Max"].default_value = 0.7
    nt.links.new(rng.outputs["Result"], fade.inputs["Value"])
    mulf = nt.nodes.new("ShaderNodeMath")
    mulf.operation = "MULTIPLY"
    nt.links.new(clamp.outputs[0], mulf.inputs[0])
    nt.links.new(fade.outputs["Result"], mulf.inputs[1])
    nt.links.new(mulf.outputs[0], mix.inputs["Fac"])
    nt.links.new(transp.outputs[0], mix.inputs[1])
    nt.links.new(emis.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    mat.diffuse_color = ramp.color_ramp.elements[1].color
    MATS[name] = mat
    return mat


def _fcurves(action):
    """Blender 5 layered actions keep F-curves in channelbags; older versions on action.fcurves."""
    if action is None:
        return []
    if hasattr(action, "fcurves") and len(getattr(action, "fcurves", [])):
        return list(action.fcurves)
    curves = []
    for layer in getattr(action, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                curves.extend(bag.fcurves)
    return curves


# --------------------------------------------------------------------------- geometry helpers
def mesh_obj(name, bm, coll, mat=None, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    if mat:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return obj


def place(obj, loc=(0, 0, 0), rot=(0, 0, 0), scale=None):
    obj.location = loc
    obj.rotation_euler = [math.radians(a) for a in rot]
    if scale is not None:
        obj.scale = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    return obj


def bevel(obj, width=0.01, segments=3):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.harden_normals = False
    return obj


def subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    return obj


def box(name, size, loc, coll, mat, rot=(0, 0, 0), bev=0.0, seg=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1)))
    obj = place(mesh_obj(name, bm, coll, mat), loc, rot)
    if bev:
        bevel(obj, bev, seg)
    return obj


def cyl(name, r, h, loc, coll, mat, rot=(0, 0, 0), seg=32, r2=None, bev=0.0, smooth=True, caps=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h,
                          matrix=Matrix.Translation((0, 0, h / 2)))
    obj = place(mesh_obj(name, bm, coll, mat, smooth), loc, rot)
    if smooth:
        obj.data.set_sharp_from_angle(angle=math.radians(40))
    if bev:
        bevel(obj, bev, 2)
    return obj


def sphere(name, r, loc, coll, mat, scale=(1, 1, 1), seg=32, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r,
                              matrix=Matrix.Diagonal((*scale, 1)))
    return place(mesh_obj(name, bm, coll, mat, True), loc)


def lathe(name, profile, coll, mat, loc=(0, 0, 0), seg=40, angle=math.tau, smooth=True, rot=(0, 0, 0)):
    """Revolve a list of (radius, z) points around Z."""
    bm = bmesh.new()
    rings = []
    steps = seg if angle >= math.tau - 1e-6 else seg + 1
    for i in range(steps):
        a = angle * i / seg
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in profile])
    count = len(rings) if angle >= math.tau - 1e-6 else len(rings) - 1
    for i in range(count):
        ra, rb = rings[i], rings[(i + 1) % len(rings)]
        for j in range(len(profile) - 1):
            quad = [ra[j], rb[j], rb[j + 1], ra[j + 1]]
            if len(set(quad)) == 4:
                try:
                    bm.faces.new(quad)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return place(mesh_obj(name, bm, coll, mat, smooth), loc, rot)


def text(name, body, loc, coll, mat, size=0.1, rot=(90, 0, 0), extrude=0.002, align="CENTER", bold=False):
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.extrude = extrude
    curve.align_x = align
    curve.align_y = "CENTER"
    if bold:
        curve.offset_x = 0
    obj = bpy.data.objects.new(name, curve)
    coll.objects.link(obj)
    obj.data.materials.append(mat)
    return place(obj, loc, rot)


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def empty(name, loc, coll, rot=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    coll.objects.link(obj)
    return place(obj, loc, rot)


def parent(children, par):
    for ch in children:
        mw = ch.matrix_world.copy()
        ch.parent = par
        ch.matrix_parent_inverse = par.matrix_world.inverted()
        ch.matrix_world = mw
    return par


# --------------------------------------------------------------------------- imports (Poly Haven CC0)
def import_model(slug, coll, loc=(0, 0, 0), rot_z=0.0, scale=1.0, keep=None, name=None):
    """Imports a Poly Haven glTF, parents its meshes under one empty and returns the empty."""
    folder = os.path.join(SRC, "models", slug)
    path = next(os.path.join(folder, f) for f in os.listdir(folder) if f.endswith(".gltf"))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    if keep:
        for o in list(new):
            if o.type == "MESH" and not any(k in o.name for k in keep):
                bpy.data.objects.remove(o)
        new = [o for o in bpy.data.objects if o not in before]
    root = empty(name or f"PH_{slug}", (0, 0, 0), coll)
    for o in new:
        link(o, coll)
        if o.parent is None:
            o.parent = root
    place(root, loc, (0, 0, rot_z), scale)
    return root


def duplicate(root, coll, loc, rot_z=0.0, scale=None, name=None):
    """Linked duplicate of an imported hierarchy (shares mesh data)."""
    mapping = {}
    stack = [root]
    while stack:
        src = stack.pop()
        dup = src.copy()
        coll.objects.link(dup)
        mapping[src] = dup
        stack.extend(src.children)
    for src, dup in mapping.items():
        if src.parent in mapping:
            dup.parent = mapping[src.parent]
    new_root = mapping[root]
    new_root.name = name or root.name + "_dup"
    place(new_root, loc, (0, 0, rot_z), scale if scale is not None else tuple(root.scale))
    return new_root


# --------------------------------------------------------------------------- palette / shared materials
M = {
    "floor": textured("M_Floor_Laminate", "laminate_floor_02", 0.5, 1.0, bump=0.3),
    "wall": textured("M_Wall_Plaster", "painted_plaster_wall", 0.35, 1.0, tint=hexc(0xf3e6cf), bump=0.25),
    "wall_back": textured("M_Wall_Plaster_Teal", "painted_plaster_wall", 0.35, 1.0, tint=hexc(0x9fc6c4), bump=0.25),
    "benchtop": textured("M_Bench_Top_Wood", "wood_table_001", 0.9, 0.8, bump=0.15, hsv=(0.53, 0.62, 1.45)),
    "cabinet": textured("M_Cabinet_Wood", "kitchen_wood", 1.2, 0.9, bump=0.2),
    "ceiling": principled("M_Ceiling", 0xf4f2ee, 0.9),
    "skirting": principled("M_Skirting", 0x6d4c33, 0.6),
    "white_plastic": principled("M_WhitePlastic", 0xf2f1ec, 0.35, coat=0.3),
    "glass": glass("M_Glass_Acrylic", alpha=0.05),
    "glass_lab": glass("M_Glass_Borosilicate", alpha=0.08),
    "window_glass": glass("M_Glass_Window", alpha=0.06),
    "steel": principled("M_Steel_Brushed", 0xb9bec4, 0.3, 1.0),
    "steel_dark": principled("M_Steel_Dark", 0x3a3d42, 0.45, 1.0),
    "brass": principled("M_Brass", 0xd6a84a, 0.28, 1.0),
    "copper": principled("M_Copper", 0xc87a4a, 0.3, 1.0),
    "chrome": principled("M_Chrome", 0xe8e8e8, 0.08, 1.0),
    "black_plastic": principled("M_BlackPlastic", 0x1d1f22, 0.45),
    "rubber": principled("M_Rubber", 0x1a1a1a, 0.8),
    "wax": principled("M_Candle_Wax", 0xf6ecd6, 0.42, sss=0.6),
    "wick": principled("M_Wick", 0x1b1612, 0.9),
    "wick_glow": principled("M_Wick_Ember", 0x2a1a10, 0.8, emit=0xff6a1a, emit_strength=3.0),
    "ceramic": principled("M_Ceramic_White", 0xf4f1ea, 0.2, coat=0.6),
    "navy": principled("M_Board_Navy", 0x0f2236, 0.5, emit=0x0d2236, emit_strength=0.25),
    "navy_panel": principled("M_Board_Panel", 0x15314c, 0.45, emit=0x133150, emit_strength=0.35),
    "neon_cyan": principled("M_Neon_Cyan", 0x2fd7ff, 0.3, emit=0x22c8ff, emit_strength=2.5),
    "neon_purple": principled("M_Neon_Purple", 0x8a5cf6, 0.3, emit=0x9b6bff, emit_strength=4.0),
    "text_white": principled("M_Text_White", 0xffffff, 0.4, emit=0xffffff, emit_strength=1.0),
    "text_dark": principled("M_Text_Dark", 0x16222e, 0.5),
    "red": principled("M_Token_Red", 0xe2342b, 0.35, coat=0.5, emit=0xe2342b, emit_strength=0.12),
    "blue": principled("M_Token_Blue", 0x1f7de0, 0.35, coat=0.5, emit=0x1f7de0, emit_strength=0.12),
    "yellow": principled("M_Token_Yellow", 0xf3b21c, 0.35, coat=0.5, emit=0xf3b21c, emit_strength=0.12),
    "token_rim": principled("M_Token_Rim", 0xffffff, 0.3, emit=0xffffff, emit_strength=1.5),
    "bark": principled("M_Log_Bark", 0x5a3b22, 0.85),
    "endgrain": principled("M_Log_EndGrain", 0xc9975c, 0.7),
    "goggle_strap": principled("M_Goggle_Strap", 0x1e6fd8, 0.5),
    "goggle_lens": glass("M_Goggle_Lens", (0.85, 0.93, 1.0, 1), alpha=0.22),
    "matchbox": principled("M_Matchbox", 0xf2c230, 0.55),
    "matchbox_red": principled("M_Matchbox_Red", 0xd0342c, 0.55),
    "lighter_red": principled("M_Lighter_Red", 0xc8231f, 0.35, coat=0.6),
    "liquid": principled("M_Spirit_Liquid", 0xf2d27a, 0.05, alpha=0.6, coat=1.0),
    "cotton": principled("M_Cotton_Wick", 0xeae2cf, 0.95),
    "ext_red": principled("M_Extinguisher_Red", 0xc81d1d, 0.3, coat=0.5),
    "safety_green": principled("M_Safety_Green", 0x0f9d58, 0.4, emit=0x14b866, emit_strength=2.5),
    "blanket_red": principled("M_Blanket_Red", 0xd22a22, 0.6),
    "white_matte": principled("M_WhiteMatte", 0xf7f7f5, 0.6),
    "grass": principled("M_Diorama_Grass", 0x6f9e48, 0.9),
    "concrete": principled("M_Concrete", 0xb9b4aa, 0.85),
    "engine_block": principled("M_Engine_Block", 0x8e949b, 0.35, 0.9),
    "engine_red": principled("M_Engine_Cutaway_Red", 0xd03a2f, 0.4, 0.2),
    "stove_glass": principled("M_Stove_BlackGlass", 0x0b0c0e, 0.08, coat=1.0),
    "cast_iron": principled("M_CastIron", 0x202124, 0.6, 0.8),
    "window_frame": principled("M_Window_Frame", 0xf5f4ef, 0.4),
    "door": textured("M_Door_Wood", "kitchen_wood", 1.0, 0.8, tint=hexc(0xd9b58c), bump=0.2),
    "soot": principled("M_Soot", 0x15120f, 1.0, alpha=0.3),
    "steam": principled("M_Steam", 0xffffff, 1.0, alpha=0.5),
    "globe_sea": principled("M_Globe_Sea", 0x2b78c2, 0.35, coat=0.6),
    "globe_land": principled("M_Globe_Land", 0x79b25a, 0.5),
    "station_disc": principled("M_Station_Disc", 0x7c4dff, 0.4, emit=0x7c4dff, emit_strength=1.2),
    "pin_board": principled("M_PinBoard", 0xc79c6a, 0.9),
    "paper": principled("M_Paper", 0xfbfaf5, 0.8),
    "screen_glow": principled("M_Ember_Glow", 0xff7a1a, 0.5, emit=0xff6a10, emit_strength=8.0),
    "pylon": principled("M_Pylon_Steel", 0x9aa3ad, 0.5, 0.8),
    "chimney_band": principled("M_Chimney_Band", 0xd8332b, 0.5),
    "icon_orange": principled("M_Icon_Orange", 0xff7400, 0.5, emit=0xff7400, emit_strength=0.8),
    "icon_yellow": principled("M_Icon_Yellow", 0xffd400, 0.5, emit=0xffd400, emit_strength=0.9),
    "navy_dark": principled("M_Backdrop_Navy", 0x081422, 0.7, emit=0x081422, emit_strength=0.1),
}
for key, colour in (("bottle_a", 0x6bd3c9), ("bottle_b", 0xb86bd3), ("bottle_c", 0xf0c23c), ("bottle_d", 0x6bd36f)):
    M[key] = principled(f"M_Liquid_{key}", hexc(colour), 0.1, alpha=0.85, coat=1.0, emit=colour, emit_strength=0.25)


# --------------------------------------------------------------------------- reusable flame asset
def flame_profile(t, peak=0.38, sharp=0.55):
    """Teardrop radius factor for t in [0,1]: round base, widest near `peak`, tapering tip."""
    a = math.log(0.5) / math.log(peak) if 0 < peak < 1 else 1
    base = math.sin(math.pi * t ** a)
    return max(0.0, base ** sharp * (1 - t) ** 0.35)


def flame_shell(name, coll, mat, height, radius, z0=0.0, seg=28, rings=26, peak=0.38, sharp=0.55,
                wobble=0.025, cut=False, cap_mat=None, cap_offset=0.0, lean=0.0):
    """Curved tapered flame mesh (not a cone). cut=True makes a half shell with a flat cap facing -Y."""
    bm = bmesh.new()
    norm = max(flame_profile(i / 200, peak, sharp) for i in range(201))
    angle = math.pi if cut else math.tau
    count = seg + 1 if cut else seg
    grid = []
    for i in range(count):
        a = math.pi + angle * i / seg if cut else angle * i / seg  # half shell spans the +Y side
        row = []
        for j in range(rings + 1):
            t = j / rings
            r = radius * flame_profile(t, peak, sharp) / norm
            r *= 1 + wobble * math.sin(3 * a + 7 * t) * t
            x = r * math.cos(a) + lean * t * t * height
            y = -r * math.sin(a) if cut else r * math.sin(a)
            row.append(bm.verts.new((x, y, z0 + t * height)))
        grid.append(row)
    span = count - 1 if cut else count
    for i in range(span):
        a_row, b_row = grid[i], grid[(i + 1) % count]
        for j in range(rings):
            verts = [a_row[j], b_row[j], b_row[j + 1], a_row[j + 1]]
            if len(set(verts)) == 4:
                bm.faces.new(verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    if cut:
        bm.verts.ensure_lookup_table()
        edge_loop = [v for v in bm.verts if abs(v.co.y) < 1e-6]
        edge_loop.sort(key=lambda v: (v.co.x < 0, v.co.z if v.co.x >= 0 else -v.co.z))
        # build the cap as a separate fan so it can carry its own material
        cap = bmesh.new()
        centre_line = []
        for j in range(rings + 1):
            t = j / rings
            r = radius * flame_profile(t, peak, sharp) / norm
            centre_line.append((r, z0 + t * height, lean * t * t * height))
        left = [cap.verts.new((ox + r, -cap_offset, z)) for r, z, ox in centre_line]
        right = [cap.verts.new((ox - r, -cap_offset, z)) for r, z, ox in centre_line]
        for j in range(rings):
            quad = [right[j], left[j], left[j + 1], right[j + 1]]
            if len({tuple(round(c, 7) for c in v.co) for v in quad}) >= 3:
                try:
                    cap.faces.new(quad)
                except ValueError:
                    pass
        bmesh.ops.remove_doubles(cap, verts=cap.verts, dist=1e-7)
        for f in cap.faces:
            f.normal_update()
            if f.normal.y > 0:
                f.normal_flip()
        cap_obj = mesh_obj(name + "_Cap", cap, coll, cap_mat or mat, smooth=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = mesh_obj(name, bm, coll, mat, smooth=True)
    if cut:
        cap_obj.parent = obj
    return obj


def add_flicker(obj, amount=1.0, seed=0.0, speed=1.0):
    """Shape keys for sway/stretch, driven by noise F-curve modifiers (loops forever, no baking)."""
    me = obj.data
    obj.shape_key_add(name="Basis", from_mix=False)
    zs = [v.co.z for v in me.vertices]
    z_min, z_max = min(zs), max(zs)
    span = max(z_max - z_min, 1e-6)
    keys = {}
    for kname in ("SwayX", "SwayY", "Stretch", "Lick"):
        key = obj.shape_key_add(name=kname, from_mix=False)
        for i, v in enumerate(me.vertices):
            t = (v.co.z - z_min) / span
            co = v.co.copy()
            if kname == "SwayX":
                co.x += 0.22 * span * t ** 2 * amount
            elif kname == "SwayY":
                co.y += 0.16 * span * t ** 2 * amount
            elif kname == "Stretch":
                co.z = z_min + (co.z - z_min) * (1 + 0.14 * amount)
                co.x *= 1 - 0.08 * t
                co.y *= 1 - 0.08 * t
            elif kname == "Lick":
                co.x += 0.06 * span * math.sin(t * 9) * t * amount
                co.z += 0.05 * span * t ** 3 * amount
            key.data[i].co = co
        key.slider_min = -1.0
        key.value = 0.0
        keys[kname] = key
    for kname, key in keys.items():
        key.keyframe_insert("value", frame=1)
    action = me.shape_keys.animation_data.action
    for idx, curve in enumerate(_fcurves(action)):
        mod = curve.modifiers.new("NOISE")
        mod.scale = 9 / speed if idx < 2 else 5 / speed
        mod.strength = 0.9 if idx < 2 else 0.6
        mod.phase = seed * 13 + idx * 31
        mod.offset = seed * 7


def build_flame_variant(key, coll, spec):
    """spec: list of (zone_name, height, radius, z0, material, peak, sharp). Returns root empty."""
    root = empty(f"FLAME_{key}", (0, 0, 0), coll)
    for zname, h, r, z0, mat, peak, sharp in spec:
        shell = flame_shell(f"FLAME_{key}_{zname}", coll, mat, h, r, z0, peak=peak, sharp=sharp)
        add_flicker(shell, 1.0, seed=hash(key) % 17, speed=1.0)
        shell.parent = root
    return root


# Candle flame (real proportions: about 32 mm tall for a 45 mm pillar). Object Z = 0 at the wick tip.
FLAME_LIB = {}


def library_flame(key, spec):
    coll = collection(f"LIB_Flame_{key}", C_LIB)
    build_flame_variant(key, coll, spec)
    FLAME_LIB[key] = coll
    return coll


H = 0.034
M_FL_OUTER = flame_material("M_Flame_Outer_NonLuminous", 0x1f55ff, 0x5a6cff, 0xff9a40, 2.2, 0.08, rim=0.5, height=H, z0=-0.006)
M_FL_LUM = flame_material("M_Flame_Luminous", 0xff7a00, 0xffc21a, 0xffe7a0, 2.6, 0.95, rim=0.0, height=H, z0=-0.002)
M_FL_LUM.node_tree.nodes["Color Ramp"].color_ramp.elements[0].position = 0.0
M_FL_INNER = flame_material("M_Flame_Inner_Dark", 0x1a2a6a, 0x2b2230, 0x3a2418, 0.5, 0.9, rim=0.0, height=H * 0.4, z0=-0.004)
library_flame("Candle", [
    ("Outer", H * 1.08, 0.0085, -0.006, M_FL_OUTER, 0.30, 0.55),
    ("Luminous", H * 0.95, 0.0072, -0.001, M_FL_LUM, 0.36, 0.6),
    ("InnerDark", H * 0.34, 0.0036, -0.004, M_FL_INNER, 0.45, 0.7),
])

# Complete combustion gas flame: bright inner blue cone + pale violet-blue outer flame, no yellow.
HG = 0.07
M_GAS_OUT = flame_material("M_Flame_Gas_Outer", 0x1e3cff, 0x3d55ff, 0x7a5cff, 2.4, 0.35, rim=0.6, height=HG, z0=0)
M_GAS_IN = flame_material("M_Flame_Gas_InnerCone", 0x6fe8ff, 0x2fa0ff, 0x2b6dff, 3.2, 0.9, rim=0.2, height=HG * 0.45, z0=0)
library_flame("Gas", [
    ("Outer", HG, 0.012, 0.0, M_GAS_OUT, 0.32, 0.5),
    ("InnerCone", HG * 0.45, 0.0075, 0.0, M_GAS_IN, 0.18, 0.45),
])

# Limited-oxygen (incomplete) flame: taller, lazy, luminous yellow-orange.
HS = 0.12
M_SOOT_FL = flame_material("M_Flame_Sooty", 0xff8a00, 0xffc41a, 0xff9a20, 2.6, 0.95, rim=0.0, height=HS, z0=0)
M_SOOT_BASE = flame_material("M_Flame_Sooty_Base", 0x2a48ff, 0xff8a1a, 0xffa41a, 2.0, 0.5, rim=0.2, height=HS * 0.3, z0=0)
library_flame("Sooty", [
    ("Body", HS, 0.022, 0.0, M_SOOT_FL, 0.34, 0.75),
    ("Base", HS * 0.3, 0.019, 0.0, M_SOOT_BASE, 0.4, 0.6),
])

# Green flame (flame-test style, copper salts) for the hero test-tube rack.
M_GREEN = flame_material("M_Flame_Green", 0x10e060, 0x2bff7a, 0x9affc0, 2.4, 0.8, rim=0.3, height=HG, z0=0)
library_flame("Green", [
    ("Outer", HG, 0.011, 0.0, M_GREEN, 0.34, 0.55),
    ("InnerCone", HG * 0.4, 0.007, 0.0, M_GAS_IN, 0.18, 0.45),
])

# Bright yellow flame used for decorative/luminous examples
M_YEL = flame_material("M_Flame_Yellow", 0xff7a00, 0xffc21a, 0xffe7a0, 2.6, 0.92, rim=0.0, height=HG, z0=0)
library_flame("Yellow", [
    ("Body", HG, 0.0115, 0.0, M_YEL, 0.36, 0.6),
    ("Base", HG * 0.3, 0.009, 0.0, M_GAS_OUT, 0.35, 0.6),
])


def flame_instance(key, loc, coll, scale=1.0, rot_z=0.0, name=None, light=None):
    inst = bpy.data.objects.new(name or f"FlameInst_{key}", None)
    inst.instance_type = "COLLECTION"
    inst.instance_collection = FLAME_LIB[key]
    coll.objects.link(inst)
    place(inst, loc, (0, 0, rot_z), scale)
    if light:
        colour, power, radius = light
        ld = bpy.data.lights.new(f"{inst.name}_Glow", "POINT")
        ld.color = colour
        ld.energy = power
        ld.shadow_soft_size = radius
        ld.use_shadow = False
        ld.specular_factor = 0.0
        lo = bpy.data.objects.new(f"{inst.name}_Glow", ld)
        coll.objects.link(lo)
        lo.location = Vector(loc) + Vector((0, 0, 0.4 * HG * (scale if isinstance(scale, (int, float)) else 1)))
    return inst


WARM = (1.0, 0.62, 0.28)
BLUEISH = (0.45, 0.6, 1.0)


# --------------------------------------------------------------------------- room
def build_room():
    W, D, Hh = 12.0, 9.0, 3.4
    box("Floor", (W, D, 0.1), (0, 0, -0.05), C_ROOM, M["floor"])
    box("Ceiling", (W, D, 0.1), (0, 0, Hh + 0.05), C_ROOM, M["ceiling"])
    box("Wall_Back", (W, 0.2, Hh), (0, D / 2 + 0.1, Hh / 2), C_ROOM, M["wall_back"])
    box("Wall_Right", (0.2, D, Hh), (W / 2 + 0.1, 0, Hh / 2), C_ROOM, M["wall"])
    # front wall with an exit door opening (x 2.4..3.4)
    box("Wall_Front_L", (W / 2 + 2.4, 0.2, Hh), ((-W / 2 + 2.4) / 2, -D / 2 - 0.1, Hh / 2), C_ROOM, M["wall"])
    box("Wall_Front_R", (W / 2 - 3.4, 0.2, Hh), ((3.4 + W / 2) / 2, -D / 2 - 0.1, Hh / 2), C_ROOM, M["wall"])
    box("Wall_Front_Top", (1.0, 0.2, Hh - 2.2), (2.9, -D / 2 - 0.1, 2.2 + (Hh - 2.2) / 2), C_ROOM, M["wall"])
    # left wall with three windows (y centres -2.6, 0, 2.6; 1.8 wide, sill 0.95, head 2.75)
    xL = -W / 2 - 0.1
    box("Wall_Left_Low", (0.2, D, 0.95), (xL, 0, 0.475), C_ROOM, M["wall"])
    box("Wall_Left_High", (0.2, D, Hh - 2.75), (xL, 0, 2.75 + (Hh - 2.75) / 2), C_ROOM, M["wall"])
    piers = [(-4.5, -3.5), (-1.7, -0.9), (0.9, 1.7), (3.5, 4.5)]
    for i, (a, b) in enumerate(piers):
        box(f"Wall_Left_Pier{i}", (0.2, b - a, 1.8), (xL, (a + b) / 2, 1.85), C_ROOM, M["wall"])
    for i, yc in enumerate((-2.6, 0.0, 2.6)):
        for j, (dy, dz, sy, sz) in enumerate([(0, -0.9, 1.84, 0.06), (0, 0.9, 1.84, 0.06), (-0.9, 0, 0.06, 1.84),
                                              (0.9, 0, 0.06, 1.84), (0, 0, 0.04, 1.8), (0, 0.25, 1.8, 0.04)]):
            box(f"Window{i}_Frame{j}", (0.08, sy, sz), (xL + 0.02, yc + dy, 1.85 + dz), C_ROOM, M["window_frame"])
        box(f"Window{i}_Glass", (0.01, 1.8, 1.8), (xL + 0.0, yc, 1.85), C_ROOM, M["window_glass"])
        box(f"Window{i}_Sill", (0.28, 2.0, 0.04), (xL + 0.2, yc, 0.95), C_ROOM, M["white_plastic"], bev=0.006)
    # skirting
    box("Skirt_Back", (W, 0.02, 0.1), (0, D / 2 - 0.01, 0.05), C_ROOM, M["skirting"])
    box("Skirt_Right", (0.02, D, 0.1), (W / 2 - 0.01, 0, 0.05), C_ROOM, M["skirting"])
    # exit door
    door = box("ExitDoor", (0.96, 0.05, 2.16), (2.9, -D / 2 - 0.12, 1.08), C_ST[5], M["door"], bev=0.005)
    for j, (dx, dz, sx, sz) in enumerate([(-0.52, 0, 0.08, 2.24), (0.52, 0, 0.08, 2.24), (0, 1.12, 1.12, 0.08)]):
        box(f"ExitDoor_Frame{j}", (sx, 0.14, sz), (2.9 + dx, -D / 2 - 0.06, 1.1 + dz), C_ST[5], M["window_frame"])
    box("ExitDoor_PushBar", (0.7, 0.05, 0.05), (2.9, -D / 2 - 0.07, 1.0), C_ST[5], M["steel"], bev=0.01)
    box("ExitDoor_Window", (0.3, 0.06, 0.6), (2.9, -D / 2 - 0.12, 1.55), C_ST[5], M["glass"])
    # ceiling lights (Poly Haven mounted fluorescent lights) + emissive panel cue
    lights = import_model("mounted_fluorescent_lights", C_ROOM, keep=["lights_a"], name="PH_CeilingLight_A")
    lights.location = (-3.0, -1.5, Hh)
    for k, (x, y) in enumerate([(3.0, -1.5), (-3.0, 1.8), (3.0, 1.8), (0, -1.5), (0, 1.8)]):
        duplicate(lights, C_ROOM, (x, y, Hh), name=f"PH_CeilingLight_{k}")


# --------------------------------------------------------------------------- generic lab furniture
def lab_bench(name, coll, centre, length, depth=0.8, height=0.92, rot_z=0.0, drawers=True):
    root = empty(name, centre, coll, (0, 0, rot_z))
    parts = [
        box(f"{name}_Top", (length, depth, 0.05), (0, 0, height - 0.025), coll, M["benchtop"], bev=0.008),
        box(f"{name}_Cabinet", (length - 0.08, depth - 0.1, height - 0.15), (0, 0.03, (height - 0.15) / 2 + 0.1),
            coll, M["cabinet"], bev=0.004),
        box(f"{name}_Kick", (length - 0.16, depth - 0.2, 0.1), (0, 0.06, 0.05), coll, M["black_plastic"]),
    ]
    if drawers:
        n = max(2, int(length / 0.6))
        width = (length - 0.08) / n
        for i in range(n):
            x = -length / 2 + 0.04 + width * (i + 0.5)
            parts.append(box(f"{name}_Door{i}", (width - 0.02, 0.02, height - 0.2), (x, -depth / 2 + 0.06,
                         (height - 0.15) / 2 + 0.1), coll, M["cabinet"], bev=0.004))
            parts.append(box(f"{name}_Handle{i}", (0.12, 0.025, 0.015), (x, -depth / 2 + 0.04, height - 0.2),
                         coll, M["steel"], bev=0.004))
    for p in parts:
        p.parent = root
    return root


def pedestal(name, coll, loc, rot_z=0.0, size=(0.7, 0.55, 0.95), glow=True):
    root = empty(name, loc, coll, (0, 0, rot_z))
    parts = [box(f"{name}_Body", size, (0, 0, size[2] / 2), coll, M["white_plastic"], bev=0.03)]
    parts.append(box(f"{name}_TopPlate", (size[0] + 0.03, size[1] + 0.03, 0.03), (0, 0, size[2] + 0.015), coll,
                     M["benchtop"], bev=0.01))
    if glow:
        parts.append(box(f"{name}_GlowStrip", (size[0] + 0.005, size[1] + 0.005, 0.012), (0, 0, 0.12), coll,
                         M["neon_cyan"]))
    for p in parts:
        p.parent = root
    return root


def station_marker(n, loc, coll):
    disc = cyl(f"StationMarker_{n}", 0.22, 0.008, (loc[0], loc[1], 0.0), coll, M["station_disc"], seg=48)
    ring = lathe(f"StationMarker_{n}_Ring", [(0.25, 0.0), (0.27, 0.0), (0.27, 0.01), (0.25, 0.01)], coll,
                 M["text_white"], loc=(loc[0], loc[1], 0.0), seg=48)
    d = Vector((loc[0], loc[1])) - Vector((0.0, -1.8))
    yaw = math.degrees(math.atan2(-d.x, d.y)) if d.length > 0.3 else 0.0
    num = text(f"StationMarker_{n}_Num", str(n), (loc[0], loc[1], 0.012), coll, M["text_white"], 0.22,
               rot=(0, 0, yaw), extrude=0.0015)
    return disc


# --------------------------------------------------------------------------- props (custom)
def candle(name, coll, loc, r=0.05, h=0.12, with_flame=True, flame_scale=1.0):
    root = empty(name, loc, coll)
    prof = [(0.0, 0.0), (r * 0.98, 0.0), (r, 0.004), (r, h - 0.006), (r * 0.97, h), (r * 0.8, h - 0.004),
            (r * 0.3, h - 0.007), (0.0, h - 0.0075)]
    body = lathe(f"{name}_Wax", prof, coll, M["wax"], seg=48)
    dish = lathe(f"{name}_Dish", [(0, 0), (r * 1.7, 0), (r * 1.85, 0.008), (r * 1.9, 0.018), (r * 1.82, 0.019),
                                  (r * 1.6, 0.007), (0, 0.006)], coll, M["ceramic"], seg=48)
    body.location.z = 0.006
    wick_bm = bmesh.new()
    wick_pts = [(0, 0, h - 0.01), (0.0005, 0, h + 0.002), (0.0018, 0, h + 0.009), (0.0035, 0, h + 0.014)]
    prev = None
    for i in range(len(wick_pts) - 1):
        a, b = Vector(wick_pts[i]), Vector(wick_pts[i + 1])
        rot = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.create_cone(wick_bm, cap_ends=True, segments=8, radius1=0.0011, radius2=0.001, depth=(b - a).length,
                              matrix=Matrix.Translation((a + b) / 2) @ rot)
    wick = mesh_obj(f"{name}_Wick", wick_bm, coll, M["wick"], True)
    wick.location.z = 0.006
    tip = sphere(f"{name}_WickEmber", 0.0012, (0.0035, 0, h + 0.006 + 0.014), coll, M["wick_glow"], seg=8, rings=6)
    for p in (body, dish, wick, tip):
        p.parent = root
    if with_flame:
        fl = flame_instance("Candle", (0.002, 0, h + 0.006 + 0.006), coll, flame_scale, name=f"{name}_Flame",
                            light=(WARM, 6.0, 0.02))
        fl.parent = root
        for ch in coll.objects:
            if ch.name == f"{name}_Flame_Glow":
                ch.parent = root
    return root


def glass_enclosure(name, coll, loc, size=(0.46, 0.36, 0.42), rot_z=0.0):
    sx, sy, sz = size
    root = empty(name, loc, coll, (0, 0, rot_z))
    parts = [box(f"{name}_Base", (sx + 0.08, sy + 0.08, 0.04), (0, 0, 0.02), coll, M["white_plastic"], bev=0.015),
             box(f"{name}_BaseGlow", (sx + 0.082, sy + 0.082, 0.006), (0, 0, 0.032), coll, M["neon_cyan"])]
    t = 0.006
    for i, (dims, pos) in enumerate([((sx, t, sz), (0, -sy / 2, sz / 2 + 0.04)), ((sx, t, sz), (0, sy / 2, sz / 2 + 0.04)),
                                     ((t, sy, sz), (-sx / 2, 0, sz / 2 + 0.04)), ((t, sy, sz), (sx / 2, 0, sz / 2 + 0.04)),
                                     ((sx, sy, t), (0, 0, sz + 0.04))]):
        parts.append(box(f"{name}_Pane{i}", dims, pos, coll, M["glass"], bev=0.002, seg=1))
    # edge frame
    for i, (dims, pos) in enumerate([((0.012, 0.012, sz), (sx / 2, sy / 2, sz / 2 + 0.04)),
                                     ((0.012, 0.012, sz), (-sx / 2, sy / 2, sz / 2 + 0.04)),
                                     ((0.012, 0.012, sz), (sx / 2, -sy / 2, sz / 2 + 0.04)),
                                     ((0.012, 0.012, sz), (-sx / 2, -sy / 2, sz / 2 + 0.04))]):
        parts.append(box(f"{name}_Edge{i}", dims, pos, coll, M["chrome"], bev=0.003))
    # vent slots in the lid (air in: oxygen supply cue)
    for i in range(5):
        parts.append(box(f"{name}_Vent{i}", (0.1, 0.008, 0.003), (0, -0.08 + i * 0.04, sz + 0.044), coll,
                         M["steel_dark"]))
    for p in parts:
        p.parent = root
    return root


def logs(name, coll, loc, count=3, rot_z=0.0, scale=1.0):
    root = empty(name, loc, coll, (0, 0, rot_z), )
    root.scale = (scale,) * 3
    specs = [((-0.04, 0, 0.03), 0.03, 0.2, 4), ((0.04, 0.01, 0.03), 0.028, 0.19, -6), ((0.0, 0.0, 0.08), 0.027, 0.21, 10)]
    for i, (pos, r, length, yaw) in enumerate(specs[:count]):
        bark = cyl(f"{name}_Log{i}", r, length, (0, 0, 0), coll, M["bark"], seg=14, caps=False)
        bm = bmesh.new()
        bm.from_mesh(bark.data)
        for v in bm.verts:
            v.co.x += random.uniform(-0.002, 0.002)
            v.co.y += random.uniform(-0.002, 0.002)
        bm.to_mesh(bark.data)
        bm.free()
        ends = [cyl(f"{name}_Log{i}_End{k}", r * 0.92, 0.003, (0, 0, z), coll, M["endgrain"], seg=14)
                for k, z in enumerate((-0.0015, length - 0.0015))]
        grp = empty(f"{name}_Log{i}_Grp", (0, 0, 0), coll)
        for p in [bark] + ends:
            p.parent = grp
        grp.location = (pos[0], pos[1] - length / 2 * 0, pos[2])
        grp.rotation_euler = (math.radians(90), 0, math.radians(yaw))
        grp.location = (pos[0] - 0, pos[1] + length / 2, pos[2])
        grp.parent = root
    return root


def goggles(name, coll, loc, rot_z=0.0):
    root = empty(name, loc, coll, (0, 0, rot_z))
    bm = bmesh.new()
    seg, rows, R, Hh = 24, 4, 0.085, 0.055
    grid = []
    for i in range(seg + 1):
        a = math.radians(-70 + 140 * i / seg)
        grid.append([bm.verts.new((R * math.sin(a), -R * math.cos(a) + R, 0.01 + Hh * j / rows
                                   - 0.008 * math.cos(a * 2) * (j in (0, rows)))) for j in range(rows + 1)])
    for i in range(seg):
        for j in range(rows):
            bm.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])
    lens = mesh_obj(f"{name}_Lens", bm, coll, M["glass"], True)
    sol = lens.modifiers.new("Solid", "SOLIDIFY")
    sol.thickness = 0.003
    lens.data.materials[0] = M["goggle_lens"]
    bands = []
    for zb in (0.008, 0.062):
        bm_b = bmesh.new()
        ring = []
        for i in range(seg + 1):
            a = math.radians(-72 + 144 * i / seg)
            ring.append((R * 1.01 * math.sin(a), -R * 1.01 * math.cos(a) + R))
        for i in range(seg):
            (x0, y0), (x1, y1) = ring[i], ring[i + 1]
            bm_b.faces.new([bm_b.verts.new((x0, y0, zb - 0.006)), bm_b.verts.new((x1, y1, zb - 0.006)),
                            bm_b.verts.new((x1, y1, zb + 0.006)), bm_b.verts.new((x0, y0, zb + 0.006))])
        bmesh.ops.remove_doubles(bm_b, verts=bm_b.verts, dist=1e-6)
        band = mesh_obj(f"{name}_Rim{len(bands)}", bm_b, coll, M["goggle_strap"], True)
        band.modifiers.new("Solid", "SOLIDIFY").thickness = 0.006
        bands.append(band)
    frame = bands[0]
    bands[1].parent = root
    # strap
    bm2 = bmesh.new()
    pts = []
    for i in range(25):
        a = math.radians(70 + 220 * i / 24)
        pts.append((R * 1.05 * math.sin(a), -R * 1.05 * math.cos(a) + R, 0.032))
    for i in range(len(pts) - 1):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        v = [bm2.verts.new(a + Vector((0, 0, -0.012))), bm2.verts.new(b + Vector((0, 0, -0.012))),
             bm2.verts.new(b + Vector((0, 0, 0.012))), bm2.verts.new(a + Vector((0, 0, 0.012)))]
        bm2.faces.new(v)
    bmesh.ops.remove_doubles(bm2, verts=bm2.verts, dist=1e-6)
    strap = mesh_obj(f"{name}_Strap", bm2, coll, M["goggle_strap"], True)
    strap.modifiers.new("Solid", "SOLIDIFY").thickness = 0.002
    for p in (lens, frame, strap):
        p.parent = root
    return root


def matchbox(name, coll, loc, rot_z=0.0):
    root = empty(name, loc, coll, (0, 0, rot_z))
    a = box(f"{name}_Sleeve", (0.1, 0.065, 0.022), (0, 0, 0.011), coll, M["matchbox"], bev=0.002)
    b = box(f"{name}_Label", (0.06, 0.04, 0.001), (0, 0, 0.0225), coll, M["matchbox_red"])
    c = box(f"{name}_Striker", (0.1, 0.001, 0.014), (0, -0.0328, 0.011), coll, M["bark"])
    for p in (a, b, c):
        p.parent = root
    return root


def utility_lighter(name, coll, loc, rot_z=0.0):
    root = empty(name, loc, coll, (0, 0, rot_z))
    body = box(f"{name}_Body", (0.12, 0.028, 0.03), (0, 0, 0.015), coll, M["lighter_red"], bev=0.01)
    trig = box(f"{name}_Trigger", (0.025, 0.01, 0.02), (-0.02, 0, -0.002), coll, M["black_plastic"], bev=0.003)
    wand = cyl(f"{name}_Wand", 0.006, 0.13, (0.06, 0, 0.018), coll, M["steel"], rot=(0, 90, 0), seg=12)
    cap = box(f"{name}_Grip", (0.04, 0.03, 0.032), (-0.045, 0, 0.016), coll, M["black_plastic"], bev=0.008)
    for p in (body, trig, wand, cap):
        p.parent = root
    return root


def spirit_lamp(name, coll, loc, flame=True):
    root = empty(name, loc, coll)
    bulb = lathe(f"{name}_Glass", [(0.0, 0.0), (0.05, 0.0), (0.07, 0.015), (0.075, 0.045), (0.065, 0.075),
                                    (0.03, 0.095), (0.02, 0.1), (0.02, 0.11)], coll, M["glass_lab"], seg=40)
    liquid = lathe(f"{name}_Liquid", [(0.0, 0.004), (0.048, 0.004), (0.066, 0.017), (0.07, 0.04), (0.0, 0.04)],
                   coll, M["liquid"], seg=40)
    collar = cyl(f"{name}_Collar", 0.024, 0.022, (0, 0, 0.098), coll, M["brass"], seg=24, bev=0.002)
    tube = cyl(f"{name}_WickTube", 0.008, 0.02, (0, 0, 0.12), coll, M["brass"], seg=16)
    wick = cyl(f"{name}_Wick", 0.006, 0.012, (0, 0, 0.138), coll, M["cotton"], seg=12, r2=0.004)
    inner_wick = cyl(f"{name}_WickInside", 0.004, 0.1, (0, 0, 0.005), coll, M["cotton"], seg=8)
    for p in (bulb, liquid, collar, tube, wick, inner_wick):
        p.parent = root
    if flame:
        f = flame_instance("Candle", (0, 0, 0.152), coll, 2.0, name=f"{name}_Flame", light=(WARM, 5.0, 0.02))
        f.parent = root
    return root


def test_tube_rack(name, coll, loc, rot_z=0.0):
    root = empty(name, loc, coll, (0, 0, rot_z))
    wood = M["cabinet"]
    parts = [box(f"{name}_Base", (0.42, 0.13, 0.025), (0, 0, 0.0125), coll, wood, bev=0.005),
             box(f"{name}_Shelf", (0.42, 0.13, 0.02), (0, 0, 0.13), coll, wood, bev=0.005),
             box(f"{name}_PostL", (0.025, 0.1, 0.2), (-0.2, 0, 0.1), coll, wood, bev=0.004),
             box(f"{name}_PostR", (0.025, 0.1, 0.2), (0.2, 0, 0.1), coll, wood, bev=0.004)]
    for i, (x, key) in enumerate(zip((-0.12, 0.0, 0.12), ("Gas", "Yellow", "Green"))):
        parts.append(lathe(f"{name}_Tube{i}", [(0.0, 0.02), (0.035, 0.022), (0.04, 0.03), (0.04, 0.3), (0.043, 0.305),
                                               (0.037, 0.305), (0.036, 0.3), (0.036, 0.03), (0.0, 0.025)], coll,
                           M["glass_lab"], loc=(x, 0, 0.0), seg=32))
        parts.append(cyl(f"{name}_Nozzle{i}", 0.017, 0.07, (x, 0, 0.025), coll, M["steel"], seg=20, r2=0.012, bev=0.002))
        parts.append(cyl(f"{name}_NozzleRing{i}", 0.02, 0.012, (x, 0, 0.06), coll, M["steel_dark"], seg=20, bev=0.002))
        fl = flame_instance(key, (x, 0, 0.096), coll, 1.6, name=f"{name}_Flame{i}",
                            light=((0.4, 0.55, 1) if key == "Gas" else (0.4, 1, 0.55) if key == "Green" else WARM, 3.0, 0.02))
        parts.append(fl)
    for p in parts:
        p.parent = root
    for o in coll.objects:
        if o.name.startswith(f"{name}_Flame") and o.name.endswith("_Glow"):
            o.parent = root
    return root


def globe(name, coll, loc):
    root = empty(name, loc, coll)
    base = cyl(f"{name}_Base", 0.08, 0.02, (0, 0, 0), coll, M["cabinet"], seg=32, bev=0.004)
    stem = cyl(f"{name}_Stem", 0.01, 0.12, (0, 0, 0.02), coll, M["brass"], seg=12)
    ball = sphere(f"{name}_Sea", 0.13, (0, 0, 0.27), coll, M["globe_sea"])
    for i in range(7):
        a, b = random.uniform(0, math.tau), random.uniform(-0.8, 0.9)
        p = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b))) * 0.127
        land = sphere(f"{name}_Land{i}", random.uniform(0.03, 0.06), p + Vector((0, 0, 0.27)), coll, M["globe_land"],
                      scale=(1, random.uniform(0.6, 1.3), 0.4), seg=12, rings=8)
        land.rotation_euler = p.to_track_quat("Z", "Y").to_euler()
        land.parent = root
    ring = lathe(f"{name}_Meridian", [(0.14, -0.006), (0.15, -0.006), (0.15, 0.006), (0.14, 0.006)], coll, M["brass"],
                 seg=48, angle=math.pi * 1.2, rot=(90, 0, 0), loc=(0, 0, 0.27))
    for p in (base, stem, ball, ring):
        p.parent = root
    root.rotation_euler = (0, math.radians(23), 0)
    return root


# --------------------------------------------------------------------------- display board (back wall)
def tri_bm(size, depth=0.04, round_r=0.0):
    """Equilateral triangle slab (point up) centred on its centroid, in XZ plane facing -Y."""
    bm = bmesh.new()
    h = size * math.sqrt(3) / 2
    pts = [(-size / 2, -h / 3), (size / 2, -h / 3), (0, 2 * h / 3)]
    front = [bm.verts.new((x, -depth / 2, z)) for x, z in pts]
    back = [bm.verts.new((x, depth / 2, z)) for x, z in pts]
    bm.faces.new(front[::-1])
    bm.faces.new(back)
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new([front[i], front[j], back[j], back[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def icon_flame(name, coll, loc, size, rot=(0, 0, 0)):
    """Flat flame icon for boards and tokens: orange outer flame with a yellow core, in the XZ plane."""
    root = empty(name, loc, coll, rot)
    for i, (mat, s_, dz, lean) in enumerate([(M["icon_orange"], 1.0, 0.0, 0.08), (M["icon_yellow"], 0.58, -0.17, 0.04)]):
        bm = bmesh.new()
        n = 24
        right, left = [], []
        for k in range(n + 1):
            t = k / n
            r = 0.36 * flame_profile(t, 0.33, 0.75) / 0.82
            off = lean * t * t
            right.append((r + off, (t - 0.42) + dz))
            left.append((-r + off, (t - 0.42) + dz))
        pts = right + left[::-1][1:-1]
        bm.faces.new([bm.verts.new((x * size * s_, -0.004 * (i + 1), z * size * s_)) for x, z in pts])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        obj = mesh_obj(f"{name}_{i}", bm, coll, mat)
        obj.parent = root
    return root


def display_board():
    coll = C_DRESS
    y = 4.5 - 0.06
    cx, cz, w, h = 0.0, 2.05, 4.8, 2.05
    box("Board_Panel", (w, 0.06, h), (cx, y, cz), coll, M["navy"], bev=0.03)
    for i, (dims, pos) in enumerate([((w, 0.02, 0.025), (cx, y - 0.035, cz + h / 2 - 0.02)),
                                     ((w, 0.02, 0.025), (cx, y - 0.035, cz - h / 2 + 0.02)),
                                     ((0.025, 0.02, h), (cx - w / 2 + 0.02, y - 0.035, cz)),
                                     ((0.025, 0.02, h), (cx + w / 2 - 0.02, y - 0.035, cz))]):
        box(f"Board_Frame{i}", dims, pos, coll, M["steel_dark"], bev=0.005)
    # title pill
    box("Board_TitlePill", (2.3, 0.04, 0.34), (0, y - 0.06, 3.3), coll, M["navy_panel"], bev=0.12, seg=6)
    lathe_outline = box("Board_TitleGlow", (2.36, 0.03, 0.4), (0, y - 0.045, 3.3), coll, M["neon_cyan"], bev=0.14, seg=6)
    text("Board_Title", "Combustion and Flame", (0.12, y - 0.085, 3.3), coll, M["text_white"], 0.2)
    icon_flame("Board_TitleIcon", coll, (-0.92, y - 0.09, 3.3), 0.24)
    # fire triangle (left)
    tx, tz, s = -1.55, 2.0, 0.42
    hgt = s * math.sqrt(3) / 2
    for nm, mat, off, label, sub in [("Heat", M["red"], (0, 2 * hgt / 3), "Heat", ""),
                                     ("Oxygen", M["blue"], (-s / 2, -hgt / 3), "Oxygen", "(Air)"),
                                     ("Fuel", M["yellow"], (s / 2, -hgt / 3), "Fuel", "")]:
        o = mesh_obj(f"Board_Tri_{nm}", tri_bm(s * 0.93, 0.03), coll, mat)
        place(o, (tx + off[0], y - 0.07, tz + off[1]))
        rim = mesh_obj(f"Board_Tri_{nm}_Rim", tri_bm(s * 0.99, 0.02), coll, M["token_rim"])
        place(rim, (tx + off[0], y - 0.06, tz + off[1]))
        text(f"Board_Tri_{nm}_Label", label, (tx + off[0], y - 0.09, tz + off[1] - (0.06 if nm == "Heat" else 0.0)), coll, M["text_white"], 0.075)
        if sub:
            text(f"Board_Tri_{nm}_Sub", sub, (tx + off[0], y - 0.09, tz + off[1] - 0.065), coll, M["text_white"], 0.045)
    icon_flame("Board_Tri_HeatIcon", coll, (tx, y - 0.09, tz + 2 * hgt / 3 + 0.07), 0.09)
    icon_flame("Board_Tri_CentreIcon", coll, (tx, y - 0.08, tz + 0.02), 0.11)
    text("Board_Tri_Caption", "Fire Triangle", (tx, y - 0.08, tz - hgt / 3 - 0.36), coll, M["text_white"], 0.1)
    # equation panel (centre)
    box("Board_EqPanel", (1.55, 0.03, 0.95), (0.25, y - 0.06, 2.1), coll, M["navy_panel"], bev=0.04, seg=4)
    box("Board_EqGlow", (1.59, 0.02, 0.99), (0.25, y - 0.05, 2.1), coll, M["neon_cyan"], bev=0.05, seg=4)
    text("Board_Eq_Title", "Combustion", (0.25, y - 0.09, 2.45), coll, M["text_white"], 0.11)
    logs("Board_Eq_Logs", coll, (-0.25, y - 0.12, 2.0), 3, 90, 0.9)
    text("Board_Eq_Plus", "+", (0.0, y - 0.09, 2.08), coll, M["text_white"], 0.12)
    cyl("Board_Eq_O2Disc", 0.1, 0.02, (0.22, y - 0.08, 2.08), coll, M["blue"], rot=(90, 0, 0), seg=40)
    text("Board_Eq_O2", "O₂", (0.22, y - 0.115, 2.08), coll, M["text_white"], 0.09)
    text("Board_Eq_Arrow", "→", (0.45, y - 0.09, 2.08), coll, M["text_white"], 0.14)
    icon_flame("Board_Eq_Flame", coll, (0.72, y - 0.09, 2.1), 0.2)
    text("Board_Eq_Caption", "Fuel  +  Oxygen  →  Heat + Light", (0.25, y - 0.09, 1.78), coll, M["text_white"], 0.07)
    # flame zone legend (right); the real 3D zone model sits on its own station, this is a board graphic
    fx = 1.72
    icon_flame("Board_ZoneFlame", coll, (fx, y - 0.09, 2.05), 0.62)
    for i, (label, sub, z) in enumerate([("Outer Zone", "(hottest)", 2.55), ("Middle Zone", "(bright yellow)", 2.1),
                                         ("Inner Zone", "(least hot)", 1.65)]):
        box(f"Board_ZoneTag{i}", (0.6, 0.02, 0.22), (fx + 0.62, y - 0.07, z), coll, M["navy_panel"], bev=0.03, seg=3)
        box(f"Board_ZoneTagGlow{i}", (0.62, 0.015, 0.24), (fx + 0.62, y - 0.06, z), coll, M["neon_cyan"], bev=0.035, seg=3)
        text(f"Board_ZoneTag{i}_Label", label, (fx + 0.62, y - 0.085, z + 0.035), coll, M["text_white"], 0.065)
        text(f"Board_ZoneTag{i}_Sub", sub, (fx + 0.62, y - 0.085, z - 0.045), coll, M["text_white"], 0.048)
        box(f"Board_ZoneLeader{i}", (0.18, 0.01, 0.008), (fx + 0.23, y - 0.08, z), coll, M["text_white"])


def back_wall_shelving(chem):
    coll = C_DRESS
    y = 4.5 - 0.17
    for side in (-1, 1):
        x0 = side * 4.15
        for k, z in enumerate((1.25, 1.75, 2.25, 2.75)):
            box(f"WallShelf_{side}_{k}", (2.6, 0.3, 0.035), (x0, y, z), coll, M["cabinet"], bev=0.004)
        for k, dx in enumerate((-1.25, 0, 1.25)):
            box(f"WallShelf_{side}_Upright{k}", (0.035, 0.3, 1.65), (x0 + dx, y, 2.0), coll, M["cabinet"], bev=0.004)
    # chemistry set: keep each bottle with its cork / lid / dropper, spread groups over the shelves
    groups = {}
    for piece in chem.children:
        base = piece.name
        for suffix in ("_cork", "_lid", "_dropper", "_stopper", "_cap"):
            if suffix in base:
                base = base.split(suffix)[0]
        groups.setdefault(base, []).append(piece)
    slots = []
    for side in (-1, 1):
        for z in (1.27, 1.77, 2.27):
            for dx in (-1.1, -0.85, -0.6, -0.35, 0.2, 0.45, 0.7, 0.95):
                slots.append((side * 4.15 + dx + random.uniform(-0.04, 0.04), y - 0.03, z))
    random.shuffle(slots)
    for (base, members), slot in zip(sorted(groups.items()), slots):
        anchor = next((m for m in members if m.name == base), members[0])
        origin = anchor.matrix_world.translation.copy()
        for m in members:
            mw = m.matrix_world.copy()
            m.parent = None
            m.matrix_world = mw
            m.location = Vector(slot) + (mw.translation - origin) + Vector((0, 0, 0.009 - origin.z * 0))
            m.location.z = slot[2] + 0.009 + (mw.translation.z - origin.z) - min(0.0, origin.z)
    # colourful custom glassware (flasks, reagent bottles) to fill the shelves like the reference
    shapes = {
        "Erlenmeyer": [(0.0, 0.0), (0.05, 0.0), (0.052, 0.006), (0.02, 0.1), (0.016, 0.14), (0.018, 0.145)],
        "RoundFlask": [(0.0, 0.0), (0.03, 0.004), (0.05, 0.035), (0.045, 0.07), (0.015, 0.095), (0.013, 0.16),
                       (0.016, 0.165)],
        "Reagent": [(0.0, 0.0), (0.035, 0.0), (0.037, 0.005), (0.037, 0.1), (0.02, 0.12), (0.015, 0.135)],
    }
    liquids = ["bottle_a", "bottle_b", "bottle_c", "bottle_d"]
    k = 0
    for side in (-1, 1):
        for z in (1.27, 1.77, 2.27, 2.77):
            for dx in (-0.72, 0.07, 0.82):
                if z == 2.77 and dx != 0.07:
                    continue
                kind = list(shapes)[k % 3]
                prof = shapes[kind]
                x0 = side * 4.15 + dx + random.uniform(-0.06, 0.06)
                lathe(f"Shelf_{kind}{k}", prof, coll, M["glass_lab"], loc=(x0, y - 0.04, z + 0.018), seg=24)
                fill = [(0.0, 0.004)] + [(r * 0.9, max(zz, 0.004)) for r, zz in prof[1:] if zz < 0.07] + [(0.0, 0.06)]
                lathe(f"Shelf_{kind}{k}_Liquid", fill, coll, M[liquids[k % 4]], loc=(x0, y - 0.04, z + 0.018), seg=24)
                k += 1


def build_set_dressing():
    coll = C_DRESS
    display_board()
    chem = import_model("chemistry_set", coll, (0, 0, 0), name="PH_ChemistrySet")
    back_wall_shelving(chem)
    books = import_model("book_encyclopedia_set_01", coll, (-5.0, 4.32, 2.77), rot_z=math.radians(180))
    duplicate(books, coll, (3.3, 4.32, 2.77), math.radians(180), name="PH_Books_R")
    duplicate(books, coll, (4.6, 4.32, 1.77), math.radians(180), name="PH_Books_R2")
    import_model("vintage_microscope", coll, (-3.2, 4.3, 2.27), rot_z=math.radians(200))
    globe("Globe", coll, (-3.0, 4.28, 2.77))
    import_model("potted_plant_02", coll, (-5.4, 3.9, 0.0), rot_z=0.6)
    import_model("potted_plant_01", coll, (5.45, 3.95, 0.0), rot_z=2.0)
    import_model("potted_plant_02", coll, (-5.6, -0.0, 0.97), rot_z=1.2, scale=0.45, name="PH_Plant_Sill")
    clock = import_model("wall_clock", coll, (5.98, 0.6, 2.75), rot_z=math.radians(-90))
    import_model("wooden_display_shelves_01", coll, (5.78, 3.0, 0.0), rot_z=math.radians(0))
    import_model("painted_wooden_shelves", coll, (-5.74, 3.4, 0.0), rot_z=math.radians(-90))
    duplicate(books, coll, (-4.3, 4.32, 1.27), math.radians(180), name="PH_Books_L2")
    duplicate(books, coll, (4.9, 4.32, 2.27), math.radians(180), name="PH_Books_R3")
    for i, (x, y) in enumerate(((-4.6, -0.9), (4.6, -0.4))):
        import_model("metal_stool_02", coll, (x, y, 0.0), rot_z=random.uniform(0, 3), name=f"PH_Stool_{i}")
    # pin board with paper notes on right wall
    box("PinBoard", (0.03, 1.4, 0.9), (5.98, -0.9, 1.75), coll, M["pin_board"], bev=0.01)
    for i in range(6):
        box(f"PinBoard_Note{i}", (0.005, random.uniform(0.18, 0.28), random.uniform(0.2, 0.3)),
            (5.96, -1.4 + (i % 3) * 0.48, 1.95 - (i // 3) * 0.4), coll, M["paper"],
            rot=(random.uniform(-6, 6), 0, 0))


# --------------------------------------------------------------------------- stations
def station1():
    """Hero bench (Board B composition): protected candle, test-tube burners, spirit lamp, goggles."""
    coll = C_ST[0]
    lab_bench("S1_HeroBench", coll, (0, 1.6, 0), 4.6, 0.95)
    top = 0.92
    glass_enclosure("S1_Enclosure", coll, (-0.35, 1.55, top), (0.44, 0.36, 0.4))
    candle("S1_Candle", coll, (-0.35, 1.55, top + 0.04), flame_scale=3.0)
    test_tube_rack("S1_TubeRack", coll, (0.55, 1.75, top))
    spirit_lamp("S1_SpiritLamp", coll, (1.3, 1.5, top))
    goggles("S1_Goggles", coll, (-1.0, 1.32, top + 0.005), rot_z=-15)
    utility_lighter("S1_Lighter", coll, (0.3, 1.25, top), rot_z=12)
    matchbox("S1_Matchbox", coll, (0.85, 1.25, top), rot_z=-8)
    logs("S1_WoodSample", coll, (-1.75, 1.75, top), 3, 25, 0.9)
    import_model("magnifying_glass_01", coll, (1.75, 1.75, top), rot_z=math.radians(30), name="PH_S1_Magnifier")\
        .rotation_euler = (math.radians(-80), 0, math.radians(30))
    ext = import_model("korean_fire_extinguisher_01", coll, (-2.55, 1.35, 0.0), rot_z=math.radians(160),
                       name="PH_S1_Extinguisher")
    # air indicators (small arrows of air flowing in through vents) - XR overlay targets
    for i in range(3):
        arrow = cyl(f"S1_AirArrow{i}", 0.006, 0.08, (-0.47 + i * 0.12, 1.55, top + 0.62), coll, M["neon_cyan"],
                    rot=(180, 0, 0), seg=10)
        tip = cyl(f"S1_AirArrow{i}_Tip", 0.016, 0.03, (-0.47 + i * 0.12, 1.55, top + 0.54), coll, M["neon_cyan"],
                  rot=(180, 0, 0), seg=12, r2=0.0)
        for o in (arrow, tip):  # XR overlay: revealed by the activity, hidden in stills
            o.hide_render = True
    station_marker(1, (0, 0.6), coll)


def station2():
    """Freestanding fire triangle with three removable tokens and a centre flame."""
    coll = C_ST[1]
    loc, yaw = Vector((-2.7, -0.2, 0)), 35
    root = empty("S2_FireTriangle", loc, coll, (0, 0, yaw))
    ped = pedestal("S2_Pedestal", coll, (0, 0, 0), size=(1.2, 0.5, 0.75))
    ped.parent = root
    s = 0.5  # token edge
    hgt = s * math.sqrt(3) / 2
    big = 2 * s
    big_h = big * math.sqrt(3) / 2
    cz = 0.78 + 0.09 + big_h / 3 - 0.03  # top token centre stays below 1.5 m (seated reach)
    # frame: outer triangle rim + back plate
    frame = mesh_obj("S2_Frame_Back", tri_bm(big * 1.12, 0.03), coll, M["navy"])
    place(frame, (0, 0.06, cz))
    frame.parent = root
    rim = mesh_obj("S2_Frame_Rim", tri_bm(big * 1.17, 0.02), coll, M["neon_cyan"])
    place(rim, (0, 0.075, cz))
    rim.parent = root
    post = box("S2_Frame_Post", (0.12, 0.06, 0.2), (0, 0.06, 0.82), coll, M["steel"], bev=0.01)
    post.parent = root
    base_bar = box("S2_Frame_Foot", (1.1, 0.12, 0.04), (0, 0.06, 0.8), coll, M["steel"], bev=0.01)
    base_bar.parent = root
    tokens = [("Heat", M["red"], (0, 2 * hgt / 3 * 1.0 + 0.0)), ("Oxygen", M["blue"], (-s / 2, -hgt / 3)),
              ("Fuel", M["yellow"], (s / 2, -hgt / 3))]
    for nm, mat, (ox, oz) in tokens:
        # token centroids for a 2-level Sierpinski arrangement inside the big triangle
        tok_root = empty(f"S2_Token_{nm}", (ox * 1.0, -0.02, cz + oz * 1.0 - 0.0), coll)
        tok_root.parent = root
        body = mesh_obj(f"S2_Token_{nm}_Body", tri_bm(s * 0.92, 0.07), coll, mat)
        bevel(body, 0.02, 3)
        body.parent = tok_root
        edge = mesh_obj(f"S2_Token_{nm}_Edge", tri_bm(s * 0.97, 0.05), coll, M["token_rim"])
        bevel(edge, 0.02, 3)
        place(edge, (0, 0.01, 0))
        edge.parent = tok_root
        lbl = text(f"S2_Token_{nm}_Label", nm, (0, -0.04, -0.07), coll, M["text_white"], 0.07, extrude=0.004)
        lbl.parent = tok_root
    # token icons
    heat_icon = icon_flame("S2_Token_Heat_Icon", coll, (0, -0.045, 0.05), 0.12)
    heat_icon.parent = [o for o in coll.objects if o.name == "S2_Token_Heat"][0]
    oxy = [o for o in coll.objects if o.name == "S2_Token_Oxygen"][0]
    disc = cyl("S2_Token_Oxygen_O2Disc", 0.055, 0.02, (0, -0.04, 0.05), coll, M["white_matte"], rot=(90, 0, 0), seg=32)
    disc.parent = oxy
    o2 = text("S2_Token_Oxygen_O2", "O₂", (0, -0.066, 0.045), coll, M["blue"], 0.065, extrude=0.003)
    o2.parent = oxy
    fuel = [o for o in coll.objects if o.name == "S2_Token_Fuel"][0]
    lg = logs("S2_Token_Fuel_Logs", coll, (0, -0.06, 0.02), 3, 90, 0.55)
    lg.parent = fuel
    # centre flame (inverted triangle hole)
    hole = mesh_obj("S2_CentreWell", tri_bm(s * 0.9, 0.02), coll, M["steel_dark"])
    place(hole, (0, 0.0, cz - hgt / 3 + hgt / 3 * 0 - 0.0), (0, 180, 0))
    hole.location.z = cz - hgt / 3 + hgt * 2 / 3 - hgt / 3
    hole.parent = root
    holder = cyl("S2_CentreFlameCup", 0.025, 0.02, (0, -0.03, cz - hgt / 3 - 0.06), coll, M["brass"], seg=24)
    holder.parent = root
    cf = flame_instance("Candle", (0, -0.03, cz - hgt / 3 - 0.04), coll, 3.2, name="S2_CentreFlame",
                        light=(WARM, 12.0, 0.03))
    cf.parent = root
    for o in coll.objects:
        if o.name == "S2_CentreFlame_Glow":
            o.parent = root
    # reset button on pedestal
    btn = cyl("S2_ResetButton", 0.05, 0.02, (0.42, -0.12, 0.78), coll, M["neon_purple"], seg=32, bev=0.004)
    btn.parent = root
    # ledge where removed tokens rest (XR: tokens snap here when pulled out of the frame)
    tray = box("S2_TokenTray", (1.1, 0.16, 0.03), (0, -0.21, 0.79), coll, M["navy_panel"], bev=0.01)
    tray.parent = root
    station_marker(2, (-2.0, -1.0), coll)


def station3():
    """Magnified candle-flame cutaway with three labelled zones and a big lens."""
    coll = C_ST[2]
    root = empty("S3_FlameZones", (2.75, -0.15, 0), coll, (0, 0, -35))
    ped = pedestal("S3_Pedestal", coll, (0, 0, 0), size=(0.8, 0.6, 0.85))
    ped.parent = root
    backdrop = box("S3_Backdrop", (1.25, 0.04, 1.25), (0, 0.32, 1.55), coll, M["navy_dark"], bev=0.03)
    backdrop.parent = root
    glow = box("S3_BackdropGlow", (1.29, 0.03, 1.29), (0, 0.335, 1.55), coll, M["neon_cyan"], bev=0.035)
    glow.parent = root
    # giant candle top + wick (magnified x12)
    k = 12.0
    top = 0.88
    cand = lathe("S3_CandleTop", [(0, 0), (0.24, 0), (0.24, 0.12), (0.23, 0.13), (0.15, 0.125), (0.05, 0.118), (0, 0.117)],
                 coll, M["wax"], seg=64, loc=(0, 0, top))
    cand.parent = root
    wick = cyl("S3_Wick", 0.012, 0.15, (0, 0, top + 0.11), coll, M["wick"], seg=16, r2=0.009)
    wick.parent = root
    ember = sphere("S3_WickTip", 0.011, (0, 0, top + 0.26), coll, M["wick_glow"], seg=12, rings=8)
    ember.parent = root
    z0 = top + 0.2
    cap_outer = principled("M_Cutaway_Outer_Cap", 0x2a5cff, 0.6, emit=0x2a5cff, emit_strength=1.4, alpha=0.8)
    cap_lum = principled("M_Cutaway_Luminous_Cap", 0xffc000, 0.5, emit=0xffc400, emit_strength=3.0)
    cap_inner = principled("M_Cutaway_Inner_Cap", 0x1c1830, 0.7, emit=0x231c3c, emit_strength=0.4)
    zones = [("Outer", 0.6, 0.165, z0 - 0.05, M_FL_OUTER, cap_outer, 0.0, 0.30),
             ("Luminous", 0.52, 0.13, z0 + 0.0, M_FL_LUM, cap_lum, 0.004, 0.36),
             ("InnerDark", 0.2, 0.06, z0 - 0.02, M_FL_INNER, cap_inner, 0.008, 0.45)]
    for zname, h, r, zz, mat, capm, off, peak in zones:
        # scale the zone material ranges to the magnified flame
        shell = flame_shell(f"S3_Zone_{zname}", coll, mat, h, r, zz, seg=40, rings=36, peak=peak, cut=True,
                            cap_mat=capm, cap_offset=off)
        shell.parent = root
        add_flicker(shell, 0.25, seed=3, speed=0.6)  # gentle: zones must stay stable and readable
    # magnified-material copies need a taller colour range; reuse via object-space by scaling node ranges
    for zname, mat in (("Outer", M_FL_OUTER), ("Luminous", M_FL_LUM), ("InnerDark", M_FL_INNER)):
        obj = bpy.data.objects[f"S3_Zone_{zname}"]
        big = mat.copy()
        big.name = mat.name + "_Magnified"
        rng = [n for n in big.node_tree.nodes if n.type == "MAP_RANGE"][0]
        rng.inputs["From Min"].default_value = z0 - 0.05
        rng.inputs["From Max"].default_value = z0 + (0.6 if zname != "InnerDark" else 0.2)
        if zname == "Outer":
            [n for n in big.node_tree.nodes if n.type == "LAYER_WEIGHT"][0].inputs["Blend"].default_value = 0.5
        obj.data.materials[0] = big
    # callouts: plate + leader line from each zone to the side
    def zone_r(zone, at):
        _, h, r, zz, _, _, _, peak = zone
        norm = max(flame_profile(i / 200, peak, 0.55) for i in range(201))
        return r * flame_profile((at - zz) / h, peak, 0.55) / norm
    zo, zl, zi = zones
    at_o, at_l, at_i = z0 + 0.4, z0 + 0.24, z0 + 0.07
    labels = [("Outer Zone", "non-luminous • more oxygen • generally hottest",
               ((zone_r(zo, at_o) + zone_r(zl, at_o)) / 2, at_o), 0x5c86ff),
              ("Middle Zone", "luminous yellow • glowing soot", (0.55 * zone_r(zl, at_l), at_l), 0xffc23a),
              ("Inner Zone", "dark • unburnt wax vapour • coolest", (0.35 * zone_r(zi, at_i), at_i), 0xb9a6ff)]
    for i, (title, sub, (px, pz), col) in enumerate(labels):
        lx, lz = 0.36, 1.92 - i * 0.27
        lm = principled(f"M_Callout_{i}", col, 0.4, emit=col, emit_strength=2.5)
        plate = box(f"S3_Label{i}_Plate", (0.5, 0.015, 0.17), (lx + 0.2, 0.25, lz), coll, M["navy_panel"], bev=0.02)
        edge = box(f"S3_Label{i}_Edge", (0.51, 0.01, 0.18), (lx + 0.2, 0.26, lz), coll, lm, bev=0.025)
        t1 = text(f"S3_Label{i}_Title", title, (lx + 0.2, 0.238, lz + 0.03), coll, M["text_white"], 0.05)
        t2 = text(f"S3_Label{i}_Sub", sub, (lx + 0.2, 0.238, lz - 0.035), coll, M["text_white"], 0.024)
        # leader: thin box from zone point to plate
        a, b = Vector((px, -0.012, pz)), Vector((lx - 0.05, 0.24, lz))
        mid, length = (a + b) / 2, (b - a).length
        leader = box(f"S3_Label{i}_Leader", (length, 0.006, 0.006), mid, coll, lm)
        leader.rotation_euler = (b - a).to_track_quat("X", "Z").to_euler()
        dot = sphere(f"S3_Label{i}_Dot", 0.012, a, coll, lm, seg=12, rings=8)
        for p in (plate, edge, t1, t2, leader, dot):
            p.parent = root
    lens = import_model("magnifying_glass_01", coll, (-0.45, -0.25, 1.2), name="PH_S3_Lens", scale=3.0)
    lens.rotation_euler = (math.radians(0), math.radians(-25), math.radians(-10))
    lens.parent = root
    station_marker(3, (2.0, -1.0), coll)


def enclosure_cylinder(name, coll, loc):
    root = empty(name, loc, coll)
    parts = [cyl(f"{name}_Base", 0.17, 0.05, (0, 0, 0), coll, M["steel"], seg=48, bev=0.008),
             cyl(f"{name}_BaseGlow", 0.172, 0.008, (0, 0, 0.042), coll, M["neon_cyan"], seg=48),
             lathe(f"{name}_Glass", [(0.14, 0.05), (0.14, 0.5), (0.135, 0.5), (0.135, 0.055)], coll, M["glass"],
                   loc=(0, 0, 0), seg=48),
             cyl(f"{name}_Lid", 0.15, 0.02, (0, 0, 0.5), coll, M["steel"], seg=48, bev=0.005)]
    for p in parts:
        p.parent = root
    return root


def station4():
    """Complete vs incomplete: two sealed cylindrical displays with burners on the left wall bench."""
    coll = C_ST[3]
    lab_bench("S4_SideBench", coll, (-5.4, -2.4, 0), 2.6, 0.8, rot_z=-90)
    top = 0.92
    burner = None
    for i, (y, key, title, ok) in enumerate([(-1.75, "Gas", "Air holes open", True),
                                              (-3.05, "Sooty", "Air holes nearly closed", False)]):
        enc = enclosure_cylinder(f"S4_Display{i}", coll, (-5.4, y, top))
        if burner is None:
            burner = import_model("bunsen_burner", coll, (-5.4, y, top + 0.05), scale=1.15, name="PH_S4_BurnerA")
        else:
            duplicate(burner, coll, (-5.4, y, top + 0.05), name="PH_S4_BurnerB")
        flame_instance(key, (-5.4, y, top + 0.05 + 0.2), coll, 2.4 if key == "Gas" else 1.5, name=f"S4_Flame{i}",
                       light=((0.4, 0.55, 1.0) if key == "Gas" else WARM, 18.0, 0.03))
        # air-hole collar indicator: open (cyan) vs nearly closed (amber)
        cyl(f"S4_AirCollar{i}", 0.033, 0.03, (-5.4, y, top + 0.08), coll, M["neon_cyan"] if ok else M["yellow"],
            seg=24)
        # header sign: describes the air supply only, in one neutral colour, so it never answers
        # "which display shows more complete combustion?"
        sign_mat = principled(f"M_S4_Sign{i}", 0x2f6fd0, 0.4, emit=0x2f6fd0, emit_strength=1.6)
        box(f"S4_Sign{i}", (0.03, 0.56, 0.12), (-5.4, y, top + 0.62), coll, sign_mat, bev=0.02)
        text(f"S4_Sign{i}_Text", title, (-5.383, y, top + 0.62), coll, M["text_white"], 0.042, rot=(90, 0, 90))
        cyl(f"S4_SignPost{i}", 0.01, 0.06, (-5.4, y, top + 0.52), coll, M["steel"], seg=8)
    # soot wisps above the incomplete flame (inside the sealed display only)
    for k in range(6):
        sphere(f"S4_Soot{k}", 0.008 + k * 0.003, (-5.4 + random.uniform(-0.02, 0.02), -3.05 + random.uniform(-0.02, 0.02),
               top + 0.43 + k * 0.01), coll, M["soot"], seg=12, rings=8)
    box("S4_SootFilm", (0.12, 0.12, 0.004), (-5.4, -3.05, top + 0.495), coll, M["soot"])
    # product cards (reveal targets)
    for i, (y, lines, col) in enumerate([(-1.75, "CO₂ + H₂O", 0x18b46a), (-3.05, "CO and/or soot", 0xd8342c)]):
        card = principled(f"M_S4_Card{i}", 0xfafafa, 0.6)
        box(f"S4_Card{i}", (0.22, 0.32, 0.008), (-5.05, y, top + 0.004), coll, card, rot=(0, 0, 0), bev=0.004)
        text(f"S4_Card{i}_Text", lines, (-5.05, y, top + 0.01), coll, principled(f"M_S4_CardText{i}", col, 0.5),
             0.04, rot=(0, 0, 90))
    # CO warning triangle
    warn = principled("M_Warning_Amber", 0xf5b400, 0.5, emit=0xf5b400, emit_strength=0.8)
    w = mesh_obj("S4_COWarning", tri_bm(0.2, 0.02), coll, warn)
    place(w, (-5.75, -2.4, top + 1.2), (0, 0, -90))
    text("S4_COWarning_Mark", "!", (-5.73, -2.4, top + 1.18), coll, M["text_dark"], 0.11, rot=(90, 0, 90))
    station_marker(4, (-3.6, -2.4), coll)


def gas_stove(name, coll, loc):
    root = empty(name, loc, coll)
    parts = [box(f"{name}_Body", (0.5, 0.32, 0.07), (0, 0, 0.035), coll, M["steel"], bev=0.01),
             box(f"{name}_Top", (0.5, 0.32, 0.008), (0, 0, 0.074), coll, M["stove_glass"], bev=0.004)]
    for i, x in enumerate((-0.12, 0.12)):
        parts.append(cyl(f"{name}_BurnerCap{i}", 0.045, 0.02, (x, 0.02, 0.078), coll, M["cast_iron"], seg=32, bev=0.003))
        parts.append(cyl(f"{name}_BurnerCrown{i}", 0.032, 0.012, (x, 0.02, 0.098), coll, M["brass"], seg=32))
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            arm = box(f"{name}_Grate{i}_{k}", (0.12, 0.012, 0.012), (x + 0.05 * math.cos(a), 0.02 + 0.05 * math.sin(a), 0.11),
                      coll, M["cast_iron"], rot=(0, 0, math.degrees(a)), bev=0.003)
            parts.append(arm)
        parts.append(cyl(f"{name}_Knob{i}", 0.018, 0.02, (x, -0.165, 0.035), coll, M["black_plastic"], rot=(90, 0, 0),
                         seg=20, bev=0.003))
    # ring of small blue flame tongues on the left burner
    for k in range(14):
        a = k / 14 * math.tau
        parts.append(flame_instance("Gas", (-0.12 + 0.034 * math.cos(a), 0.02 + 0.034 * math.sin(a), 0.105), coll, 0.35,
                                    rot_z=math.degrees(a), name=f"{name}_Tongue{k}"))
    pan = lathe(f"{name}_Pan", [(0, 0.0), (0.075, 0.0), (0.08, 0.005), (0.082, 0.05), (0.077, 0.05), (0.075, 0.006), (0, 0.006)],
                coll, M["steel_dark"], loc=(0.12, 0.02, 0.118), seg=40)
    parts.append(pan)
    for p in parts:
        p.parent = root
    return root


def engine_cutaway(name, coll, loc):
    root = empty(name, loc, coll)
    parts = [box(f"{name}_Block", (0.36, 0.16, 0.16), (0, 0.04, 0.1), coll, M["engine_block"], bev=0.01),
             box(f"{name}_Head", (0.38, 0.18, 0.05), (0, 0.03, 0.205), coll, M["engine_block"], bev=0.008),
             box(f"{name}_Cover", (0.36, 0.16, 0.03), (0, 0.03, 0.245), coll, M["engine_red"], bev=0.01),
             box(f"{name}_OilPan", (0.34, 0.15, 0.04), (0, 0.04, 0.0), coll, M["steel_dark"], bev=0.01),
             box(f"{name}_CutFace", (0.34, 0.004, 0.15), (0, -0.041, 0.1), coll, M["engine_red"])]
    for i in range(4):
        x = -0.12 + i * 0.08
        parts.append(cyl(f"{name}_Bore{i}", 0.03, 0.12, (x, -0.04, 0.06), coll, M["steel_dark"], seg=24))
        z = 0.12 if i % 2 == 0 else 0.09
        parts.append(cyl(f"{name}_Piston{i}", 0.028, 0.035, (x, -0.044, z - 0.035), coll, M["chrome"], seg=24, bev=0.003))
        parts.append(box(f"{name}_Rod{i}", (0.012, 0.01, 0.08), (x, -0.046, z - 0.07), coll, M["steel"]))
        parts.append(cyl(f"{name}_Plug{i}", 0.006, 0.05, (x, 0.0, 0.26), coll, M["white_plastic"], seg=10))
        if i == 0:  # combustion moment: glowing charge above one piston
            parts.append(sphere(f"{name}_Combustion{i}", 0.025, (x, -0.045, 0.165), coll, M["screen_glow"],
                                scale=(1, 0.4, 0.6), seg=16, rings=8))
    parts.append(cyl(f"{name}_Crank", 0.012, 0.36, (-0.18, -0.046, 0.025), coll, M["steel"], rot=(0, 90, 0), seg=16))
    parts.append(cyl(f"{name}_Flywheel", 0.07, 0.02, (0.19, 0.04, 0.08), coll, M["steel_dark"], rot=(0, 90, 0), seg=40))
    for p in parts:
        p.parent = root
    return root


def boiler(name, coll, loc):
    root = empty(name, loc, coll)
    parts = [box(f"{name}_Wall", (0.5, 0.03, 0.45), (0, 0.13, 0.225), coll, M["white_matte"], bev=0.004),
             box(f"{name}_Unit", (0.2, 0.14, 0.28), (-0.1, 0.05, 0.26), coll, M["white_plastic"], bev=0.015),
             box(f"{name}_Window", (0.1, 0.005, 0.05), (-0.1, -0.022, 0.21), coll, M["glass"]),
             box(f"{name}_Panel", (0.14, 0.006, 0.04), (-0.1, -0.022, 0.32), coll, M["black_plastic"], bev=0.003)]
    for k in range(6):
        parts.append(flame_instance("Gas", (-0.135 + k * 0.014, 0.0, 0.19), coll, 0.25, name=f"{name}_BurnerTongue{k}"))
    # radiator with fins + copper pipes
    for k in range(9):
        parts.append(box(f"{name}_RadFin{k}", (0.016, 0.05, 0.18), (0.08 + k * 0.022, 0.08, 0.15), coll, M["white_matte"],
                         bev=0.006))
    parts.append(cyl(f"{name}_PipeA", 0.008, 0.24, (-0.13, 0.08, 0.02), coll, M["copper"], seg=12))
    parts.append(cyl(f"{name}_PipeB", 0.008, 0.25, (-0.06, 0.08, 0.035), coll, M["copper"], rot=(0, 90, 0), seg=12))
    parts.append(box(f"{name}_Base", (0.5, 0.3, 0.02), (0, 0.02, 0.01), coll, M["floor"]))
    for p in parts:
        p.parent = root
    return root


def power_station(name, coll, loc):
    root = empty(name, loc, coll)
    parts = [box(f"{name}_Ground", (0.5, 0.36, 0.02), (0, 0, 0.01), coll, M["grass"], bev=0.004),
             box(f"{name}_Hall", (0.18, 0.12, 0.09), (-0.06, 0.05, 0.065), coll, M["concrete"], bev=0.004),
             box(f"{name}_HallRoof", (0.19, 0.13, 0.01), (-0.06, 0.05, 0.115), coll, M["steel_dark"])]
    prof = [(0.07, 0.02), (0.055, 0.08), (0.047, 0.15), (0.05, 0.2), (0.046, 0.2), (0.043, 0.15), (0.051, 0.08),
            (0.066, 0.02)]
    for i, (x, y) in enumerate(((0.12, 0.08), (0.16, -0.06))):
        parts.append(lathe(f"{name}_CoolingTower{i}", prof, coll, M["concrete"], loc=(x, y, 0), seg=36))
        for k in range(3):
            parts.append(sphere(f"{name}_Steam{i}_{k}", 0.035 + k * 0.012, (x + k * 0.01, y, 0.23 + k * 0.035), coll,
                                M["steam"], seg=12, rings=8))
    parts.append(cyl(f"{name}_Chimney", 0.012, 0.28, (-0.15, 0.1, 0.02), coll, M["concrete"], seg=16, r2=0.009))
    for k in range(2):
        parts.append(cyl(f"{name}_ChimneyBand{k}", 0.0125, 0.02, (-0.15, 0.1, 0.24 + k * 0.03), coll,
                         M["chimney_band"], seg=16))
    # pylons + wires
    for k, x in enumerate((-0.2, 0.0, 0.2)):
        parts.append(cyl(f"{name}_Pylon{k}", 0.004, 0.14, (x, -0.14, 0.02), coll, M["pylon"], seg=6, r2=0.002))
        parts.append(box(f"{name}_PylonArm{k}", (0.002, 0.04, 0.003), (x, -0.14, 0.15), coll, M["pylon"]))
    parts.append(box(f"{name}_Wire", (0.4, 0.001, 0.001), (0, -0.14, 0.152), coll, M["rubber"]))
    # glow window = furnace burning fuel
    parts.append(box(f"{name}_FurnaceGlow", (0.06, 0.003, 0.03), (-0.06, -0.012, 0.05), coll, M["screen_glow"]))
    for p in parts:
        p.parent = root
    return root


def station5():
    """Everyday uses: four miniature exhibits on the right wall bench."""
    coll = C_ST[4]
    lab_bench("S5_SideBench", coll, (5.4, -2.4, 0), 3.4, 0.8, rot_z=90)
    top = 0.92
    builders = [("Cooking", gas_stove, 0x18b46a), ("Transport", engine_cutaway, 0x2f6fd0),
                ("Heating", boiler, 0xf08a24), ("Electricity", power_station, 0x8a5cf6)]
    for i, (label, builder, col) in enumerate(builders):
        y = -1.1 - i * 0.85
        plinth = box(f"S5_Plinth{i}", (0.55, 0.62, 0.06), (5.4, y, top + 0.03), coll, M["white_plastic"], bev=0.015)
        glow = principled(f"M_S5_Glow{i}", col, 0.4, emit=col, emit_strength=3.0)
        box(f"S5_PlinthGlow{i}", (0.555, 0.625, 0.01), (5.4, y, top + 0.05), coll, glow)
        exhibit = builder(f"S5_{label}", coll, (5.4, y, top + 0.06))
        exhibit.rotation_euler = (0, 0, math.radians(-90))
        box(f"S5_Tag{i}", (0.02, 0.36, 0.09), (5.1, y, top + 0.1), coll, glow, bev=0.01)
        text(f"S5_Tag{i}_Text", label, (5.088, y, top + 0.1), coll, M["text_white"], 0.05, rot=(90, 0, -90))
        # energy-transfer arrow: XR overlay revealed when the exhibit is selected, hidden in stills
        shaft = cyl(f"S5_Arrow_{label}", 0.012, 0.16, (5.4, y, top + 0.42), coll, glow, seg=12)
        head = cyl(f"S5_Arrow_{label}_Head", 0.035, 0.06, (5.4, y, top + 0.58), coll, glow, seg=16, r2=0.0)
        head.parent = shaft
        head.location = (0, 0, 0.16)
        for o in (shaft, head):
            o.hide_render = True
    station_marker(5, (3.6, -2.4), coll)


def station6():
    """Fire safety: front wall beside the exit door. Recognition props only."""
    coll = C_ST[5]
    yw = -4.5
    # exit sign above door
    box("S6_ExitSign", (0.5, 0.06, 0.2), (2.9, yw + 0.04, 2.5), coll, M["safety_green"], bev=0.01)
    text("S6_ExitSign_Text", "EXIT →", (2.9, yw + 0.075, 2.5), coll, M["text_white"], 0.1, rot=(90, 0, 180))
    # fire alarm pull station (Poly Haven), right of door
    import_model("fire_alarm", coll, (3.75, yw + 0.005, 1.35), rot_z=math.radians(180), scale=1.6, name="PH_S6_FireAlarm")
    beacon_mat = principled("M_Alarm_Beacon", 0xd8231f, 0.3, emit=0xff2a1a, emit_strength=0.6)
    beacon = sphere("S6_AlarmBeacon", 0.06, (3.75, yw + 0.01, 1.72), coll, beacon_mat, scale=(1, 0.6, 1))
    # fire blanket wall pouch
    pouch = box("S6_FireBlanket", (0.32, 0.07, 0.38), (1.6, yw + 0.045, 1.5), coll, M["blanket_red"], bev=0.03)
    for k, x in enumerate((-0.07, 0.07)):
        box(f"S6_FireBlanket_Tab{k}", (0.05, 0.02, 0.12), (1.6 + x, yw + 0.08, 1.72), coll, M["white_matte"], bev=0.01)
    box("S6_FireBlanket_Label", (0.24, 0.01, 0.1), (1.6, yw + 0.082, 1.45), coll, M["white_matte"], bev=0.005)
    text("S6_FireBlanket_Text", "FIRE BLANKET", (1.6, yw + 0.088, 1.45), coll, M["blanket_red"], 0.03,
         rot=(90, 0, 180))
    # extinguishers (recognition only)
    ext = import_model("korean_fire_extinguisher_01", coll, (0.8, yw + 0.3, 0.0), rot_z=math.radians(10),
                       name="PH_S6_ExtinguisherA")
    duplicate(ext, coll, (1.15, yw + 0.3, 0.0), math.radians(-15), name="PH_S6_ExtinguisherB")
    box("S6_ExtSign", (0.3, 0.02, 0.3), (1.0, yw + 0.01, 1.3), coll, M["ext_red"], bev=0.01)
    text("S6_ExtSign_Text", "FIRE\nEXTINGUISHER", (1.0, yw + 0.025, 1.3), coll, M["text_white"], 0.035,
         rot=(90, 0, 180))
    # protected training display: metal tray flame inside a glass box on a trolley
    trolley = lab_bench("S6_TrainingCart", coll, (-0.4, -3.85, 0), 1.0, 0.6, height=0.78, drawers=False)
    trolley.rotation_euler = (0, 0, math.radians(180))
    enc = glass_enclosure("S6_TrainingEnclosure", coll, (-0.4, -3.85, 0.78), (0.6, 0.42, 0.38), rot_z=180)
    tray = lathe("S6_MetalTray", [(0, 0), (0.16, 0), (0.18, 0.04), (0.17, 0.04), (0.155, 0.006), (0, 0.006)], coll,
                 M["steel"], loc=(-0.4, -3.85, 0.82), seg=4)
    tray.scale = (1.4, 0.9, 1)
    tray.rotation_euler = (0, 0, math.radians(45))
    for k, (dx, dy, s) in enumerate([(-0.06, 0, 0.8), (0.0, 0.02, 1.0), (0.06, -0.01, 0.75), (0.03, 0.03, 0.6)]):
        flame_instance("Sooty", (-0.4 + dx, -3.85 + dy, 0.84), coll, s, name=f"S6_TrainingFlame{k}",
                       light=(WARM, 6.0, 0.05) if k == 1 else None)
    # evacuation route: floor arrows towards the exit
    arrow_mat = principled("M_Evac_Arrow", 0x14b866, 0.5, emit=0x14b866, emit_strength=1.2)
    for k in range(4):
        y = -1.2 - k * 0.75
        box(f"S6_EvacArrow{k}_Shaft", (0.06, 0.32, 0.004), (2.6 + k * 0.08, y, 0.002), coll, arrow_mat)
        tip = mesh_obj(f"S6_EvacArrow{k}_Tip", tri_bm(0.18, 0.004), coll, arrow_mat)
        place(tip, (2.6 + k * 0.08, y - 0.2, 0.002), (90, 0, 180))
    # safety choice panel (move away / alert adult / call emergency)
    choices = [("MOVE AWAY", 0x2f6fd0), ("ALERT AN ADULT", 0xf08a24), ("CALL 112 / 101", 0xd8342c)]
    for k, (label, col) in enumerate(choices):
        m = principled(f"M_S6_Choice{k}", col, 0.4, emit=col, emit_strength=1.4)
        x = -1.6 - k * 0.0
        box(f"S6_Choice{k}", (0.9, 0.04, 0.22), (-2.3, yw + 0.03, 1.45 - k * 0.27), coll, m, bev=0.04, seg=4)
        text(f"S6_Choice{k}_Text", label, (-2.3, yw + 0.055, 1.45 - k * 0.27), coll, M["text_white"], 0.07,
             rot=(90, 0, 180))
    station_marker(6, (0.6, -3.3), coll)


# --------------------------------------------------------------------------- lighting, world, cameras
def build_lighting():
    world = bpy.data.worlds.new("World_Lab")
    SCENE.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    hdri = os.path.join(SRC, "hdri", os.listdir(os.path.join(SRC, "hdri"))[0])
    env.image = bpy.data.images.load(hdri)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(120))
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.8

    def area(name, loc, size, energy, colour, target, shape="RECTANGLE", size_y=None):
        ld = bpy.data.lights.new(name, "AREA")
        ld.shape = shape
        ld.size = size
        if size_y:
            ld.size_y = size_y
        ld.energy = energy
        ld.color = colour
        obj = bpy.data.objects.new(name, ld)
        C_LIGHT.objects.link(obj)
        obj.location = loc
        look_at(obj, target)
        return obj

    # soft warm key from the ceiling over the hero bench, neutral fill, window light
    area("Key_Warm_Ceiling", (0.5, 0.0, 3.3), 3.0, 900, (1.0, 0.86, 0.7), (0, 1.6, 0.9), size_y=1.5)
    area("Fill_Neutral", (0, -3.5, 3.0), 6.0, 700, (0.92, 0.96, 1.0), (0, 1.0, 1.0), size_y=3.0)
    for i, y in enumerate((-2.6, 0.0, 2.6)):
        area(f"Window_Light{i}", (-6.3, y, 1.85), 1.8, 260, (0.85, 0.92, 1.0), (0, y, 0.8))
    area("Ceiling_Bounce_L", (-3.0, 0.2, 3.3), 3.5, 350, (1.0, 0.95, 0.88), (-3.0, 0.2, 0), size_y=2.0)
    area("Ceiling_Bounce_R", (3.0, 0.2, 3.3), 3.5, 350, (1.0, 0.95, 0.88), (3.0, 0.2, 0), size_y=2.0)
    area("Ceiling_Front", (0.0, -3.0, 3.3), 4.0, 300, (1.0, 0.95, 0.88), (0.0, -3.0, 0), size_y=2.0)
    area("Board_Wash", (0, 2.4, 3.3), 3.0, 140, (0.85, 0.92, 1.0), (0, 4.5, 2.0), size_y=0.6)
    area("Rim_Back_Right", (2.5, 4.0, 2.6), 1.5, 180, (1.0, 0.8, 0.6), (0, 1.6, 0.9))


CAMERAS = {
    # name: (location, target, lens)
    "CAM_Hero": ((0.05, 0.05, 1.58), (0.05, 2.4, 1.2), 24),
    "CAM_S1": ((-0.25, 0.65, 1.3), (-0.35, 1.55, 1.1), 38),
    "CAM_S2": ((-1.55, -1.95, 1.45), (-2.7, -0.2, 1.3), 35),
    "CAM_S3": ((1.65, -1.6, 1.5), (2.75, -0.15, 1.45), 35),
    "CAM_S4": ((-3.7, -2.4, 1.62), (-5.4, -2.4, 1.2), 30),
    "CAM_S5": ((2.7, -2.4, 1.75), (5.4, -2.4, 1.0), 26),
    "CAM_S6": ((0.7, -0.4, 1.75), (0.7, -4.5, 1.3), 18),
    "CAM_Overview": ((0.0, -4.2, 3.15), (0.0, 0.6, 0.6), 16),
    "CAM_Learner": ((0.0, -1.8, 1.4), (0.0, 1.6, 1.15), 22),
}


def build_cameras():
    for name, (loc, target, lens) in CAMERAS.items():
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        cd.clip_start = 0.02
        obj = bpy.data.objects.new(name, cd)
        C_CAM.objects.link(obj)
        obj.location = loc
        look_at(obj, target)
        if name in ("CAM_S1", "CAM_S3"):
            cd.dof.use_dof = True
            cd.dof.focus_distance = (Vector(target) - Vector(loc)).length
            cd.dof.aperture_fstop = 4.0
    SCENE.camera = bpy.data.objects["CAM_Hero"]
    # learner standing spot marker (XR origin)
    empty("XR_LearnerOrigin", (0, -1.8, 0), C_ROOT)


def render_settings():
    r = SCENE.render
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    r.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    r.resolution_x, r.resolution_y = 1920, 1080
    r.film_transparent = False
    ee = SCENE.eevee
    ee.taa_render_samples = 64
    if hasattr(ee, "shadow_pool_size"):
        ee.shadow_pool_size = "1024"
    for attr, val in (("use_raytracing", True), ("use_shadows", True), ("use_fast_gi", True)):
        if hasattr(ee, attr):
            setattr(ee, attr, val)
    if hasattr(ee, "ray_tracing_options"):
        ee.ray_tracing_options.resolution_scale = "2"
    SCENE.view_settings.view_transform = "AgX"
    SCENE.view_settings.look = "AgX - Punchy"
    SCENE.view_settings.exposure = 0.0
    setup_glare()


def setup_glare():
    """Restrained bloom on emissive flames, plus a saturation lift so AgX keeps the reference's vivid palette."""
    try:
        tree = bpy.data.node_groups.new("Comp_Bloom", "CompositorNodeTree")
        SCENE.compositing_node_group = tree
        rl = tree.nodes.new("CompositorNodeRLayers")
        glare = tree.nodes.new("CompositorNodeGlare")
        out = tree.nodes.new("NodeGroupOutput")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        for key, val in (("Type", "Bloom"), ("Quality", "High")):
            if key in glare.inputs:
                glare.inputs[key].default_value = val
        for key, val in (("Threshold", 1.5), ("Strength", 0.25), ("Size", 0.6)):
            if key in glare.inputs:
                glare.inputs[key].default_value = val
        tree.links.new(rl.outputs["Image"], glare.inputs["Image"])
        sat = tree.nodes.new("CompositorNodeHueSat")
        for key, val in (("Saturation", 1.35), ("Value", 1.0), ("Hue", 0.5), ("Factor", 1.0), ("Fac", 1.0)):
            if key in sat.inputs:
                sat.inputs[key].default_value = val
        tree.links.new(glare.outputs["Image"], sat.inputs["Image"])
        tree.links.new(sat.outputs["Image"], out.inputs[0])
        print("GLARE OK")
    except Exception as exc:  # compositor API differs between versions; bloom is optional polish
        print("GLARE SKIPPED", exc)


# --------------------------------------------------------------------------- main
build_room()
build_set_dressing()
station1()
station2()
station3()
station4()
station5()
station6()
fix_imported_glass()
build_lighting()
build_cameras()
render_settings()

# exclude the flame library collections from the view layer (instances still render)
for lc in bpy.context.view_layer.layer_collection.children:
    if lc.name == "LIB_FlameAssets":
        lc.exclude = True

SCENE.frame_set(12)
blend_path = os.path.join(OUT, "combustion_lab.blend")
bpy.ops.file.make_paths_relative()
bpy.ops.wm.save_as_mainfile(filepath=blend_path, relative_remap=True)
tris = 0
for o in SCENE.objects:
    if o.type == "MESH":
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
print(f"SAVED {blend_path} objects={len(SCENE.objects)} base_tris={tris}")

if RENDER:
    os.makedirs(os.path.join(OUT, "renders"), exist_ok=True)
    for name in CAMERAS:
        if ONLY and name not in ONLY:
            continue
        SCENE.camera = bpy.data.objects[name]
        SCENE.render.filepath = os.path.join(OUT, "renders", f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", name)
