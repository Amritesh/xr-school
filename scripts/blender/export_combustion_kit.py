"""Export the Combustion and Flame lab to Quest-ready station GLBs.

Opens the master scene built by build_combustion_lab.py (never saves it) and writes, into <out_dir>:
  lab-room.glb   room, display board, shelves and set dressing: one static mesh
  s1-bench.glb … s6-safety.glb   one per station: one static mesh plus the named lesson nodes and flame anchors

Rules (plan Task 4):
  * Blender flame instances and glow lights are removed; an empty "...FlameAnchor" marks each flame base.
  * Poly Haven meshes are decimated: plants 3k each, books 1.5k per set, chemistry set 7k, ceiling lights 0.8k,
    stools and clock 1.5k, others 2k; custom meshes are capped at 0.9k (flame-zone shells excepted).
  * Plain materials collapse into five shared vertex-colour materials (matte, metal, glow, clear, glass);
    box-projected textures get real UVs and a 1K baked colour map. Fewer materials = fewer draw calls.
  * Text curves become meshes. Glass exports as alpha blend, opacity 0.12, no transmission.

Run:
  blender -b tmp/combustion-lab/combustion_lab.blend -P scripts/blender/export_combustion_kit.py -- <out_dir>
"""
import colorsys
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
os.makedirs(OUT, exist_ok=True)
log = lambda *a: print("EXPORT", *a)  # noqa: E731

GROUPS = {
    "lab-room": ["Room", "SetDressing"],
    "s1-bench": ["S1_Intro_CandleDemo"],
    "s2-triangle": ["S2_FireTriangle"],
    "s3-zones": ["S3_FlameZones"],
    "s4-types": ["S4_CompleteVsIncomplete"],
    "s5-uses": ["S5_EverydayUses"],
    "s6-safety": ["S6_FireSafety"],
}

# named lesson nodes: node name -> predicate on object name
NAMED = {
    "s1-bench": {"S1_Wax": lambda n: n == "S1_Candle_Wax", "S1_AirVents": lambda n: n.startswith("S1_Enclosure_Vent")},
    "s2-triangle": {
        **{f"S2_Token_{t}": (lambda t: lambda n: n.startswith(f"S2_Token_{t}"))(t) for t in ("Heat", "Oxygen", "Fuel")},
        "S2_TokenTray": lambda n: n == "S2_TokenTray",
        "S2_ResetButton": lambda n: n == "S2_ResetButton",
    },
    "s3-zones": {
        "S3_Zone_Outer": lambda n: n.startswith("S3_Zone_Outer"),
        "S3_Zone_Luminous": lambda n: n.startswith("S3_Zone_Luminous"),
        "S3_Zone_InnerDark": lambda n: n.startswith("S3_Zone_InnerDark"),
        **{f"S3_Label{i}": (lambda i: lambda n: n.startswith(f"S3_Label{i}_"))(i) for i in range(3)},
    },
    "s4-types": {
        **{f"S4_Display{i}": (lambda i: lambda n: n.startswith(f"S4_Display{i}_"))(i) for i in range(2)},
        **{f"S4_Card{i}": (lambda i: lambda n: n.startswith(f"S4_Card{i}"))(i) for i in range(2)},
        "S4_COWarning": lambda n: n.startswith("S4_COWarning"),
    },
    "s5-uses": {
        **{f"S5_{u}": (lambda u: lambda n: n.startswith(f"S5_{u}"))(u) for u in ("Cooking", "Transport", "Heating", "Electricity")},
        **{f"S5_Arrow_{u}": (lambda u: lambda n: n.startswith(f"S5_Arrow_{u}"))(u) for u in ("Cooking", "Transport", "Heating", "Electricity")},
    },
    "s6-safety": {
        **{f"S6_Choice{i}": (lambda i: lambda n: n.startswith(f"S6_Choice{i}"))(i) for i in range(3)},
        "S6_AlarmBeacon": lambda n: n == "S6_AlarmBeacon",
        "S6_ExitSign": lambda n: n.startswith("S6_ExitSign"),
    },
}

TEXTURED = {  # material -> (texture scale used by the build script, roughness, tint rgb or None, hsv or None)
    "M_Floor_Laminate": (0.5, 0.55, None, None),
    "M_Wall_Plaster": (0.35, 0.8, (0.953, 0.902, 0.812), None),
    "M_Wall_Plaster_Teal": (0.35, 0.8, (0.624, 0.776, 0.769), None),
    "M_Bench_Top_Wood": (0.9, 0.45, None, (0.53, 0.62, 1.45)),
    "M_Cabinet_Wood": (1.2, 0.6, None, None),
    "M_Door_Wood": (1.0, 0.6, (0.851, 0.710, 0.549), None),
}
TEXTURE_SIZE = 1024


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == "MESH" else 0


def select_only(objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objects[0] if objects else None)


def principled_of(material):
    return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if material and material.use_nodes else None


def ph_root(o):
    while o.parent is not None:
        o = o.parent
    return o.name


# ----------------------------------------------------------------- 1. anchors from flame instances, then clean up
def world(o):
    return o.matrix_world.translation.copy()


anchors = {g: [] for g in GROUPS}


def anchor(group, name, location, scale=(1, 1, 1)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "CUBE"
    e.location = location
    e.scale = scale
    bpy.context.scene.collection.objects.link(e)
    anchors[group].append(e)


objs = bpy.data.objects
anchor("s1-bench", "S1_FlameAnchor", world(objs["S1_Candle_Flame"]))
for i in range(3):
    anchor("s1-bench", f"S1_TubeFlameAnchor{i}", world(objs[f"S1_TubeRack_Flame{i}"]))
anchor("s1-bench", "S1_SpiritFlameAnchor", world(objs["S1_SpiritLamp_Flame"]))
anchor("s2-triangle", "S2_CentreFlameAnchor", world(objs["S2_CentreFlame"]))
for i in range(2):
    anchor("s4-types", f"S4_FlameAnchor{i}", world(objs[f"S4_Flame{i}"]))
display1 = world(objs["S4_Display1"])
# soot box inside the sealed incomplete-combustion display (empty scale = half extents)
anchor("s4-types", "S4_SootBounds", display1 + Vector((0, 0, 0.44)), (0.11, 0.11, 0.06))
tongues = [world(o) for o in objs if o.name.startswith("S5_Cooking_Tongue")]
anchor("s5-uses", "S5_StoveFlameAnchor", sum(tongues, Vector()) / len(tongues))
burners = [world(o) for o in objs if o.name.startswith("S5_Heating_BurnerTongue")]
anchor("s5-uses", "S5_BoilerFlameAnchor", sum(burners, Vector()) / len(burners))
bpy.context.view_layer.update()
for i in range(2):
    tower = objs[f"S5_Electricity_CoolingTower{i}"]
    corners = [tower.matrix_world @ Vector(c) for c in tower.bound_box]
    top = max(c.z for c in corners)
    centre = sum(corners, Vector()) / 8
    anchor("s5-uses", f"S5_SteamAnchor{i}", Vector((centre.x, centre.y, top)))
anchor("s6-safety", "S6_TrainingFlameAnchor", world(objs["S6_TrainingFlame1"]))

doomed = [o for o in objs if o.type == "LIGHT" or (o.type == "EMPTY" and o.instance_type == "COLLECTION")
          or o.name.startswith(("S1_AirArrow", "S4_Soot", "S5_Electricity_Steam"))]
keep = {o.name for group in anchors.values() for o in group} | {"S4_SootFilm"}
doomed = [o for o in doomed if o.name not in keep]
for o in doomed:
    bpy.data.objects.remove(o, do_unlink=True)

# ----------------------------------------------------------------- 2. realise: single users, modifiers and text applied
root_of = {}
for o in list(objs):
    if o.type in {"MESH", "FONT", "CURVE"}:
        root_of[o.name] = ph_root(o)
for c in bpy.context.view_layer.layer_collection.children:
    c.exclude = c.name == "LIB_FlameAssets"
real = [o for o in objs if o.type in {"MESH", "FONT", "CURVE"} and o.name in bpy.context.view_layer.objects]
select_only(real)
bpy.ops.object.make_single_user(object=True, obdata=True)
for o in real:
    o.hide_render = False
    if o.type == "FONT":  # curve resolution 12 gives 6-9k triangles per label; 2 keeps letters clean
        o.data.resolution_u = 2
    if o.type != "MESH" or o.modifiers:
        select_only([o])
        bpy.ops.object.convert(target="MESH")
for o in list(objs):
    if o.parent is not None:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
for o in [o for o in objs if o.type == "EMPTY" and o not in sum(anchors.values(), [])]:
    bpy.data.objects.remove(o, do_unlink=True)

# two pure set-dressing copies are left out of the web kit to stay inside the 150k triangle budget
for o in [o for o in objs if root_of.get(o.name) in {"PH_Plant_Sill", "PH_Books_R3"}]:
    bpy.data.objects.remove(o, do_unlink=True)

# ----------------------------------------------------------------- 3. decimate Poly Haven meshes
def is_poly_haven(o):
    mats = [s.material for s in o.material_slots if s.material]
    return bool(mats) and all(not m.name.startswith(("M_", "MAT_")) for m in mats)


ph_groups = {}
for o in objs:
    if o.type == "MESH" and is_poly_haven(o):
        root = root_of.get(o.name, o.name)
        key = "chemistry" if o.name.startswith("chemistry_set") else root if root.startswith("PH_") else o.name
        ph_groups.setdefault(key, []).append(o)
for key, members in ph_groups.items():
    low = key.lower()
    cap = (3000 if "plant" in low else 1500 if "book" in low else 7000 if key == "chemistry"
           else 800 if "ceilinglight" in low else 1500 if ("stool" in low or "clock" in low) else 2000)
    total = sum(tris(o) for o in members)
    if total <= cap:
        continue
    ratio = max(0.02, cap / total)
    for o in members:
        m = o.modifiers.new("Decimate", "DECIMATE")
        m.ratio = ratio
        select_only([o])
        bpy.ops.object.modifier_apply(modifier="Decimate")
    log("decimated", key, total, "->", sum(tris(o) for o in members))

# custom meshes: at most 900 triangles each (the three flame-zone shells keep their exact shape)
for o in list(objs):
    if (o.type != "MESH" or o.name not in bpy.context.view_layer.objects or is_poly_haven(o)
            or o.name.startswith("S3_Zone_") or tris(o) <= 900):
        continue
    before = tris(o)
    m = o.modifiers.new("Decimate", "DECIMATE")
    m.ratio = max(0.05, 900 / before)
    select_only([o])
    bpy.ops.object.modifier_apply(modifier="Decimate")
    log("decimated custom", o.name, before, "->", tris(o))

# ----------------------------------------------------------------- 4. materials: textures with UVs, shared vertex colours
def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def baked_material(name):
    scale, rough, tint, hsv = TEXTURED[name]
    src = bpy.data.materials[name]
    image = next(n.image for n in src.node_tree.nodes if n.type == "TEX_IMAGE" and "diff" in n.image.name.lower())
    img = image.copy()
    img.name = f"{name}_baked"
    if img.size[0] > TEXTURE_SIZE:
        img.scale(TEXTURE_SIZE, TEXTURE_SIZE)
    px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    rgb = srgb_to_linear(px[:, :3])
    if tint is not None:
        rgb = rgb * np.array(tint, dtype=np.float32)
    if hsv is not None:
        h, s, v = hsv
        out = np.empty_like(rgb)
        for i, (r, g, b) in enumerate(rgb):
            hh, ss, vv = colorsys.rgb_to_hsv(float(r), float(g), float(b))
            out[i] = colorsys.hsv_to_rgb((hh + h - 0.5) % 1.0, min(1.0, ss * s), vv * v)
        rgb = out
    px[:, :3] = linear_to_srgb(rgb)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    mat = bpy.data.materials.new(f"MAT_{name[2:]}")
    mat.use_nodes = True
    p = principled_of(mat)
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.links.new(tex.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    return mat, scale


def box_uv(o, scale):
    """Same mapping as the build script's box projection: object coords x scale, dominant-normal axis."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        axis = max(range(3), key=lambda k: abs(n[k]))
        for loop in face.loops:
            co = loop.vert.co
            u, v = [(co.y, co.z), (co.x, co.z), (co.x, co.y)][axis]
            loop[uv].uv = (u * scale, v * scale)
    bm.to_mesh(o.data)
    bm.free()


def vc_material(name, rough=0.55, metal=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = principled_of(mat)
    attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    mat.node_tree.links.new(attr.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    return mat


VC = {
    "matte": vc_material("MAT_VC_Matte", 0.55),
    "metal": vc_material("MAT_VC_Metal", 0.3, 0.9),
    "glow": vc_material("MAT_VC_Glow", 0.5),        # rendered unlit (MeshBasicMaterial) by the scene module
    "clear": vc_material("MAT_VC_Clear", 0.1, 0.0, 0.75),
}
GLASS = bpy.data.materials.new("MAT_Glass")
GLASS.use_nodes = True
principled_of(GLASS).inputs["Alpha"].default_value = 0.12
principled_of(GLASS).inputs["Roughness"].default_value = 0.05
GLASS.surface_render_method = "BLENDED"
ZONES = {
    "S3_Zone_Outer": ((0.164, 0.361, 1.0), 0.45),
    "S3_Zone_Luminous": ((1.0, 0.753, 0.0), 1.0),
    "S3_Zone_InnerDark": ((0.11, 0.094, 0.19), 1.0),
}
ZONE_MATS = {}
for zone, (rgb, alpha) in ZONES.items():
    m = bpy.data.materials.new(f"MAT_{zone[3:]}")
    m.use_nodes = True
    p = principled_of(m)
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Emission Color"].default_value = (*rgb, 1)
    p.inputs["Emission Strength"].default_value = 1.0
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    ZONE_MATS[zone] = m

BAKED = {}


def classify(material):
    """-> (new material, linear rgb for the vertex colour or None)."""
    name = material.name
    if name in TEXTURED:
        if name not in BAKED:
            BAKED[name] = baked_material(name)
        return BAKED[name][0], None
    if not name.startswith("M_"):
        return material, None  # Poly Haven: keep its textures
    p = principled_of(material)
    if p is None:  # flame shaders (only the S3 zones carry them after cleanup)
        return VC["glow"], (1.0, 0.75, 0.2)
    base = tuple(p.inputs["Base Color"].default_value)[:3]
    alpha = p.inputs["Alpha"].default_value
    if name.startswith(("M_Glass", "M_Goggle_Lens")):
        return GLASS, None
    if alpha < 0.99:
        return VC["clear"], base
    if p.inputs["Emission Strength"].default_value > 0.5:
        emit = tuple(min(1.0, c) for c in tuple(p.inputs["Emission Color"].default_value)[:3])
        return VC["glow"], emit
    if p.inputs["Metallic"].default_value >= 0.5:
        return VC["metal"], base
    return VC["matte"], base


def remap_materials(o):
    me = o.data
    if not me.materials:
        me.materials.append(VC["matte"])
    zone = next((z for z in ZONES if o.name.startswith(z)), None)
    plan = [(ZONE_MATS[zone], None) if zone else classify(m) if m else (VC["matte"], (0.8, 0.8, 0.8)) for m in me.materials]
    textured_scale = next((BAKED[m.name][1] for m in me.materials if m and m.name in BAKED), None)
    if any(m and m.name in TEXTURED for m in me.materials):
        textured_scale = next(TEXTURED[m.name][0] for m in me.materials if m and m.name in TEXTURED)
    if textured_scale is not None:
        box_uv(o, textured_scale)
    col = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    unique = []
    for new, _ in plan:
        if new not in unique:
            unique.append(new)
    for poly in me.polygons:
        new, rgb = plan[min(poly.material_index, len(plan) - 1)]
        rgb = rgb or (1.0, 1.0, 1.0)
        for li in poly.loop_indices:
            col.data[li].color = (*rgb, 1.0)
        poly.material_index = unique.index(new)
    me.materials.clear()
    for m in unique:
        me.materials.append(m)


for o in list(objs):
    if o.type == "MESH":
        remap_materials(o)

# Poly Haven materials: colour map only (no normal/roughness maps), 512 px except the hero props.
HERO = ("korean_fire_extinguisher", "bunsen_burner", "fire_alarm")
for m in bpy.data.materials:
    if not m.users or m.name.startswith(("M_", "MAT_")) or not m.use_nodes:
        continue
    p = principled_of(m)
    if p is None:
        continue
    for socket in ("Normal", "Roughness", "Metallic"):
        for link_ in list(p.inputs[socket].links):
            m.node_tree.links.remove(link_)
    p.inputs["Roughness"].default_value = 0.55
    size = 1024 if m.name.startswith(HERO) else 512
    for n in list(m.node_tree.nodes):
        if n.type == "NORMAL_MAP":
            m.node_tree.nodes.remove(n)
    for n in m.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and n.image.size[0] > size:
            n.image.scale(size, size)

# ----------------------------------------------------------------- 5. join per station and export
def join(members, name):
    select_only(members, members[0])
    if len(members) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def export(objects, filename):
    select_only(objects)
    path = os.path.join(OUT, filename)
    kwargs = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_extras=True,
                  export_yup=True, export_cameras=False, export_lights=False, export_image_format="JPEG")
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError:
        kwargs.pop("export_image_format")
        bpy.ops.export_scene.gltf(**kwargs)
    log(filename, "nodes", len(objects), "triangles", sum(tris(o) for o in objects), "bytes", os.path.getsize(path))


for group, collections in GROUPS.items():
    members = []
    for cname in collections:
        members += [o for o in bpy.data.collections[cname].all_objects if o.type == "MESH"]
    nodes = []
    for node_name, predicate in NAMED.get(group, {}).items():
        picked = [o for o in members if predicate(o.name)]
        if not picked:
            raise RuntimeError(f"{group}: nothing matches {node_name}")
        members = [o for o in members if o not in picked]
        node = join(picked, node_name)
        select_only([node])
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        nodes.append(node)
    static = join(members, f"{group}_static")
    export([static, *nodes, *anchors[group]], f"{group}.glb")
