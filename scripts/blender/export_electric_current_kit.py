"""Export the Electric Current lab to Quest-ready GLBs.

Opens the master scene built by build_electric_current_lab.py (never saves it) and writes, into <out_dir>:
  lab-room.glb        room, board, shelves and set dressing as one static mesh, the ceiling-fan blades,
                      and one PixiSpot_* empty per Pixi pose (the runtime moves one Pixi between them)
  s1-current-flow.glb … s6-safety.glb   per station: one static mesh plus the named lesson nodes, snap points,
                      wire paths and halo anchors the scene module looks up
  pixi.glb            Pixi once (hero pose, centred on the origin) for the shared Pixi module: Pixi_Body (shell,
                      visor, pupils, outline) and Face_happy / Face_curious / Face_careful (every glow part, one
                      set per expression; the runtime shows one), so a visible Pixi is 4 draws

Rules:
  * Lights, charge beads and arrow cones are removed: the runtime draws moving beads along the wire paths.
    Each wire becomes a "<wire>_Path" empty whose glTF extras hold "path": [x, y, z, ...] (glTF Y-up, metres).
  * Glow cards (bulb halos, the desk lamp's light pool, heat halo, marker glow) become empties of the same name,
    scaled to their radius, so the runtime can place additive sprites there.
  * Poly Haven meshes are decimated to fixed caps; custom meshes are capped at 500 triangles; Pixi at 5,000.
  * Library materials collapse into shared vertex-colour materials (matte, metal, glow, clear) plus glass and
    Pixi's visor and outline. Fewer materials = fewer draw calls. Poly Haven textures keep only the colour map.
  * Glass exports as alpha blend, opacity 0.18, no transmission (design language, headset note).
  * Pivots: the switch lever and both fans' blades keep their hinge or hub as the node origin.

Run:
  blender -b tmp/electric-current/electric_current_lab.blend -P scripts/blender/export_electric_current_kit.py -- <out_dir>
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
os.makedirs(OUT, exist_ok=True)
log = lambda *a: print("EXPORT", *a)  # noqa: E731
objs = bpy.data.objects

COLLECTION_GROUP = {
    "00_Environment": "lab-room",
    "S1_CurrentFlow": "s1-current-flow",
    "S2_CircuitKit": "s2-circuit-kit",
    "S2_State_Closed": "s2-circuit-kit",
    "S2_State_Open": "s2-circuit-kit",
    "S3_ConductorsTest": "s3-conductors",
    "S4_TorchStation": "s4-torch",
    "S5_Appliances": "s5-appliances",
    "S6_SafetyStation": "s6-safety",
    "Pixi_S0_Hero": "pixi",
}
GROUPS = ["lab-room", "s1-current-flow", "s2-circuit-kit", "s3-conductors", "s4-torch", "s5-appliances",
          "s6-safety", "pixi"]

# The open-state copies in station 2 are left out: the runtime opens the switch and dims the bulb itself.
# The loose lead and the marker at the − post stay (named nodes below).
S2_OPEN_DROP = ("Bulb_Off", "Switch_Open", "Wire_A_Open", "Wire_B_Open")

WIRES = {  # curve name -> group; each becomes "<name>_Path"
    "S1_Front_Core": "s1-current-flow", "S1_Back_Core": "s1-current-flow",
    "Wire_A": "s2-circuit-kit", "Wire_B": "s2-circuit-kit", "Wire_C": "s2-circuit-kit",
    "Wire_C_Loose": "s2-circuit-kit", "S2_SpareLead": "s2-circuit-kit",
    "S3_Lead1": "s3-conductors", "S3_Lead2": "s3-conductors", "S3_Lead3": "s3-conductors",
    "S4_Torch_Path1": "s4-torch", "S4_Torch_Path2": "s4-torch", "S4_Torch_Path3": "s4-torch",
    "S5_Electromagnet_LeadA": "s5-appliances", "S5_Electromagnet_LeadB": "s5-appliances",
}

PIVOTS = {  # node name -> object whose origin is the hinge or hub
    "Switch_Lever": "Switch_Lever",
    "S5_Fan_Blades": "S5_Fan_Hub",
    "Room_CeilingFan_Blades": "ceiling_fan_blades",
}


def starts(*prefixes):
    return lambda n: n.startswith(prefixes)


def exact(*names):
    return lambda n: n in names


NAMED = {
    "lab-room": {"Room_CeilingFan_Blades": exact("ceiling_fan_blades")},
    "s1-current-flow": {
        "S1_BigCell": starts("S1_BigCell_"),
        "S1_Lamp_Glow": exact("S1_Lamp_Bulb_Emitter", "S1_Lamp_Bulb_Glow"),
        "S1_Torch": exact("small_plastic_torch"),
        "S1_Marker": exact("S1_Marker_Ring"),
    },
    "s2-circuit-kit": {
        "Battery": starts("Battery_"),
        "Switch_Lever": exact("Switch_Lever", "Switch_Knob"),
        "Switch": exact("Switch_Base", "Switch_Housing", "Switch_TerminalA_Base", "Switch_TerminalA_Cap",
                        "Switch_TerminalB_Base", "Switch_TerminalB_Cap"),
        "Bulb_Glow": exact("Bulb_Bulb_Emitter", "Bulb_Bulb_Glow"),
        "Bulb": exact("Bulb_Base", "Bulb_Holder", "Bulb_SocketRing", "Bulb_TerminalA_Base", "Bulb_TerminalA_Cap",
                      "Bulb_TerminalB_Base", "Bulb_TerminalB_Cap", "lightbulb_01.002"),
        "Wire_A": exact("Wire_A", "Wire_A_End0", "Wire_A_End1"),
        "Wire_B": exact("Wire_B", "Wire_B_End0", "Wire_B_End1"),
        "Wire_C": exact("Wire_C", "Wire_C_End0", "Wire_C_End1"),
        "Wire_C_Loose": exact("Wire_C_Loose", "Wire_C_Loose_End0", "Wire_C_Loose_End1"),
        "S2_SpareLead": starts("S2_SpareLead"),
        "S2_Marker": exact("S2_Marker_Open_Ring"),
    },
    "s3-conductors": {
        "S3_Bulb_Glow": exact("S3_Bulb_Bulb_Emitter", "S3_Bulb_Bulb_Glow"),
        "S3_ClipLeft": starts("S3_ClipLeft_"),
        "S3_ClipRight": starts("S3_ClipRight_"),
        "S3_InTest_Copper": exact("S3_InTest_Copper"),
        "S3_Sample_Aluminium": exact("S3_Sample_Aluminium"),
        "S3_Sample_SteelNail": starts("S3_Sample_SteelNail"),
        "S3_Sample_PlasticRuler": starts("S3_Sample_PlasticRuler", "S3_Ruler_Tick"),
        "S3_Sample_RubberBlock": exact("S3_Sample_RubberBlock"),
        "S3_Sample_DryWood": exact("S3_Sample_DryWood"),
        "S3_Sample_GlassRod": exact("S3_Sample_GlassRod"),
        "S3_Sorted_CopperStrip": exact("S3_Sorted_CopperStrip"),
        "S3_Sorted_Eraser": exact("S3_Sorted_Eraser"),
        "S3_Tray_Conductor": starts("S3_Tray_Conductor_"),
        "S3_Tray_Insulator": starts("S3_Tray_Insulator_"),
        "S3_Marker": exact("S3_Marker_Ring"),
    },
    "s4-torch": {
        "S4_Torch_Body": exact("S4_Torch_Body"),
        "S4_Cell_Back": starts("S4_Cell_Back_"),
        "S4_Cell_Flat": starts("S4_Cell_Flat_"),
        "S4_Cell_Fresh": starts("S4_Cell_Fresh_"),
        "S4_Strip_Bent": starts("S4_Strip_Bent_"),
        "S4_Strip_Fixed": starts("S4_Strip_Fixed_"),
        "S4_Button": exact("S4_Button"),
        "S4_Bulb_Broken": starts("S4_Bulb_Broken_"),
        "S4_Bulb_New": starts("S4_Bulb_New_"),
        "S4_Torch_Glow": exact("S4_Torch_Glow"),
        "S4_Torch_Beam": exact("S4_Torch_Beam"),
        "S4_Marker": exact("S4_Marker_Ring"),
    },
    "s5-appliances": {
        "S5_DeskLamp_Glow": exact("S5_DeskLamp_Bulb"),
        "S5_Fan_Blades": starts("S5_Fan_Blade", "S5_Fan_Hub"),
        "S5_Kettle_Heat": starts("S5_Kettle_HeatRing", "S5_Kettle_HeatWave"),
        "S5_Electromagnet_ClipsHeld": starts("S5_Electromagnet_ClipHeld"),
        "S5_Electromagnet_ClipsLoose": starts("S5_Electromagnet_ClipLoose"),
    },
    "s6-safety": {
        **{f"S6_Card_{c}": starts(f"S6_Card_{c}") for c in ("frayed", "socket", "water", "wet_hands")},
        "S6_Marker": exact("S6_Marker_Ring"),
    },
}

TEXTURE_SIZE = {}  # every Poly Haven map is 512


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == "MESH" else 0


def select_only(objects, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objects[0] if objects else None)


def ph_root(o):
    """Nearest PH_* ancestor (Poly Haven import root), else the top root."""
    while o.parent is not None:
        if o.name.startswith("PH_"):
            return o.name
        o = o.parent
    return o.name


def group_of(o):
    """Station group from the object's own collection (or its nearest mapped ancestor)."""
    for c in o.users_collection:
        name = c.name
        while name:
            if name in COLLECTION_GROUP:
                return COLLECTION_GROUP[name]
            parent = next((p for p in bpy.data.collections if name in p.children), None)
            name = parent.name if parent else None
    return None


def to_gltf(v):
    return [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]


def new_empty(name, matrix, group, kind="PLAIN_AXES"):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.matrix_world = matrix
    bpy.context.scene.collection.objects.link(e)
    extras[group].append(e)
    return e


extras = {g: [] for g in GROUPS}
outside_layer = {o.name for o in objs if o.name not in bpy.context.view_layer.objects}  # hidden library sources
group_cache = {o.name: group_of(o) for o in objs}

# ----------------------------------------------------------------- 1. paths, Pixi spots, halo anchors
for name, group in WIRES.items():
    src = objs[name]
    tmp = src.copy()
    tmp.data = src.data.copy()
    tmp.data.bevel_depth = 0.0
    tmp.data.bevel_object = None
    bpy.context.scene.collection.objects.link(tmp)
    select_only([tmp])
    bpy.ops.object.convert(target="MESH")
    points = [tmp.matrix_world @ v.co for v in tmp.data.vertices]
    bpy.data.objects.remove(tmp, do_unlink=True)
    step = max(1, len(points) // 64)
    points = points[::step] + ([points[-1]] if (len(points) - 1) % step else [])
    e = new_empty(f"{name}_Path", Matrix.Translation(points[0]), group)
    e["path"] = [c for p in points for c in to_gltf(p)]
    log("path", e.name, len(points), "points")

pose_roots = [o for o in objs if o.type == "EMPTY" and o.name.startswith("Pixi_") and o.parent is None]
for root in pose_roots:
    spot = new_empty("PixiSpot_" + root.name[len("Pixi_"):], root.matrix_world.copy(), "lab-room", "SINGLE_ARROW")
    spot["face"] = {"Hero": "happy", "S1": "curious", "S2": "curious", "S3": "happy", "S4": "curious",
                    "S5": "happy", "S6": "careful"}.get(root.name[len("Pixi_"):], "happy")
pixi_root = objs["Pixi_Hero"]
pixi_inverse = pixi_root.matrix_world.inverted()


def is_glow_card(o):
    return o.type == "MESH" and any(s.material and s.material.name.startswith("XRS_GlowCard") for s in o.material_slots)


for o in [o for o in objs if is_glow_card(o)]:
    group = group_cache[o.name]
    if group and group != "pixi" and "_Marker" not in o.name and "Pixi_" not in o.name:
        e = new_empty(o.name, Matrix.Translation(o.matrix_world.translation), group, "SPHERE")
        e.scale = [d / 2 for d in o.dimensions]

# ----------------------------------------------------------------- 2. clean up
def doomed(o):
    n = o.name
    return (n in outside_layer
            or o.type in {"LIGHT", "CAMERA"} or is_glow_card(o) or "_Charge" in n
            or (n.startswith("Pixi_") and not n.startswith("Pixi_Hero"))
            or (group_cache.get(n) == "s2-circuit-kit" and n.startswith(S2_OPEN_DROP) and not n.startswith("Wire_C"))
            or (o.type in {"MESH", "CURVE", "FONT"} and o.hide_render and "xrs_face" not in o and "xrs_keep" not in o))


for o in [o for o in objs if doomed(o)]:
    bpy.data.objects.remove(o, do_unlink=True)
for e in sum(extras.values(), []):  # halo anchors were made while their card still held the name
    if e.name.endswith(".001"):
        e.name = e.name[:-4]

pivot_points = {node: objs[src].matrix_world.translation.copy() for node, src in PIVOTS.items()}

# ----------------------------------------------------------------- 3. realise: single users, modifiers applied
root_of = {o.name: ph_root(o) for o in objs if o.type in {"MESH", "CURVE", "FONT"}}
real = [o for o in objs if o.type in {"MESH", "CURVE", "FONT"} and o.name in bpy.context.view_layer.objects]
select_only(real)
bpy.ops.object.make_single_user(object=True, obdata=True)
for o in real:
    if o.type != "MESH" or o.modifiers:
        select_only([o])
        bpy.ops.object.convert(target="MESH")
for o in list(objs):
    if o.parent is not None:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
for o in [o for o in objs if o.type == "EMPTY" and o not in sum(extras.values(), [])
          and not o.name.endswith("_SnapPoint")]:
    bpy.data.objects.remove(o, do_unlink=True)

# the desk lamp's bulb is a second material on the Poly Haven lamp: split it off so the runtime can light it
lamp = objs["desk_lamp_arm_01"]
glow_index = next(i for i, s in enumerate(lamp.material_slots) if s.material.name.startswith("XRS_Glow"))
select_only([lamp])
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
lamp.active_material_index = glow_index
bpy.ops.object.material_slot_select()
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
bulb = next(o for o in bpy.context.selected_objects if o != lamp)
bulb.name = "S5_DeskLamp_Bulb"
root_of[bulb.name] = "S5_DeskLamp_Bulb"
group_cache[bulb.name] = "s5-appliances"
for o in objs:
    if o.name not in group_cache:
        group_cache[o.name] = group_of(o)

# ----------------------------------------------------------------- 4. decimate
PH_CAPS = {  # Poly Haven root -> triangle cap for all its meshes together
    "PH_Plant": 3000, "PH_Books": 1500, "PH_DeskLamp": 3000, "PH_Kettle": 2500, "PH_Torch": 1500,
    "PH_CeilingFan": 1500, "PH_CircuitBoard": 1500, "PH_Microscope": 2000, "PH_Stool": 1200, "PH_WallClock": 800,
    "PH_CeilingLight": 600, "PH_Shelves": 1500,
}


CUSTOM_CAP = 500


def ph_cap(root):
    return next((cap for prefix, cap in PH_CAPS.items() if root.startswith(prefix)), 2000)


def decimate(members, cap):
    total = sum(tris(o) for o in members)
    if total <= cap:
        return
    ratio = max(0.01, cap / total)
    for o in members:
        m = o.modifiers.new("Decimate", "DECIMATE")
        m.ratio = ratio
        select_only([o])
        bpy.ops.object.modifier_apply(modifier="Decimate")
    return total


ph_groups, bulbs = {}, []
for o in [o for o in objs if o.type == "MESH"]:
    root = root_of.get(o.name, o.name)
    if o.name.startswith("lightbulb_01"):
        bulbs.append(o)
    elif root.startswith("PH_"):
        ph_groups.setdefault(root, []).append(o)
for root, members in ph_groups.items():
    before = decimate(members, ph_cap(root))
    if before:
        log("decimated", root, before, "->", sum(tris(o) for o in members))
for o in bulbs:
    decimate([o], 500)
pixi_parts = [o for o in objs if o.type == "MESH" and o.name.startswith(("Pixi_Hero", "PixiFace_"))]
face_parts = {f: [o for o in pixi_parts if o.get("xrs_face") == f] for f in ("happy", "curious", "careful")}
body_parts = [o for o in pixi_parts if "xrs_face" not in o]
for face, parts in face_parts.items():  # every glow part lives in each face set: keep them small
    decimate(parts, 900)
decimate(body_parts, 5000 - sum(tris(o) for o in sum(face_parts.values(), [])))
log("decimated Pixi", "body", sum(tris(o) for o in body_parts),
    "faces", {f: sum(tris(o) for o in parts) for f, parts in face_parts.items()})
for o in [o for o in objs if o.type == "MESH"]:
    if o in pixi_parts or o in bulbs or root_of.get(o.name, "").startswith("PH_") or tris(o) <= CUSTOM_CAP:
        continue
    before = decimate([o], CUSTOM_CAP)
    if before:
        log("decimated custom", o.name, before, "->", tris(o))

# ----------------------------------------------------------------- 5. materials
def node_of(material, kind):
    return next((n for n in material.node_tree.nodes if n.type == kind), None) if material and material.use_nodes else None


def vc_material(name, rough=0.55, metal=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = node_of(mat, "BSDF_PRINCIPLED")
    attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    mat.node_tree.links.new(attr.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    return mat


def plain_material(name, rgb, rough, alpha=1.0, single_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    p = node_of(mat, "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    mat.use_backface_culling = single_sided
    return mat


VC = {
    "matte": vc_material("MAT_VC_Matte", 0.55),
    "metal": vc_material("MAT_VC_Metal", 0.25, 0.9),
    "glow": vc_material("MAT_VC_Glow", 0.5),  # rendered unlit by the scene module
    "clear": vc_material("MAT_VC_Clear", 0.1, 0.0, 0.75),
}
GLASS = plain_material("MAT_Glass", (1, 1, 1), 0.05, alpha=0.18)
VISOR = plain_material("MAT_PixiVisor", (0.0065, 0.0021, 0.02), 0.25)
OUTLINE = plain_material("MAT_PixiOutline", (0.0080, 0.0030, 0.0262), 1.0, single_sided=True)  # night, unlit


def base_colour(material, p):
    """Linear RGB of a library material, averaging the wood-grain ramp when the colour is procedural."""
    if p.inputs["Base Color"].is_linked:
        ramp = node_of(material, "VALTORGB")
        if ramp:
            cs = [e.color for e in ramp.color_ramp.elements]
            return tuple(sum(c[i] for c in cs) / len(cs) for i in range(3))
    return tuple(p.inputs["Base Color"].default_value)[:3]


def classify(material):
    """-> (export material, linear rgb for the vertex colour or None)."""
    name = material.name
    if not name.startswith("XRS_"):
        return material, None  # Poly Haven: keep its colour texture
    if name.startswith("XRS_PixiOutline"):
        return OUTLINE, None
    if name.startswith("XRS_PixiVisor"):
        return VISOR, None
    emission = node_of(material, "EMISSION")
    p = node_of(material, "BSDF_PRINCIPLED")
    if p is None and emission is not None:
        return VC["glow"], tuple(min(1.0, c) for c in tuple(emission.inputs["Color"].default_value)[:3])
    if p is None:
        return VC["matte"], (0.8, 0.8, 0.8)
    rgb = base_colour(material, p)
    if p.inputs["Transmission Weight"].default_value > 0.5:
        return GLASS, None
    if p.inputs["Alpha"].default_value < 0.99:
        return VC["clear"], rgb
    if p.inputs["Metallic"].default_value >= 0.5:
        return VC["metal"], rgb
    return VC["matte"], rgb


def remap_materials(o):
    me = o.data
    plan = [classify(m) if m else (VC["matte"], (0.8, 0.8, 0.8)) for m in me.materials] or [(VC["matte"], (0.8,) * 3)]
    if o.name.startswith(("Pixi_Hero", "PixiFace_")):  # Pixi: body (shell, visor, outline) + one face = 4 draws
        plan = [(VC["matte"], rgb) if new is VC["metal"] else (new, rgb) for new, rgb in plan]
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

# Poly Haven copies (potted_plant_02_pot.001, .002 ...) share one material each: one draw, not three
for o in objs:
    if o.type == "MESH":
        for slot in o.material_slots:
            m = slot.material
            if m and not m.name.startswith(("XRS_", "MAT_")) and m.name[-4:-3] == "." and m.name[-3:].isdigit():
                original = bpy.data.materials.get(m.name[:-4])
                if original:
                    slot.material = original

for m in bpy.data.materials:
    if not m.users or m.name.startswith(("XRS_", "MAT_")) or not m.use_nodes:
        continue
    p = node_of(m, "BSDF_PRINCIPLED")
    if p is None:
        continue
    for socket in ("Normal", "Roughness", "Metallic"):
        for link_ in list(p.inputs[socket].links):
            m.node_tree.links.remove(link_)
    p.inputs["Roughness"].default_value = 0.55
    for n in list(m.node_tree.nodes):
        if n.type == "NORMAL_MAP":
            m.node_tree.nodes.remove(n)
    size = next((s for prefix, s in TEXTURE_SIZE.items() if m.name.startswith(prefix)), 512)
    for n in m.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and n.image.size[0] > size:
            n.image.scale(size, size * n.image.size[1] // n.image.size[0])

# ----------------------------------------------------------------- 6. join per group and export
def join(members, name):
    select_only(members, members[0])
    if len(members) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def set_origin(o, point=None):
    select_only([o])
    if point is None:
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    else:
        bpy.context.scene.cursor.location = point
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")


report = []


def export(objects, filename):
    for i, o in enumerate(objects):
        try:
            o.name
        except ReferenceError:
            raise RuntimeError(f"{filename}: item {i} of {len(objects)} was removed")
    select_only(objects)
    path = os.path.join(OUT, filename)
    kwargs = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_extras=True,
                  export_yup=True, export_cameras=False, export_lights=False, export_image_format="JPEG")
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError:
        kwargs.pop("export_image_format")
        bpy.ops.export_scene.gltf(**kwargs)
    meshes = [o for o in objects if o.type == "MESH"]
    t, draws = sum(tris(o) for o in meshes), sum(len(o.data.materials) for o in meshes)
    report.append((filename, t, draws, os.path.getsize(path)))
    log(filename, "nodes", len(objects), "triangles", t, "draws", draws, "bytes", os.path.getsize(path))


meshes_by_group = {g: [] for g in GROUPS}
for o in objs:
    if o.type == "MESH":
        g = group_cache.get(o.name)
        if g is None:
            raise RuntimeError(f"no group for {o.name}")
        meshes_by_group[g].append(o)
snaps_by_group = {g: [] for g in GROUPS}
for o in objs:
    if o.type == "EMPTY" and o.name.endswith("_SnapPoint"):
        snaps_by_group[group_cache[o.name]].append(o)

for group in GROUPS:
    members = meshes_by_group[group]
    for o in sorted(members, key=tris, reverse=True)[:6]:
        log("  heavy", group, o.name, tris(o))
    if group == "pixi":
        for o in members:
            o.matrix_world = pixi_inverse @ o.matrix_world
        faces = [join(face_parts[f], f"Face_{f}") for f in ("happy", "curious", "careful")]
        body = join([o for o in members if o not in sum(face_parts.values(), [])], "Pixi_Body")
        for node in [body, *faces]:
            set_origin(node, Vector((0, 0, 0)))
        export([body, *faces], "pixi.glb")
        continue
    nodes = []
    for node_name, predicate in NAMED.get(group, {}).items():
        picked = [o for o in members if predicate(o.name)]
        if not picked:
            raise RuntimeError(f"{group}: nothing matches {node_name}")
        members = [o for o in members if o not in picked]
        node = join(picked, node_name)
        set_origin(node, pivot_points.get(node_name))
        nodes.append(node)
    static = join(members, f"{group}_static")
    export([static, *nodes, *snaps_by_group[group], *extras[group]], f"{group}.glb")

total_t = sum(r[1] for r in report)
total_d = sum(r[2] for r in report)
log("TOTAL triangles", total_t, "draws", total_d, "bytes", sum(r[3] for r in report))
