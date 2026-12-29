"""Headset-ready copy of the hill lake: few, simple shapes with sunlight and sun shadows baked into vertex colours.

Used by build_light_world.py --kit, never run by itself. The runtime draws every node unlit, so the flipped copy that
makes the lake's reflection has exactly the right light, and nothing costs a lamp or a shadow map.
Nodes: World_Near, World_Far (reflected), LakeProps (boat and jetty, reflected), Road (also seen in the road mirror), Bus, Ambulance (also seen in the
scooter mirror), Scooter, HeroLeaf (tips).
"""
import os

import bpy
import xrs_style as xs
from mathutils import Vector

SKIP = ("Lake_Water", "Lake_Normal", "Lake_Angle", "Lake_Ripple", "LakeRay", "Rain", "Sunbeam", "Sunspot", "Umbrella",
        "Arrow_", "Bend_Mirror", "Scoot_Mirror", "Pixi",
        "Cooker_", "Kettle")  # the app moves these itself
SUN_LIGHT, SKY, GROUND_LIGHT = Vector((1.02, .95, .80)), Vector((.40, .47, .58)), Vector((.30, .31, .26))
REFLECT_FROM = 17.0  # Blender y: everything beyond this is seen in the lake


def simplify_shapes():
    """Fewer sides and no bevels; the full versions stay for the pictures."""
    box, cyl, sphere, torus, lathe, tube = xs.box, xs.cyl, xs.sphere, xs.torus, xs.lathe, xs.tube
    xs.box = lambda *a, **k: box(*a, **{**k, "bev": 0})
    xs.cyl = lambda *a, **k: cyl(*a, **{**k, "bev": 0, "seg": min(k.get("seg", 12), 12)})
    xs.sphere = lambda *a, **k: sphere(*a, **{**k, "sub": 0, "seg": min(k.get("seg", 12), 12)})
    xs.torus = lambda *a, **k: torus(*a, **{**k, "seg": 28, "minor": 6})
    xs.lathe = lambda name, prof, *a, **k: lathe(name, prof if len(prof) < 16 else prof[::4] + [prof[-1]], *a, **{**k, "seg": min(k.get("seg", 12), 12)})

    def thin(*a, **k):
        o = tube(*a, **{**k, "resolution": 3})
        o.data.bevel_resolution = 1
        return o
    xs.tube = thin


def albedo(m):
    for n in m.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            return Vector(n.inputs["Base Color"].default_value[:3]), False
        if n.type == "EMISSION":
            return Vector(n.inputs["Color"].default_value[:3]), True
    return Vector((.5, .5, .5)), False


def node_of(o, centre):
    if o.name.startswith(("Bus", "Wheel")) and abs(centre.x - 28.6) < 5 and abs(centre.y + 2.9) < 3:
        return "Bus"
    if o.name.startswith("Amb"):
        return "Ambulance"
    if o.name.startswith("Scoot_"):
        return "Scooter"
    if o.name == "HeroLeaf":
        return "HeroLeaf"
    if o.name.startswith(("Boat", "Jetty")):
        return "LakeProps"
    if o.name.startswith(("Road_", "Parapet", "Bend_Rock")) and centre.y > -32:
        return "Road"
    return "World_Far" if centre.y > REFLECT_FROM else "World_Near"


def export(out, sun):
    dg = bpy.context.evaluated_depsgraph_get()
    scene = bpy.context.scene
    lit = {}

    def sunny(p, n):
        key = (round(p.x, 1), round(p.y, 1), round(p.z, 1), round(n.x), round(n.y), round(n.z))
        if key not in lit:
            lit[key] = 0.0 if scene.ray_cast(dg, p + n * .06 + sun * .12, sun, distance=120)[0] else 1.0
        return lit[key]

    build = {k: ([], [], {}) for k in ("World_Near", "World_Far", "LakeProps", "Road", "Bus", "Ambulance", "Scooter", "HeroLeaf")}
    for o in list(bpy.data.objects):
        if o.type not in ("MESH", "CURVE") or o.hide_render or o.name.startswith(SKIP) or not o.users_collection:
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        if not me or not me.polygons:
            ev.to_mesh_clear()
            continue
        mw = o.matrix_world
        n3 = mw.to_3x3().inverted().transposed()
        ground = o.name == "Land_Ground"
        plant = o.name.startswith(("Grass", "Flower", "Tree_Leaf"))
        far_away = o.name.startswith(("Land_Ridge", "Cloud", "House", "Temple"))
        mats = [albedo(m) if m else (Vector((.5, .5, .5)), False) for m in me.materials] or [(Vector((.5, .5, .5)), False)]
        paint = me.color_attributes.get("Col")
        centre = sum((mw @ Vector(c) for c in o.bound_box), Vector()) / 8
        one = None if ground else node_of(o, centre)
        base = sunny(mw.translation + Vector((0, 0, .3)), Vector((0, 0, 1))) if plant and not o.name.startswith("Tree") else None
        world = [mw @ v.co for v in me.vertices]
        vn = [(n3 @ v.normal).normalized() for v in me.vertices]
        for p in me.polygons:
            pts = [world[i] for i in p.vertices]
            if ground:
                if max(q.z for q in pts) < -.25:
                    continue  # the lake bed would hide the reflection
                node = "World_Far" if sum(q.y for q in pts) / len(pts) > REFLECT_FROM else "World_Near"
            else:
                node = one
            verts, faces, weld = build[node]
            colour, glows = mats[min(p.material_index, len(mats) - 1)]
            fn = (n3 @ p.normal).normalized()
            face = []
            for i, q in zip(p.vertices, pts):
                n = vn[i] if p.use_smooth else fn
                c = Vector(paint.data[i].color[:3]) if paint else colour
                if not glows:
                    if o.name.startswith(("Grass", "Flower")):
                        up = min(1, max(0, (q.z - mw.translation.z) / (.3 * o.scale.z)))
                        light = SKY * (.55 + .45 * up) + SUN_LIGHT * base * (.35 + .4 * up)
                    else:
                        facing = n.dot(sun)
                        facing = abs(facing) * .85 if plant else max(0, facing)
                        shade = 1.0 if far_away or node == "Bus" else (sunny(q, n) if facing > .02 else 0)
                        t = .5 + .5 * n.z
                        light = GROUND_LIGHT.lerp(SKY, t) + SUN_LIGHT * facing * shade
                    if node == "Ambulance":
                        light = light.lerp(Vector((1, 1, 1)), .75)  # its front is in shade; keep the word easy to read
                    if o.name.startswith(("Boat_Flag", "Temple_Tower", "Temple_Flag")):
                        light = light.lerp(Vector((1, 1, 1)), .7)  # landmarks the lesson names must be bright from every side
                    c = Vector((c.x * light.x, c.y * light.y, c.z * light.z)) * 1.12
                key = (round(q.x, 3), round(q.y, 3), round(q.z, 3), round(c.x, 2), round(c.y, 2), round(c.z, 2))
                if key not in weld:
                    weld[key] = len(verts)
                    verts.append((q.copy(), c))
                face.append(weld[key])
            if len(set(face)) > 2:
                faces.append(face)
        ev.to_mesh_clear()

    baked = bpy.data.materials.new("MAT_VC_Baked")
    baked.use_nodes = True
    baked.use_backface_culling = False
    bsdf = next(n for n in baked.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    vc = baked.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    baked.node_tree.links.new(vc.outputs[0], bsdf.inputs["Base Color"])
    bpy.ops.object.select_all(action="DESELECT")
    made = []
    for name, (verts, faces, _w) in build.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata([v for v, _c in verts], [], faces)
        layer = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, (_v, c) in enumerate(verts):
            layer.data[i].color = (min(c.x, 1), min(c.y, 1), min(c.z, 1), 1)
        me.color_attributes.active_color = layer
        me.materials.append(baked)
        for old in [o for o in bpy.data.objects if o.name == name]:
            old.name += "_source"
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        o.select_set(True)
        made.append(o)
        print("EXPORT", name, "triangles", sum(len(f) - 2 for f in faces), "vertices", len(verts), flush=True)
    os.makedirs(out, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, "light-world.glb"), export_format="GLB", use_selection=True,
                              export_yup=True, export_normals=False, export_texcoords=False, export_apply=False,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT",
                              export_cameras=False, export_lights=False)
