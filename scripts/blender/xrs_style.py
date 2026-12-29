"""XR School design language, Blender side: tokens, the shared material library, Pixi and the marker.

Import from a kit script that lives in scripts/blender/:

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import xrs_style as xs

Rules live in docs/simulation-design/xr-school-design-language.md. This module is the "matching Blender
library used by the kit scripts" from section 7.2: a chapter changes a preset's colour only, never its
roughness, metalness, coat or transparency, and never defines a one-off material.
"""
import math

import bmesh
import bpy
from mathutils import Vector

# --------------------------------------------------------------------------- tokens (sections 3.1, 3.2)
BRAND = {
    "night": "#160A33", "night_raised": "#241452", "night_line": "#3D2A7A",
    "purple": "#7A2CFF", "purple_deep": "#4C1CC4", "purple_glow": "#B57BFF", "marker": "#FFB37A",
    "yellow": "#FFC300", "cyan": "#00D9FF", "pink": "#FF2E93", "paper": "#F6F1FF",
    "classroom_wall": "#8E6CFF",
}
SCIENCE = {
    "heat": "#FF6B00", "air": "#00D9FF", "force": "#FF2E93", "water": "#1F6BFF",
    "energy": "#FFC300", "life": "#3EE06B", "magnet": "#B8FF1F",
    "light": "#FFF4D6", "light_halo": "#FFD36B",
}
# The colours white light splits into (prism, rainbow, Newton's disc): physics, not brand tokens. Violet to red.
SPECTRUM = ["#8B3DFF", "#3D3DFF", "#1F8BFF", "#2FD15B", "#FFE11F", "#FF8A1F", "#FF2A2A"]

# Painted magnet poles (props, not glows); always paired with a printed N or S.
POLES = {"north": "#E5323E", "south": "#2F5BFF"}


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(colour, alpha=1.0):
    """'#RRGGBB' (sRGB) or an RGB(A) tuple in linear space -> linear RGBA tuple."""
    if isinstance(colour, str):
        h = colour.lstrip("#")
        return tuple(_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (alpha,)
    return tuple(colour[:3]) + (alpha,)


# --------------------------------------------------------------------------- material library (section 7.2)
PRESETS = {
    #                metallic rough coat  extras                                   default colour
    "chrome":        dict(metallic=1.0, rough=0.06, coat=0.0, aniso=0.3, colour="#F2F2F7"),
    "brushed_metal": dict(metallic=1.0, rough=0.30, coat=0.0, aniso=0.6, colour="#C9CDD6"),
    "painted_metal": dict(metallic=0.3, rough=0.28, coat=1.0, bump=(220, 0.02), colour=BRAND["purple"]),
    "glass":         dict(metallic=0.0, rough=0.0, coat=0.0, transmission=1.0, ior=1.5, colour="#FFFFFF"),
    "wood":          dict(metallic=0.0, rough=0.58, coat=0.08, colour="#D9954F", dark="#8A4B22"),
    "plastic":       dict(metallic=0.0, rough=0.22, coat=0.6, colour=BRAND["yellow"]),
    "fabric":        dict(metallic=0.0, rough=0.85, coat=0.0, sheen=1.0, bump=(400, 0.25), colour=BRAND["pink"]),
    "soil":          dict(metallic=0.0, rough=0.95, coat=0.0, bump=(60, 0.6), colour="#4A2E1F"),
    "water":         dict(metallic=0.0, rough=0.0, coat=0.0, transmission=1.0, ior=1.33, colour="#66C7FF"),
    "ceramic":       dict(metallic=0.0, rough=0.12, coat=1.0, colour=BRAND["cyan"]),
    "rubber":        dict(metallic=0.0, rough=0.62, coat=0.0, bump=(300, 0.03), colour="#2B2B33"),
}
_MATS = {}


def _new_principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"]


def _bump(m, bsdf, scale, strength, detail=6.0):
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = detail
    nt.links.new(tc.outputs["Object"], tex.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def _wood_grain(m, bsdf, light, dark, grain_scale):
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (grain_scale, grain_scale * 14, grain_scale)
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type, wave.bands_direction = "BANDS", "Y"
    wave.inputs["Scale"].default_value = 3
    wave.inputs["Distortion"].default_value = 14
    wave.inputs["Detail"].default_value = 4
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    lo, hi = rgba(dark), rgba(light)
    ramp.color_ramp.elements[0].color = tuple(hi[i] + (lo[i] - hi[i]) * 0.28 for i in range(3)) + (1.0,)
    ramp.color_ramp.elements[1].color = hi
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.025
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def mat(kind, colour=None, dark=None, grain_scale=1.0, label=None):
    """A library preset, optionally recoloured. Cached per (preset, colour)."""
    spec = PRESETS[kind]
    colour = colour or spec["colour"]
    key = (kind, colour, dark, grain_scale)
    if key in _MATS:
        return _MATS[key]
    name = "XRS_" + "".join(p.capitalize() for p in kind.split("_")) + (f"_{label}" if label else "")
    m, b = _new_principled(name)
    b.inputs["Base Color"].default_value = rgba(colour)
    b.inputs["Metallic"].default_value = spec["metallic"]
    b.inputs["Roughness"].default_value = spec["rough"]
    b.inputs["Coat Weight"].default_value = spec["coat"]
    b.inputs["Anisotropic"].default_value = spec.get("aniso", 0.0)
    b.inputs["Sheen Weight"].default_value = spec.get("sheen", 0.0)
    b.inputs["Transmission Weight"].default_value = spec.get("transmission", 0.0)
    b.inputs["IOR"].default_value = spec.get("ior", 1.45)
    if "bump" in spec:
        _bump(m, b, *spec["bump"])
    if kind == "wood":
        _wood_grain(m, b, colour, dark or spec["dark"], grain_scale)
    m["xrs_preset"] = kind
    _MATS[key] = m
    return m


def glow(colour, strength=3.0, label=None):
    """Emissive material. Only for science glows, the marker and Pixi's face and jet (section 7.3)."""
    key = ("glow", colour, strength)
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new("XRS_Glow_" + (label or colour.lstrip("#")))
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = rgba(colour)
    e.inputs["Strength"].default_value = strength
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], o.inputs[0])
    _MATS[key] = m
    return m


def glow_card(colour, strength=1.2, label=None):
    """Soft round additive card (radial falloff) for glow under the marker or a lit bulb."""
    key = ("card", colour, strength)
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new("XRS_GlowCard_" + (label or colour.lstrip("#")))
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Location"].default_value = (-1, -1, 0)
    mp.inputs["Scale"].default_value = (2, 2, 1)
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    ramp.color_ramp.interpolation = "EASE"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = rgba(colour)
    em.inputs["Strength"].default_value = strength
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    add = nt.nodes.new("ShaderNodeAddShader")
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mul.inputs[0])
    nt.links.new(mul.outputs[0], em.inputs["Strength"])
    nt.links.new(tr.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs[0])
    _MATS[key] = m
    return m


def beam_halo(colour, strength=1.2, label=None):
    """See-through glow sleeve round a light beam: bright along its middle, fading to nothing at its silhouette.

    Light chapter (sci-light): a beam is an unlit core tube plus this sleeve, so it reads punchy without bloom.
    """
    key = ("beam_halo", colour, strength)
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new("XRS_GlowBeam_" + (label or colour.lstrip("#")))
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.5
    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 2.2
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = rgba(colour)
    em.inputs["Strength"].default_value = strength
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(lw.outputs["Facing"], inv.inputs[1])
    nt.links.new(inv.outputs[0], pw.inputs[0])
    nt.links.new(pw.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    _MATS[key] = m
    return m


def flat(colour, label=None, rough=0.5):
    """Matte paint for walls, ceilings and printed boards (environment layer, section 3.4)."""
    key = ("flat", colour, rough)
    if key in _MATS:
        return _MATS[key]
    m, b = _new_principled("XRS_Paint_" + (label or colour.lstrip("#")))
    b.inputs["Base Color"].default_value = rgba(colour)
    b.inputs["Roughness"].default_value = rough
    _bump(m, b, 30, 0.04)
    _MATS[key] = m
    return m


# --------------------------------------------------------------------------- scene and geometry helpers
def collection(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


def link(obj, coll):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj


def assign(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    return obj


def bevel(obj, width, segments=3, harden=True):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.harden_normals = harden
    return obj


def subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = mod.render_levels = levels
    return obj


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def _finish(obj, name, coll, material, loc, rot):
    obj.name = name
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot)
    link(obj, coll)
    if material is not None:
        assign(obj, material)
    return obj


def box(name, size, loc, coll, material, rot=(0, 0, 0), bev=None):
    """Bevelled box. bev defaults to 3% of the smallest side (shape language 7.1)."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bev = min(size) * 0.03 if bev is None else bev
    if bev > 0:
        bevel(o, bev, 3)
        shade_smooth(o)  # a sharp box stays flat: smooth normals on 8 corners bend glass like a lens
    return _finish(o, name, coll, material, loc, rot)


def cyl(name, r, h, loc, coll, material, rot=(0, 0, 0), seg=48, r2=None, bev=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=seg)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, vertices=seg)
    o = bpy.context.object
    bev = min(r, h) * 0.06 if bev is None else bev
    if bev > 0:
        bevel(o, bev, 3)
    shade_smooth(o)
    return _finish(o, name, coll, material, loc, rot)


def sphere(name, r, loc, coll, material, scale=(1, 1, 1), rot=(0, 0, 0), sub=1, seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2)
    o = bpy.context.object
    o.scale = scale
    if sub:
        subsurf(o, sub)
    shade_smooth(o)
    return _finish(o, name, coll, material, loc, rot)


def torus(name, R, r, loc, coll, material, rot=(0, 0, 0), seg=64, minor=16):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=minor)
    o = bpy.context.object
    shade_smooth(o)
    return _finish(o, name, coll, material, loc, rot)


def lathe(name, profile, coll, material, loc=(0, 0, 0), rot=(0, 0, 0), seg=48, angle=math.tau, start=0.0):
    """Revolves a (radius, z) profile around Z. angle < tau leaves an open cut (cutaway exhibits)."""
    bm = bmesh.new()
    verts = [bm.verts.new((r * math.cos(start), r * math.sin(start), z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=angle,
                   steps=max(2, int(seg * angle / math.tau)), use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    shade_smooth(o)
    return _finish(o, name, coll, material, loc, rot)


def tube(name, points, radius, coll, material, closed=False, resolution=24, handle="AUTO"):
    """A round tube along a smooth Bezier path through `points` (wires, demo loops, cables)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 6
    cu.resolution_u = resolution
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = handle
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu)
    coll.objects.link(o)
    o.data.materials.append(material)
    return o


def points_along(curve_obj, count, offset=0.0):
    """World positions spaced evenly along an evaluated curve object."""
    from mathutils.geometry import interpolate_bezier
    sp = curve_obj.data.splines[0]
    bps = list(sp.bezier_points)
    segs = list(zip(bps, bps[1:] + ([bps[0]] if sp.use_cyclic_u else [])))
    pts = []
    for a, b in segs:
        pts.extend(interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, 32)[:-1])
    if not sp.use_cyclic_u:
        pts.append(bps[-1].co.copy())
    lengths = [0.0]
    for p, q in zip(pts, pts[1:]):
        lengths.append(lengths[-1] + (q - p).length)
    total = lengths[-1]
    out = []
    for i in range(count):
        target = ((i + offset) / count) * total
        j = max(k for k, L in enumerate(lengths) if L <= target)
        j = min(j, len(pts) - 2)
        seg = lengths[j + 1] - lengths[j] or 1e-6
        t = (target - lengths[j]) / seg
        local = pts[j].lerp(pts[j + 1], t)
        tangent = (pts[j + 1] - pts[j]).normalized()
        out.append((curve_obj.matrix_world @ local, curve_obj.matrix_world.to_3x3() @ tangent))
    return out


FONT_PATH = None  # set by a kit script to a local Nunito Black TTF (design language section 4)
_FONT = None


def print_label(name, text, size, loc, coll, material, rot=(0, 0, 0), depth=0.0008):
    """Text printed on an object (a pole letter on a magnet, N on a dial): Nunito 900, centred, as a mesh.

    The only words allowed in the 3D world are ones painted onto a model as part of it (section 4).
    """
    global _FONT
    if _FONT is None:
        _FONT = bpy.data.fonts.load(FONT_PATH) if FONT_PATH else bpy.data.fonts["Bfont Regular"]
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.font, cu.size = text, _FONT, size
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.extrude = depth / 2
    cu.resolution_u = 4  # printed letters stay light for Quest (the default 12 gives ~2k triangles a letter)
    tmp = bpy.data.objects.new(name + "_Text", cu)
    coll.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return _finish(o, name, coll, material, loc, rot)


def empty(name, loc, coll, rot=(0, 0, 0), size=0.05, kind="PLAIN_AXES"):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.empty_display_size = size
    coll.objects.link(e)
    e.location = loc
    e.rotation_euler = tuple(math.radians(a) for a in rot)
    return e


def parent(children, par):
    for c in children:
        mw = c.matrix_world.copy()
        c.parent = par
        c.matrix_parent_inverse = par.matrix_world.inverted()
        c.matrix_world = mw
    return par


def group(name, coll, loc=(0, 0, 0), rot_z=0.0):
    """An empty that a builder parents its parts to, then places with loc and rot_z (degrees)."""
    return empty(name, loc, coll, (0, 0, rot_z))


def yaw_towards(src, dst):
    """Degrees about Z that turn an object's local -Y (its front) from src to face dst."""
    d = Vector(dst) - Vector(src)
    return math.degrees(math.atan2(d.x, -d.y))


# --------------------------------------------------------------------------- Pixi (section 5)
_OUTLINE = None


def _outline_mat():
    global _OUTLINE
    if _OUTLINE:
        return _OUTLINE
    m = bpy.data.materials.new("XRS_PixiOutline")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = rgba(BRAND["night"])
    mx = nt.nodes.new("ShaderNodeMixShader")
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(geo.outputs["Backfacing"], mx.inputs[0])
    nt.links.new(em.outputs[0], mx.inputs[1])
    nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], o.inputs[0])
    _OUTLINE = m
    return m


def _outlined(o, hulls, width):
    """Inverted-hull outline: reversed, grown copy, invisible to secondary rays (one extra draw in VR)."""
    h = o.copy()
    h.data = o.data.copy()
    h.name = o.name + "_Outline"
    for c in o.users_collection:
        c.objects.link(h)
    bm = bmesh.new()
    bm.from_mesh(h.data)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(h.data)
    bm.free()
    assign(h, _outline_mat())
    d = h.modifiers.new("Grow", "DISPLACE")
    d.direction, d.mid_level = "NORMAL", 0.5
    d.strength = -2 * width / max(h.scale)
    for attr in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter",
                 "visible_shadow"):
        setattr(h, attr, False)
    hulls.append(h)
    return o


def _cut(o, keep):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return o


_VIS = dict(a=0.082, b=0.048, c=0.064, cy=-0.058)


def _visor_y(x, z, lift=0.0):
    k = 1 - (x / _VIS["a"]) ** 2 - (z / _VIS["c"]) ** 2
    return _VIS["cy"] - _VIS["b"] * math.sqrt(max(k, 0)) - lift


PIXI_EXPRESSIONS = {
    # Design language 5.2. brows: tilt (deg) of the left and right brow; lift: brow lift (one value, or left and
    # right); look: pupil offset (x, z); eyes: "open" or "closed" (happy arcs); mouth. Each face must read as itself
    # from 1 m away, so the differences are big on purpose (reviewed 2026-12-15: the first set looked alike).
    "happy":     dict(brows=(8, -8), lift=0.008, look=(0.0, -0.002), eyes="open", mouth="smile"),
    "curious":   dict(brows=(24, -4), lift=(0.014, -0.002), look=(0.009, 0.004), eyes="open", mouth="smirk"),
    "surprised": dict(brows=(0, 0), lift=0.016, look=(0.0, 0.0), eyes="open", mouth="o"),
    "careful":   dict(brows=(26, -26), lift=-0.004, look=(0.0, -0.004), eyes="open", mouth="flat"),
    "proud":     dict(brows=(8, -8), lift=0.012, look=(0.0, 0.0), eyes="closed", mouth="grin"),
}


def build_pixi(coll, loc, face_towards=None, expr="happy", pose="wave", name="Pixi"):
    """Pixi, 20 cm body, about 38 cm antenna to jet. pose: 'wave', 'point' (right hand forward) or 'rest'."""
    e = PIXI_EXPRESSIONS[expr]
    body_m = mat("plastic", BRAND["yellow"], label="PixiBody")
    cap_m = mat("plastic", BRAND["purple"], label="PixiCap")
    pod_m = mat("plastic", BRAND["pink"], label="PixiPod")
    visor_m, vb = _new_principled("XRS_PixiVisor")
    vb.inputs["Base Color"].default_value = rgba("#120726")
    vb.inputs["Roughness"].default_value = 0.32
    vb.inputs["Coat Weight"].default_value = 0.15
    pupil_m = glow("#0A0418", 1.0, "PixiPupil")  # unlit dark: part of the face set, so each face can move it
    eye_m = glow("#FFFFFF", 1.6, "PixiEye")
    glint_m = glow("#FFFFFF", 4.0, "PixiGlint")
    face_m = glow(BRAND["yellow"], 2.2, "PixiFace")
    tongue_m = glow(BRAND["pink"], 2.0, "PixiTongue")
    cheek_m = glow(BRAND["pink"], 1.6, "PixiCheek")
    tip_m = glow(BRAND["pink"], 5.0, "PixiTip")
    jet_m = glow(BRAND["cyan"], 4.0, "PixiJet")

    root = empty(name, (0, 0, 0), coll, size=0.1)
    hulls, parts = [], []
    n = name + "_"
    body = sphere(n + "Body", 0.1, (0, 0, 0), coll, body_m, scale=(1, 0.94, 0.98), sub=2)
    _outlined(body, hulls, 0.0045)
    parts.append(body)
    cap = sphere(n + "Cap", 0.104, (0, 0, 0), coll, cap_m, scale=(1, 0.96, 1.0), sub=0)
    _cut(cap, lambda co: co.z > 0.04)
    cap.modifiers.new("Solid", "SOLIDIFY").thickness = 0.007
    subsurf(cap, 2)
    parts.append(cap)
    visor = sphere(n + "Visor", 1.0, (0, _VIS["cy"], -0.004), coll, visor_m,
                   scale=(_VIS["a"], _VIS["b"], _VIS["c"]), sub=2)
    bpy.ops.object.select_all(action="DESELECT")
    visor.select_set(True)
    bpy.context.view_layer.objects.active = visor
    bpy.ops.object.transform_apply(scale=True)
    _outlined(visor, hulls, 0.003)
    parts.append(visor)
    lifts = e["lift"] if isinstance(e["lift"], tuple) else (e["lift"], e["lift"])
    for side in (-1, 1):
        ex, ez = side * 0.03, 0.006
        y = _visor_y(ex, ez)
        if e.get("eyes", "open") == "closed":
            # Closed happy eyes: an arch (upper half of a thin ring), no pupils.
            arc = torus(n + f"Eye{side}", 0.015, 0.0034, (ex, y - 0.002, ez - 0.004), coll, eye_m, rot=(90, 0, 0))
            _cut(arc, lambda co: co.y > -0.002)
            parts.append(arc)
        else:
            tall = 1.36 if expr.startswith("surprised") else 1.18
            parts.append(sphere(n + f"Eye{side}", 0.021, (ex, y + 0.004, ez), coll, eye_m, scale=(1, 0.38, tall)))
            px, pz = ex + e["look"][0], ez + e["look"][1]
            pr = 0.0075 if expr.startswith("surprised") else 0.0115
            parts.append(sphere(n + f"Pupil{side}", pr, (px, _visor_y(px, pz) - 0.0035, pz), coll, pupil_m,
                                scale=(1, 0.4, 1.15)))
            parts.append(sphere(n + f"Glint{side}", 0.0038, (px + 0.004, _visor_y(px, pz) - 0.006, pz + 0.005), coll,
                                glint_m))
        bz = 0.036 + lifts[0 if side < 0 else 1]
        brow = cyl(n + f"Brow{side}", 0.0035, 0.024, (side * 0.03, _visor_y(side * 0.03, bz) - 0.002, bz), coll,
                   face_m, bev=0)
        brow.rotation_euler = (0, math.radians(90 + side * e["brows"][0 if side < 0 else 1]), 0)
        parts.append(brow)
        parts.append(sphere(n + f"Cheek{side}", 0.008, (side * 0.056, _visor_y(side * 0.056, -0.018) - 0.002, -0.018),
                            coll, cheek_m, scale=(1.4, 0.4, 0.8)))
    mz = -0.026
    my = _visor_y(0, mz) - 0.002
    if e["mouth"] == "o":
        parts.append(torus(n + "Mouth", 0.0105, 0.0032, (0, my, mz - 0.004), coll, face_m, rot=(90, 0, 0)))
    elif e["mouth"] == "flat":
        m = cyl(n + "Mouth", 0.0032, 0.03, (0, my - 0.001, mz), coll, face_m, rot=(0, 90, 0), bev=0)
        parts.append(m)
    else:
        R = {"smile": 0.024, "grin": 0.027}.get(e["mouth"], 0.012)
        m = torus(n + "Mouth", R, 0.0032, (0.006 if e["mouth"] == "smirk" else 0, my, mz + 0.006), coll, face_m,
                  rot=(90, -14 if e["mouth"] == "smirk" else 0, 0))
        _cut(m, lambda co: co.y < 0.002)
        parts.append(m)
        if e["mouth"] in ("smile", "grin"):
            parts.append(sphere(n + "Tongue", 0.009, (0, my + 0.001, mz - 0.013), coll, tongue_m, scale=(1.3, 0.4, 0.6)))
    for side in (-1, 1):
        pod = cyl(n + f"EarPod{side}", 0.03, 0.032, (side * 0.101, 0, 0.004), coll, pod_m, rot=(0, 90, 0), bev=0.007)
        _outlined(pod, hulls, 0.003)
        parts.append(pod)
    stem = cyl(n + "Antenna", 0.0038, 0.07, (0.012, 0, 0.132), coll, mat("chrome"), rot=(0, 16, 0), bev=0)
    parts.append(stem)
    parts.append(sphere(n + "AntennaTip", 0.016, (0.023, 0, 0.17), coll, tip_m))
    if pose == "wave":
        hands = (((0.14, -0.035, 0.085), -28), ((-0.135, -0.04, -0.05), 10))
    elif pose == "point":
        hands = (((0.13, -0.11, 0.01), -70), ((-0.135, -0.04, -0.05), 10))
    else:  # rest: both hands just off the body's sides, a little low (they read as Pixi's, not as stray blobs)
        hands = (((0.122, -0.03, -0.05), -12), ((-0.122, -0.03, -0.05), 12))
    for i, (pos, rot) in enumerate(hands):
        h = sphere(n + f"Hand{i}", 0.03, pos, coll, cap_m, scale=(0.85, 0.7, 1.15), rot=(0, rot, 0), sub=2)
        _outlined(h, hulls, 0.003)
        parts.append(h)
    parts.append(cyl(n + "Jet", 0.034, 0.085, (0, 0, -0.14), coll, jet_m, rot=(180, 0, 0), r2=0.002, bev=0))
    parts.append(torus(n + "JetRing", 0.05, 0.0045, (0, 0, -0.112), coll, jet_m))
    for p in parts + hulls:
        p.parent = root
    root.location = loc
    yaw = yaw_towards(loc, face_towards) if face_towards is not None else 0.0
    root.rotation_euler = (math.radians(-4), math.radians(6), math.radians(yaw))
    return root


# --------------------------------------------------------------------------- signature marker (section 6)
def marker_ring(name, loc, radius, coll):
    """Subtle pastel-orange ring lying on a surface + a faint glow card under it (design language section 6)."""
    root = empty(name, loc, coll, size=radius)
    ring = torus(name + "_Ring", radius, max(0.002, radius * 0.04), (0, 0, 0.004), coll,
                 glow(BRAND["marker"], 1.2, "Marker"), minor=12)
    card_r = radius * 1.45
    bpy.ops.mesh.primitive_plane_add(size=card_r * 2)
    card = bpy.context.object
    _finish(card, name + "_Glow", coll, glow_card(BRAND["marker"], 0.25, "Marker"), (0, 0, 0.002), (0, 0, 0))
    card.visible_shadow = False
    for p in (ring, card):
        p.parent = root
    return root


def marker_arrow(name, start, end, coll, lift=0.12):
    """Curved purple arrow with a white outline and a round cap, from start to end (the arrow head)."""
    s, t = Vector(start), Vector(end)
    mid = (s + t) / 2 + Vector((0, 0, lift))
    body = tube(name, [s, mid, t + (s - t).normalized() * 0.03], 0.009, coll, glow(BRAND["marker"], 1.2, "Marker"))
    outline = tube(name + "_Outline", [s, mid, t + (s - t).normalized() * 0.03], 0.0125, coll,
                   glow("#FFFFFF", 1.4, "MarkerOutline"))
    outline.visible_shadow = False
    d = (t - (s + (t - s) * 0.85 + Vector((0, 0, lift * 0.3)))).normalized()
    head = cyl(name + "_Head", 0.026, 0.05, t - d * 0.025, coll, glow(BRAND["marker"], 1.2, "Marker"), r2=0.0, bev=0)
    head.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    cap = sphere(name + "_Cap", 0.014, s, coll, glow("#FFFFFF", 1.4, "MarkerOutline"))
    return body, outline, head, cap


# --------------------------------------------------------------------------- world, render settings
def studio_world(strength=0.6, camera_colour=None, exterior=None, exterior_strength=1.0, exterior_rotation=0.0):
    """Shared studio HDRI (Blender's bundled CC0 'studio.exr') for light and reflections (section 7.2).

    exterior: optional path to an outdoor HDRI seen only by camera rays and rays passing through glass, so
    windows show a real view while reflections and lighting stay on the shared studio map.
    """
    import os
    scene = bpy.context.scene
    world = bpy.data.worlds.new("XRS_Studio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    path = os.path.join(bpy.utils.system_resource("DATAFILES"), "studiolights", "world", "studio.exr")
    env.image = bpy.data.images.load(path)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs[1].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(env.outputs[0], bg.inputs[0])
    if exterior:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0, 0, math.radians(exterior_rotation))
        ext = nt.nodes.new("ShaderNodeTexEnvironment")
        ext.image = bpy.data.images.load(exterior)
        ext_bg = nt.nodes.new("ShaderNodeBackground")
        ext_bg.inputs[1].default_value = exterior_strength
        lp = nt.nodes.new("ShaderNodeLightPath")
        seen = nt.nodes.new("ShaderNodeMath")
        seen.operation = "MAXIMUM"
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], ext.inputs["Vector"])
        nt.links.new(ext.outputs[0], ext_bg.inputs[0])
        nt.links.new(lp.outputs["Is Camera Ray"], seen.inputs[0])
        nt.links.new(lp.outputs["Is Transmission Ray"], seen.inputs[1])
        nt.links.new(seen.outputs[0], mix.inputs[0])
        nt.links.new(bg.outputs[0], mix.inputs[1])
        nt.links.new(ext_bg.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs[0])
    elif camera_colour:
        cam_bg = nt.nodes.new("ShaderNodeBackground")
        cam_bg.inputs[0].default_value = rgba(camera_colour)
        lp = nt.nodes.new("ShaderNodeLightPath")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
        nt.links.new(bg.outputs[0], mix.inputs[1])
        nt.links.new(cam_bg.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs[0])
    else:
        nt.links.new(bg.outputs[0], out.inputs[0])
    return world


def render_settings(samples=128, exposure=-0.95):
    """Cycles on the GPU, Standard view with Medium High Contrast: punchy, nothing clipped, no bloom."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            scene.cycles.device = "GPU"
            break
        except Exception:
            continue
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    for look in ("Medium High Contrast", "None"):
        try:
            scene.view_settings.look = look
            break
        except TypeError:
            continue
    scene.view_settings.exposure = exposure
