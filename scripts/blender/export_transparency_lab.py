"""Export the Transparency Lab scene to Quest-ready GLBs.

Opens the authored scene (never saves it) and writes, into <out_dir>:
  room.glb       room, table, wall board, bookcase, books, plants, globe: one static mesh, one primitive per material
  props.glb      the lesson objects as separate named nodes (sheets, stands, glass, water, mug, cubes, acrylic sheet)
                 plus empty nodes marking where the three cars and the torch stand
  toy-car.glb    one toy car, canonical (origin at the floor contact, facing +X in Blender), placed three times in the app
  torch.glb      the torch, canonical (origin at the base, head along +X in Blender)
  window-view.jpg the garden HDRI tone-mapped to a 2048 x 1024 equirect JPEG for the view through the window

Run:
  blender -b "<scene>/transparency_lab_xr.blend" -P scripts/blender/export_transparency_lab.py -- <out_dir>

Source scene: E:/My Works/TurboTHR/XR-School-Projects/transparency-scene-claude (built by its scripts/build_scene.py).
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
os.makedirs(OUT, exist_ok=True)
TEXTURE_SIZE = 1024
log = lambda *a: print('EXPORT', *a)


def select_only(objects, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objects[0] if objects else None)


def realise(objects):
    """Make meshes single-user and apply modifiers so joins and exports see the final shape."""
    meshes = [o for o in objects if o.type == 'MESH']
    if not meshes:
        return meshes
    select_only(meshes)
    bpy.ops.object.make_single_user(object=True, obdata=True)
    for o in meshes:
        select_only([o])
        if o.modifiers:
            bpy.ops.object.convert(target='MESH')
    return meshes


def unparent_keep(objects):
    for o in objects:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw


def join(objects, name):
    objects = [o for o in objects if o.type == 'MESH']
    select_only(objects, objects[0])
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    return o


def decimate(o, ratio):
    m = o.modifiers.new('Decimate', 'DECIMATE'); m.ratio = ratio
    select_only([o]); bpy.ops.object.modifier_apply(modifier=m.name)


def tris(o):
    o.data.calc_loop_triangles(); return len(o.data.loop_triangles)


# ----------------------------------------------------------------- materials glTF can carry
def principled_of(m):
    return next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.use_nodes else None


def flatten_material(m):
    """Bake tint-multiply nodes into a 1K copy of the colour texture, drop the roughness math,
    and connect Principled straight to the output (removes the Cycles light-path trick)."""
    nt = m.node_tree; N = nt.nodes; L = nt.links
    p = principled_of(m)
    if not p:
        return
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    L.new(p.outputs['BSDF'], out.inputs['Surface'])
    base = p.inputs['Base Color']
    if base.is_linked:
        src = base.links[0].from_node
        if src.type == 'MIX' and src.blend_type == 'MULTIPLY':
            image_node = next((l.from_node for l in src.inputs['A'].links), None)
            tint = list(src.inputs['B'].default_value)[:3]
            while image_node is not None and image_node.type != 'TEX_IMAGE':
                image_node = next((l.from_node for i in image_node.inputs for l in i.links), None)
            if image_node is not None and image_node.image:
                img = image_node.image.copy(); img.name = f'{m.name}_baked'
                if img.size[0] > TEXTURE_SIZE:
                    img.scale(TEXTURE_SIZE, TEXTURE_SIZE)
                px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32); img.pixels.foreach_get(px)
                px = px.reshape(-1, 4); px[:, :3] *= np.array(tint, dtype=np.float32); img.pixels.foreach_set(px.ravel())
                image_node.image = img
                L.new(image_node.outputs['Color'], base)
    rough = p.inputs['Roughness']
    if rough.is_linked:
        for l in list(rough.links): L.remove(l)
        rough.default_value = 0.5
    # Keep normal maps but at 1K
    for n in N:
        if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] > TEXTURE_SIZE:
            n.image.scale(TEXTURE_SIZE, TEXTURE_SIZE)


for m in bpy.data.materials:
    if m.users:
        flatten_material(m)

# The wall behind the start view glows softly in the render file; in VR it is just a wall.
if 'SM_WallBehindCamera' in bpy.data.objects:
    bpy.data.objects['SM_WallBehindCamera'].material_slots[0].material = bpy.data.materials['MAT_WallPlaster']

# Globe: the render file uses procedural noise, which glTF cannot carry. Paint continents as vertex colours.
globe = bpy.data.objects.get('SM_Globe')
if globe:
    me = globe.data
    col = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co.normalized()
            land = math.sin(v.x * 4.1 + 1.3) * math.cos(v.y * 3.7) + 0.6 * math.sin(v.z * 5.3 + v.x * 2.1)
            col.data[li].color = (0.27, 0.5, 0.14, 1) if land > 0.55 else (0.55, 0.43, 0.2, 1) if land > 0.45 else (0.05, 0.3, 0.72, 1)
    p = principled_of(globe.material_slots[0].material)
    nt = globe.material_slots[0].material.node_tree
    for l in list(p.inputs['Base Color'].links): nt.links.remove(l)
    attr = nt.nodes.new('ShaderNodeVertexColor'); attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], p.inputs['Base Color'])


# ----------------------------------------------------------------- fewer materials, fewer draw calls
def paint_vertex_colour(o, rgb):
    """Give every corner of a mesh one colour, so it can share a vertex-colour material with others."""
    me = o.data
    col = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for item in col.data:
        item.color = (*rgb, 1)


def vertex_colour_material(name, roughness=0.5, metallic=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = principled_of(m)
    attr = m.node_tree.nodes.new('ShaderNodeVertexColor'); attr.layer_name = 'Col'
    m.node_tree.links.new(attr.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = roughness; p.inputs['Metallic'].default_value = metallic
    return m


def colour_of(material):
    p = principled_of(material)
    emission = list(p.inputs['Emission Color'].default_value)[:3]
    strength = p.inputs['Emission Strength'].default_value
    base = list(p.inputs['Base Color'].default_value)[:3]
    return [min(1.0, c) for c in emission] if strength > 0.5 else base


# The wall board's small diagram pieces use six materials; one vertex-colour material draws them all at once.
icons = vertex_colour_material('MAT_BoardIcons', roughness=0.45)
for o in bpy.data.collections['COL_Board'].all_objects:
    if o.type == 'MESH' and o.name.startswith('SM_Icon_'):
        paint_vertex_colour(o, colour_of(o.material_slots[0].material))
        o.material_slots[0].material = icons
# The globe's brass stand joins the globe's own vertex-colour material.
if globe:
    for name in ('SM_Globe_Base', 'SM_Globe_Stem', 'SM_Globe_Meridian'):
        part = bpy.data.objects.get(name)
        if part:
            paint_vertex_colour(part, (0.8, 0.6, 0.3))
            part.material_slots[0].material = globe.material_slots[0].material
# Two copies of the same small plant share one material.
if 'potted_plant_04' in bpy.data.materials:
    for o in bpy.data.objects:
        for slot in getattr(o, 'material_slots', []):
            if slot.material and slot.material.name.startswith('potted_plant_04.'):
                slot.material = bpy.data.materials['potted_plant_04']

# ----------------------------------------------------------------- export helper
def export(objects, filename):
    select_only(objects)
    path = os.path.join(OUT, filename)
    kwargs = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_extras=True,
                  export_yup=True, export_cameras=False, export_lights=False, export_image_format='JPEG')
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError:
        kwargs.pop('export_image_format'); bpy.ops.export_scene.gltf(**kwargs)
    total = sum(tris(o) for o in objects if o.type == 'MESH')
    log(filename, 'objects', len(objects), 'triangles', total, 'bytes', os.path.getsize(path))


def collection_objects(name):
    return list(bpy.data.collections[name].all_objects)


# ----------------------------------------------------------------- toy car (canonical) and car spots
car_root = bpy.data.objects['SM_ToyCar_BehindClear']
spots = []
for name in ('SM_ToyCar_BehindClear', 'SM_ToyCar_BehindFrosted', 'SM_ToyCar_BehindRed'):
    root = bpy.data.objects[name]
    root.name = name + '_source'  # free the name first, or Blender suffixes the marker with .001
    spot = bpy.data.objects.new(name, None)  # an empty marker in props.glb where this car stands
    bpy.data.collections['COL_Props'].objects.link(spot)
    spot.matrix_world = root.matrix_world.copy()
    for k, v in root.items():
        spot[k] = v
    spots.append(spot)
    if root is not car_root:
        for child in list(root.children_recursive): bpy.data.objects.remove(child, do_unlink=True)
car_root.matrix_world = Matrix.Identity(4)
bpy.context.view_layer.update()
car_parts = realise(list(car_root.children_recursive))
unparent_keep(car_parts)
car = join(car_parts, 'ToyCar')
bpy.context.scene.cursor.location = (0, 0, 0)
select_only([car]); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
car['xr_role'] = 'hidden_object'
export([car], 'toy-car.glb')
for o in [car] + [bpy.data.objects[n + '_source'] for n in ('SM_ToyCar_BehindClear', 'SM_ToyCar_BehindFrosted', 'SM_ToyCar_BehindRed')]:
    bpy.data.objects.remove(o, do_unlink=True)

# ----------------------------------------------------------------- torch (canonical) and its home marker
torch_root = bpy.data.objects['SM_Torch']
home = bpy.data.objects.new('TorchHome', None); bpy.data.collections['COL_Props'].objects.link(home)
home.matrix_world = torch_root.matrix_world.copy()
for k, v in torch_root.items():
    home[k] = v
torch_root.matrix_world = Matrix.Identity(4)
bpy.context.view_layer.update()
torch_parts = realise([c for c in torch_root.children_recursive if c.type == 'MESH'])
unparent_keep(torch_parts)
torch = join(torch_parts, 'Torch')
select_only([torch]); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
torch['xr_role'] = 'light_source'
lens = next(c for c in torch_root.children_recursive if c.type == 'LIGHT' and c.name == 'LGT_Torch_Spot')
torch['lens_offset_m'] = [round(v, 4) for v in lens.matrix_world.translation]  # in canonical Blender space
export([torch], 'torch.glb')
for o in [torch, torch_root] + [c for c in bpy.data.objects if c.type == 'LIGHT']:
    if o.name in bpy.data.objects:
        bpy.data.objects.remove(o, do_unlink=True)

# ----------------------------------------------------------------- lesson props
props = [o for o in collection_objects('COL_Props') if o.parent is None]
for stand in ('Clear', 'Frosted', 'Red'):
    parts = [bpy.data.objects[f'SM_Stand{stand}_{p}'] for p in ('Base', 'Foot_-0.13', 'Foot_0.13', 'SlotLip')]
    base_props = dict(parts[0].items())
    realise(parts)
    joined = join(parts, f'SM_Stand{stand}')  # origin stays at the base
    for k, v in base_props.items():
        joined[k] = v
mug = bpy.data.objects['SM_FrostedMug']
handle = bpy.data.objects['SM_FrostedMug_Handle']
mug_props = dict(mug.items())
realise([mug, handle]); unparent_keep([handle])
mug = join([mug, handle], 'SM_FrostedMug')
for k, v in mug_props.items():
    mug[k] = v
props = [o for o in collection_objects('COL_Props') if o.parent is None]
realise(props)
export(props, 'props.glb')

# ----------------------------------------------------------------- static room
static = []
for name in ('COL_Room', 'COL_Table', 'COL_Board', 'COL_Dressing'):
    static += collection_objects(name)
static_meshes = realise(static)
unparent_keep(static_meshes)
for o in static_meshes:
    n = o.name.lower()
    if n.startswith('book_encyclopedia'):
        decimate(o, 0.08)
    elif 'potted_plant' in n and tris(o) > 3000:
        decimate(o, max(0.12, 3000 / tris(o)))
room = join(static_meshes, 'Room')
room['xr_role'] = 'set_dressing'
export([room], 'room.glb')

# ----------------------------------------------------------------- window view
world = bpy.context.scene.world
env = next((n for n in world.node_tree.nodes if n.type == 'TEX_ENVIRONMENT' and n.image), None)
if env:
    img = env.image.copy(); img.scale(2048, 1024)
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Base Contrast'; scene.view_settings.exposure = 0.0
    scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 85
    img.save_render(os.path.join(OUT, 'window-view.jpg'), scene=scene)
    log('window-view.jpg', os.path.getsize(os.path.join(OUT, 'window-view.jpg')))
log('DONE')
