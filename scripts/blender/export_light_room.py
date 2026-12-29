"""Headset-ready Chalk & ink classroom for Light and Mirrors: two unlit meshes with the room's light baked in.

Run by build-light-room.sh on the scene that build_light_lab.py saves (never saves it back):
  blender -b tmp/light/light_lab.blend --python scripts/blender/export_light_room.py -- <out_dir> [--samples 96]
Writes light-room.glb with nodes Room and Benches. The experiments are not here: the app draws them on ink boards,
one on each bench, because the child moves them. Bench places match STATIONS in apps/web/lib/lightPlaces.ts.
The scene's own exposure and contrast are baked into the pictures, so the app shows the approved look, a little brighter.
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(ARGS[0])
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 96
os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene
objs = bpy.data.objects
CAPS = {"PH_Books": 1600, "PH_Microscope": 2500, "PH_CeilingFan": 1500, "PH_Stool": 1500, "PH_WallClock": 900,
        "PH_Shelves_R": 1600}
LIFT = {"Ceiling_Fill": 1.7, "Wall_Wash": 1.35, "Bench_Pool": 0.8}  # a little brighter: the beams now sit on ink boards


def root(o):
    while o.parent:
        o = o.parent
    return o


def static(o):
    """The room and the benches; no experiments, Pixi, arrows or leafy plants (385,000 triangles)."""
    names = [o.name, o.parent.name if o.parent else ""]
    if any(n.startswith(("PH_Plant", "Pixi")) for n in names) or root(o).name.startswith("PH_Plant"):
        return False
    return o.users_collection and (o.users_collection[0].name == "00_Environment" or "_Bench" in o.name)


for o in objs:
    if o.type == "LIGHT":
        for key, k in LIFT.items():
            if o.name.startswith(key):
                o.data.energy *= k
        if o.name.startswith("S") and "_Root" in root(o).name:
            o.hide_render = True  # the experiments' own small lamps

# a sixth bench where the pedestals stood
s2, s6 = objs["S2_Root"].matrix_world.copy(), objs["S6_Root"].matrix_world.copy()
s6.translation = Vector((-1.0, -4.0, 0.0))
extra = []
for o in [o for o in objs if o.name.startswith("S2_Bench") and o.type == "MESH"]:
    c = o.copy()
    c.data = o.data.copy()
    c.parent = None
    c.matrix_world = s6 @ s2.inverted() @ o.matrix_world
    c.name = o.name.replace("S2_", "S6_")
    scene.collection.objects.link(c)
    extra.append(c)
bpy.context.view_layer.update()

keep = [o for o in objs if o.type in ("MESH", "CURVE") and (o in extra or (static(o) and not o.hide_render))]
glass = bpy.data.materials.new("Daylight")
glass.use_nodes = True
glass.node_tree.nodes.clear()
em = glass.node_tree.nodes.new("ShaderNodeEmission")
em.inputs["Color"].default_value = (0.55, 0.78, 1.0, 1)
em.inputs["Strength"].default_value = 1.6
glass.node_tree.links.new(em.outputs[0], glass.node_tree.nodes.new("ShaderNodeOutputMaterial").inputs[0])

dg = bpy.context.evaluated_depsgraph_get()
parts = {"Room": [], "Benches": []}
SHELL = {"Floor": (0, 0, 1), "Ceiling": (0, 0, -1), "Wall_Back": (0, -1, 0), "Wall_Right": (-1, 0, 0), "Wall_Front": (0, 1, 0),
         "Wall_Left": None}
for o in keep:
    for m in o.modifiers:
        if m.type == "BEVEL":
            m.show_viewport = m.show_render = False
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for o in keep:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg, preserve_all_data_layers=True)
    if not me.polygons:
        continue
    n = bpy.data.objects.new("K_" + o.name, me)
    n.matrix_world = o.matrix_world
    scene.collection.objects.link(n)
    if o.name.startswith("Window") and "Glass" in o.name:
        me.materials.clear()
        me.materials.append(glass)
    cap = next((v for k, v in CAPS.items() if root(o).name.startswith(k)), None)
    if cap:
        family = [p for p in keep if root(p) == root(o)]
        total = sum(len(p.evaluated_get(dg).data.polygons) * 1.6 for p in family) or 1
        if total > cap:
            d = n.modifiers.new("Cap", "DECIMATE")
            d.ratio = max(0.004, cap / total)
    side = next((v for k, v in SHELL.items() if o.name.startswith(k)), None)
    if side:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.dot(Vector(side)) < 0.5], context="FACES")
        bm.to_mesh(me)
        bm.free()
    parts["Benches" if "_Bench" in o.name else "Room"].append(n)

# the originals and the experiments no longer count, for light or shadow
made = {n for ns in parts.values() for n in ns}
for o in objs:
    if o.type in ("MESH", "CURVE", "FONT") and o not in made:
        o.hide_render = True
        o.hide_viewport = True

joined = {}
for name, ns in parts.items():
    bpy.ops.object.select_all(action="DESELECT")
    for n in ns:
        n.select_set(True)
        bpy.context.view_layer.objects.active = n
        for m in list(n.modifiers):
            bpy.context.view_layer.objects.active = n
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    o.name = o.data.name = name
    # keep each part's own texture layout as active for reading, and bake into a new one
    bake = o.data.uv_layers.new(name="Bake")
    o.data.uv_layers.active = bake
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0012, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    joined[name] = o
    o.data.calc_loop_triangles()
    print("EXPORT", name, len(o.data.loop_triangles), "triangles", flush=True)

for m in bpy.data.materials:  # shine depends on where you stand, so it is left out; metal would bake black
    if m.use_nodes:
        for node in m.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                for link in list(node.inputs["Metallic"].links):
                    m.node_tree.links.remove(link)
                node.inputs["Metallic"].default_value = 0
# The wood floor's bounce turns chalk walls brown; the app needs them to read as chalk.
scene.view_settings.exposure = -0.38
scene.view_settings.use_white_balance = True
scene.view_settings.white_balance_temperature = 5700
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.use_motion_blur = False
b = scene.render.bake
b.use_pass_glossy = False
b.margin = 6
for name, o in joined.items():
    size = 4096 if name == "Room" else 2048
    img = bpy.data.images.new(f"{name}_bake", size, size, float_buffer=True, is_data=False)
    for slot in o.material_slots:
        m = slot.material
        if not m:
            continue
        m.use_nodes = True
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = img
        m.node_tree.nodes.active = t
        for x in m.node_tree.nodes:
            x.select = x == t
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="COMBINED")
    path = os.path.join(OUT, f"{name}.png")
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    img.save_render(path, scene=scene)  # applies the scene's exposure and contrast
    print("EXPORT baked", name, flush=True)
    done = bpy.data.materials.new(f"MAT_{name}_Baked")
    done.use_nodes = True
    nt = done.node_tree
    bsdf = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path)
    nt.links.new(t.outputs[0], bsdf.inputs["Base Color"])
    o.data.materials.clear()
    o.data.materials.append(done)
    for p in o.data.polygons:
        p.material_index = 0
    for layer in [x.name for x in o.data.uv_layers if x.name != "Bake"]:
        o.data.uv_layers.remove(o.data.uv_layers[layer])
    for layer in list(o.data.color_attributes):
        o.data.color_attributes.remove(layer)

bpy.ops.object.select_all(action="DESELECT")
for o in joined.values():
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "light-room.glb"), export_format="GLB", use_selection=True,
                          export_yup=True, export_normals=False, export_image_format="WEBP", export_image_quality=88,
                          export_materials="EXPORT", export_cameras=False, export_lights=False)
print("EXPORT done", flush=True)
