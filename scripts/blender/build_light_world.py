"""TRIAL (owner's request 2026-12-22): Light and Mirrors in a real place instead of the classroom.

"The hill lake after the rain": one outdoor world at true scale (metres), where each idea is met in something real.
  1 Grove      sunbeams between the leaves travel straight; an umbrella stops one
  2 Lake       still water is a mirror: boat flag -> water -> Pixi's eye at equal angles
  3 Bend       a convex road mirror shows the bus hidden behind the rock
  4 Ambulance  the word painted backwards reads correctly in a scooter mirror
  5 Cooker     a concave solar dish gathers sunlight on a tea kettle
  6 Dewdrop    a hanging drop is a lens: the lake appears upside down in it
  7 Rainbow    raindrops split sunlight; the bow is centred opposite the sun, at 42 degrees, for each viewer

Usage: blender -b --python scripts/blender/build_light_world.py -- <out> [--render] [--only CAM_A,CAM_B]
       [--samples N] [--percent P]
       blender -b --python scripts/blender/build_light_world.py -- <out> --steps [--only 1a,1b]  (activity stills)
       blender -b --python scripts/blender/build_light_world.py -- <out> --kit  (headset-ready model)
All geometry is made here (no downloads except the Nunito font already used by the lab). The sun is one direction
(SUN) shared by the lamp, the beams, the cooker and the rainbow, so they always agree.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xrs_lab as lab  # noqa: E402
import xrs_style as xs  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(ARGS[0])


def arg(flag, default):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS else default


SAMPLES, PERCENT = int(arg("--samples", 96)), int(arg("--percent", 100))
ONLY = [c for c in arg("--only", "").split(",") if c]
KIT_MODE = "--kit" in ARGS
if KIT_MODE:
    import export_light_world_kit as kit_export  # noqa: E402
    kit_export.simplify_shapes()
random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
xs.FONT_PATH = os.path.abspath("tmp/light/sources/fonts/Nunito-Black.ttf")
ROOT = xs.collection("LightWorld")


def coll(name):
    return xs.collection(name, ROOT)


C = {k: coll(k) for k in ("Land", "Village", "Grove", "Lake", "Bend", "Ambulance", "Cooker", "Dewdrop", "Rainbow",
                          "Highlight", "Rig")}
B, S = xs.BRAND, xs.SCIENCE
ALT = math.radians(26)
AZ = math.radians(10)  # sun behind the learner (south), a little to the left
SUN = Vector((-math.sin(AZ) * math.cos(ALT), -math.cos(AZ) * math.cos(ALT), math.sin(ALT)))  # towards the sun
GROUND = 1.2  # near shore above the water (water is z = 0)

M = {
    "leaf": xs.flat("#55B843", "Leaf", 0.6), "leaf_light": xs.flat("#9BDB45", "LeafLight", 0.6),
    "leaf_dark": xs.flat("#2F8A3C", "LeafDark", 0.7), "pine": xs.flat("#1E6B45", "Pine", 0.75),
    "bark": xs.flat("#7A4E2E", "Bark", 0.9), "stone": xs.flat("#9A948C", "Stone", 0.9),
    "road": xs.flat("#4A4D57", "Road", 0.9), "line": xs.flat("#F6F1E6", "RoadLine", 0.7),
    "wood": xs.mat("wood", grain_scale=1.5), "steel": xs.mat("brushed_metal"), "mirror": xs.mat("chrome"),
    "red": xs.mat("painted_metal", "#E03A2F", label="Red"), "blue": xs.mat("painted_metal", "#1F6FD0", label="Blue"),
    "white": xs.mat("painted_metal", "#F4F4F0", label="White"), "orange": xs.mat("painted_metal", "#F07A1C", label="Orange"),
    "teal": xs.mat("painted_metal", "#16998C", label="Teal"), "ink": xs.mat("painted_metal", "#22357A", label="Ink"),
    "window": xs.mat("plastic", "#1B2C44", label="WindowDark"), "rubber": xs.mat("rubber"),
    "flag": xs.mat("fabric", "#F0561C", label="Flag"), "cloth_red": xs.mat("fabric", "#D8263A", label="Umbrella"),
    "drop": xs.mat("water", "#FFFFFF", label="Drop"), "lamp": xs.glow("#FFF1C0", 2.0, "Lamp"),
    "print_red": xs.flat("#C81E28", "PrintRed", 0.5), "cloud": xs.flat("#FFFFFF", "Cloud", 1.0),
    "rain_cloud": xs.flat("#8FA0B8", "RainCloud", 1.0),
    "beam": xs.glow(S["light"], 2.6, "LightBeam"), "halo": xs.beam_halo(S["light_halo"], 0.9, "LightHalo"), "sunbeam": xs.beam_halo("#FFE9A8", 0.75, "SunbeamHalo"),
    "spot": xs.glow(S["light"], 1.6, "LightSpot"),
    "marker": xs.glow(B["marker"], 1.0, "Marker"), "outline": xs.glow(B["night"], 1.0, "MarkerOutline"),
}


next(n for n in M["mirror"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Roughness"].default_value = 0.0


# --------------------------------------------------------------------------- helpers
def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def aim(o, axis_from, axis_to):
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector(axis_from).rotation_difference(Vector(axis_to))
    return o


def rod(name, a, b, r, c, m, seg=14):
    a, b = Vector(a), Vector(b)
    return aim(xs.cyl(name, r, (b - a).length, (a + b) / 2, c, m, seg=seg, bev=0), (0, 0, 1), b - a)


def beam(name, pts, c, r=0.012, halo=0.04):
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        for tag, rr, m in (("Core", r, M["beam"]), ("Halo", halo, M["halo"])):
            rod(f"{name}_{tag}{i}", a, b, rr, c, m).visible_shadow = False


def mesh(name, verts, faces, c, m, colours=None, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    if colours:
        layer = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, col in enumerate(colours):
            layer.data[i].color = col
    o = bpy.data.objects.new(name, me)
    c.objects.link(o)
    me.materials.append(m)
    if smooth_shade:
        xs.shade_smooth(o)
    return o


def painted(name, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Col"
    nt.links.new(a.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def lerp(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def arrow(name, tip, scale, face):
    """The shared marker arrow, scaled for outdoor distances, turned to `face` (a camera position)."""
    shape = [(0, 0), (0.042, 0.06), (0.016, 0.06), (0.016, 0.15), (-0.016, 0.15), (-0.016, 0.06), (-0.042, 0.06)]
    yaw = math.atan2(face[1] - tip[1], face[0] - tip[0]) + math.pi / 2
    root = xs.empty(name + "_Root", (0, 0, 0), C["Highlight"])
    a = lab.slab(name, shape, 0.03, C["Highlight"], M["marker"], loc=(0, -0.015, 0), bev=0.003)
    o = lab.slab(name + "_Outline", [(x * 1.22, (z - 0.075) * 1.16 + 0.071) for x, z in shape], 0.026, C["Highlight"],
                 M["outline"], loc=(0, -0.011, 0), bev=0.002)
    for x in (a, o):
        x.parent, x.visible_shadow = root, False
    root.location, root.rotation_euler, root.scale = tip, (0, 0, yaw), (scale,) * 3


# --------------------------------------------------------------------------- land
def height(x, y):
    sd = math.hypot(x / 62, (y - 52) / 42)
    shore = smooth(0.94, 1.06, sd)
    h = -1.6 + (GROUND + 1.6) * shore
    rough = noise.fractal(Vector((x * 0.03, y * 0.03, 0)), 0.8, 2.1, 4)
    far = smooth(98, 190, y) + 0.8 * smooth(66, 130, abs(x)) * smooth(-10, 25, y)
    h += far * (13 + 9 * rough)
    h += shore * 0.5 * rough * smooth(16, 40, math.hypot(x, y + 5))
    return h


def land():
    # finer rows near the learner
    xs_ = [i * 2.0 for i in range(-110, 111)]
    ys = [-60 + i * 2.0 for i in range(151)]
    if KIT_MODE:  # fine where the child stands, coarse far away
        xs_ = [x for x in xs_ if -28 <= x <= 40 or x % 8 == 0]
        ys = [y for y in ys if -22 <= y <= 16 or 92 <= y <= 104 or y % 6 == 0]
    verts, cols, faces = [], [], []
    g1, g2, sand, rock = (xs.rgba(c) for c in ("#6CB83A", "#3E8F3A", "#D8BE86", "#8C8A78"))
    for y in ys:
        for x in xs_:
            z = height(x, y)
            verts.append((x, y, z))
            n = 0.5 + 0.5 * noise.noise(Vector((x * 0.09, y * 0.09, 3)))
            col = lerp(g1, g2, min(1, n * 0.8 + 0.35 * smooth(3, 18, z)))
            col = lerp(sand, col, smooth(0.35, 1.0, z))
            cols.append(lerp(col, rock, 0.5 * smooth(18, 28, z)))
    w = len(xs_)
    for j in range(len(ys) - 1):
        for i in range(w - 1):
            k = j * w + i
            faces.append((k, k + 1, k + w + 1, k + w))
    mesh("Land_Ground", verts, faces, C["Land"], painted("XRS_LandPaint"), cols)
    # mountains: two ridges, the far one snow-capped; both stay below the rainbow's top (about 16 degrees)
    for name, y0, amp, base, low, snow, seed in (("Near", 205, 34, 10, "#2F7A4A", None, 5),
                                                 ("Far", 330, 78, 16, "#4B6FA8", 46, 11)):
        verts, cols, faces = [], [], []
        nx, ny = (90, 9) if KIT_MODE else (200, 26)
        for j in range(ny):
            v = j / (ny - 1)
            for i in range(nx):
                x = -420 + 840 * i / (nx - 1)
                r = noise.ridged_multi_fractal(Vector((x * 0.0085, v * 1.3, seed)), 0.9, 2.1, 5, 1.0, 2.0)
                z = (base + amp * min(1.0, r * 0.42)) * math.sin(math.pi * min(1, v * 0.98 + 0.02)) ** 0.8
                verts.append((x, y0 + v * 110, z - 2))
                col = lerp(xs.rgba(low), xs.rgba("#86A8D8" if snow else "#4C9A52"), 0.5 + 0.5 * noise.noise(Vector((x * .03, v * 6, 1))))
                if snow:
                    col = lerp(col, (0.72, 0.78, 0.88, 1), smooth(snow + 4, snow + 16, z + 8 * noise.noise(Vector((x * .07, v * 9, 2)))))
                cols.append(col)
        for j in range(ny - 1):
            for i in range(nx - 1):
                k = j * nx + i
                faces.append((k, k + 1, k + nx + 1, k + nx))
        mesh(f"Land_Ridge{name}", verts, faces, C["Land"], painted(f"XRS_Ridge{name}"), cols, smooth_shade=False)


def lake():
    m = bpy.data.materials.new("XRS_LakeWater")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, mix = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeMixShader")
    gl, df = nt.nodes.new("ShaderNodeBsdfGlossy"), nt.nodes.new("ShaderNodeBsdfDiffuse")
    gl.inputs["Roughness"].default_value = 0.015
    df.inputs["Color"].default_value = xs.rgba("#0F6F8C")
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.42
    tex, bump = nt.nodes.new("ShaderNodeTexNoise"), nt.nodes.new("ShaderNodeBump")
    co, mp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.25, 0.9, 1)
    tex.inputs["Scale"].default_value = 1.0
    bump.inputs["Strength"].default_value = 0.012
    nt.links.new(co.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], tex.inputs["Vector"])
    nt.links.new(tex.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], gl.inputs["Normal"])
    nt.links.new(lw.outputs["Fresnel"], mix.inputs[0])
    nt.links.new(df.outputs[0], mix.inputs[1])
    nt.links.new(gl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    mesh("Lake_Water", [(-75, 0, 0), (75, 0, 0), (75, 104, 0), (-75, 104, 0)], [(0, 1, 2, 3)], C["Lake"], m)


# --------------------------------------------------------------------------- plants (one mesh each, then instanced)
def leaf_cloud(name, blobs, count, size, material):
    """Leaves as small folded diamonds on the surface of a few spheres: chunky, clean foliage."""
    verts, faces = [], []
    if KIT_MODE:
        count, size = count // 13, size * 3.1
    weights = [b[1] ** 2 for b in blobs]
    for _ in range(count):
        ctr, r = random.choices(blobs, weights)[0]
        n = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0.25, 1))).normalized()
        p = Vector(ctr) + n * r * random.uniform(0.86, 1.08)
        d = (n + Vector((random.gauss(0, .5), random.gauss(0, .5), random.gauss(-.3, .4)))).normalized()
        side = d.cross(n + Vector((0.01, 0.02, 0.3))).normalized()
        s = size * random.uniform(0.7, 1.25)
        k = len(verts)
        verts += [p - d * s, p + side * s * 0.5 + n * s * 0.15, p + d * s, p - side * s * 0.5 + n * s * 0.15]
        faces += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    o = mesh(name, verts, faces, C["Rig"], material, smooth_shade=False)
    return o.data


def make_plants():
    kit = {}
    for v in range(3):
        blobs = [((0, 0, 6.6), 2.3)] + [((2.0 * math.cos(a + v), 2.0 * math.sin(a + v), 5.7 + random.uniform(-.4, .9)),
                                         random.uniform(1.3, 1.8)) for a in (0, 1.3, 2.6, 3.9, 5.1)]
        a = leaf_cloud(f"Broad{v}_A", blobs, 5200, 0.24, M["leaf"])
        b = leaf_cloud(f"Broad{v}_B", [(Vector(p) + Vector((-.1, -.25, .25)), r) for p, r in blobs], 2600, 0.24, M["leaf_light"])
        kit[f"broad{v}"] = (a, b, blobs)
    # pine: drooping skirts with ragged rims
    verts, faces = [], []
    for t in range(4 if KIT_MODE else 7):
        z0, r, seg = (1.4 + t * 1.7, 2.2 * (1 - t / 4.6), 10) if KIT_MODE else (1.4 + t * 1.05, 2.1 * (1 - t / 7.6), 22)
        k = len(verts)
        verts.append((0, 0, z0 + 1.75))
        for i in range(seg):
            a = math.tau * i / seg + t
            rr = r * (1.0 if i % 2 else 0.74) * random.uniform(0.92, 1.06)
            verts.append((rr * math.cos(a), rr * math.sin(a), z0 - (0.22 if i % 2 else 0)))
        faces += [(k, k + 1 + i, k + 1 + (i + 1) % seg) for i in range(seg)]
    kit["pine"] = mesh("PineMesh", verts, faces, C["Rig"], M["pine"], smooth_shade=False).data
    verts, faces = [], []
    for _ in range(9 if KIT_MODE else 26):
        a, r0 = random.uniform(0, math.tau), random.uniform(0, 0.12)
        base = Vector((r0 * math.cos(a), r0 * math.sin(a), 0))
        lean = Vector((math.cos(a), math.sin(a), 0)) * random.uniform(0.04, 0.16)
        side, hgt = Vector((-math.sin(a), math.cos(a), 0)) * 0.012, random.uniform(0.14, 0.34)
        k = len(verts)
        verts += [base - side, base + side, base + lean * .5 + side * .7 + Vector((0, 0, hgt * .6)),
                  base + lean * .5 - side * .7 + Vector((0, 0, hgt * .6)), base + lean * 1.4 + Vector((0, 0, hgt))]
        faces += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
    kit["tuft"] = mesh("TuftMesh", verts, faces, C["Rig"], M["leaf_light"], smooth_shade=False).data
    for col in ("white", "orange", "red"):  # five petals round a yellow eye on a thin stem
        verts, faces, slots = [(-.005, 0, 0), (.005, 0, 0), (.005, 0, .25), (-.005, 0, .25)], [(0, 1, 2, 3)], [1]
        for i in range(5):
            a, k = math.tau * i / 5, len(verts)
            for rr, da, z in ((.008, 0, .25), (.045, -.42, .262), (.062, 0, .268), (.045, .42, .262)):
                verts.append((rr * math.cos(a + da), rr * math.sin(a + da), z))
            faces.append((k, k + 1, k + 2, k + 3))
            slots.append(0)
        k = len(verts)
        verts += [(.014 * math.cos(math.tau * i / 6), .014 * math.sin(math.tau * i / 6), .27) for i in range(6)]
        faces.append(tuple(range(k, k + 6)))
        slots.append(2)
        o = mesh("FlowerMesh_" + col, verts, faces, C["Rig"], M[col], smooth_shade=False)
        o.data.materials.append(M["leaf"])
        o.data.materials.append(xs.mat("plastic"))
        for f, sl in zip(o.data.polygons, slots):
            f.material_index = sl
        kit["flower_" + col] = o.data
    for o in list(C["Rig"].objects):
        o.hide_render = o.hide_viewport = True
    return kit


def put(name, data, c, loc, scale=1.0, yaw=None):
    o = bpy.data.objects.new(name, data)
    c.objects.link(o)
    o.location, o.scale = loc, (scale,) * 3
    o.rotation_euler = (0, 0, random.uniform(0, math.tau) if yaw is None else yaw)
    return o


def broad(kit, c, x, y, s=1.0):
    v = random.randrange(3)
    a, b, blobs = kit[f"broad{v}"]
    z, yaw = height(x, y), random.uniform(0, math.tau)
    put("Tree_LeafA", a, c, (x, y, z), s, yaw)
    put("Tree_LeafB", b, c, (x, y, z), s, yaw)
    for i, (p, r) in enumerate(blobs):
        q = Matrix.Rotation(yaw, 3, "Z") @ Vector(p) * s + Vector((x, y, z))
        core = xs.sphere("Tree_Core", r * 0.84 * s, q, c, M["leaf_dark"], sub=0, seg=16)
        if i:
            xs.tube("Tree_Branch", [(x, y, z + 2.6 * s), (Vector((x, y, z + 3.6 * s)) + q) / 2, q], 0.11 * s, c, M["bark"])
        core.visible_shadow = True
    xs.cyl("Tree_Trunk", 0.36 * s, 5.6 * s, (x, y, z + 2.7 * s), c, M["bark"], r2=0.2 * s, seg=14, bev=0)


ROAD = [(70, 3), (46, -2), (30, -3), (21, -3), (16.2, -4.4), (14.2, -8.5), (14, -16), (14, -30), (15, -62)]


def road():
    pts = [Vector((x, y, 0)) for x, y in ROAD]
    path = []
    for i in range(len(pts) - 1):  # Catmull-Rom
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(14):
            t = k / 14
            path.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                               + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    for name, half, lift, m, dash in (("Road_Verge", 3.4, 0.05, xs.mat("soil", "#B98E5C", label="Verge"), 0),
                                      ("Road_Tar", 2.8, 0.09, M["road"], 0), ("Road_Line", 0.07, 0.105, M["line"], 1)):
        verts, faces = [], []
        for i, p in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            n = Vector((-d.y, d.x, 0))
            z = height(p.x, p.y) + lift
            verts += [p + n * half + Vector((0, 0, z)), p - n * half + Vector((0, 0, z))]
            if i and not (dash and i % 2):
                faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
        mesh(name, verts, faces, C["Land"], m)
    return path


def rock(name, loc, size, c, seed, m=None, cuts=5):
    cuts = min(cuts, 3) if KIT_MODE else cuts
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=cuts, radius=1)
    o = bpy.context.object
    for v in o.data.vertices:
        n = noise.fractal(v.co * 1.3 + Vector((seed, 0, 0)), 0.8, 2.2, 4)
        step = round((v.co.z + 0.15 * n) * 5) / 5  # soft strata
        v.co = v.co * (1 + 0.28 * n) + Vector((0, 0, (step - v.co.z) * 0.25))
    xs._finish(o, name, c, m or M["stone"], loc, (0, 0, seed * 40))
    o.scale = size
    return o


def plant_land(kit, path):
    clear = [(-4.6, -2.4, 3.2), (-9, -0.5, 4.2), (12, -1, 2.5), (3, 9, 2.5), (-12.6, 1.2, 3.4), (10, -10.4, 1.6), (2, 3, 2.2), (-4.6, -3.4, 2.6), (.6, -11.5, 2.5), (-3, 3, 1.2)] + ([(-12.4, 0, 1.6), (11.2, -10.6, 1.3), (2, 7, 1.2)] if "--steps" in ARGS or KIT_MODE else [])

    def free(x, y, pad):
        if any(math.hypot(x - a, y - b) < r + pad for a, b, r in clear):
            return False
        if min(math.hypot(q.x - x, q.y - y) for q in PATHSTONES) < .75:
            return False
        return min(math.hypot(p.x - x, p.y - y) for p in path) > 3.8 + pad

    n = 0
    while n < (900 if KIT_MODE else 2600):
        x, y = random.uniform(-26, 24), random.uniform(-16, 12)
        if free(x, y, -1.2) and height(x, y) > 0.7:
            put("Grass_Tuft", kit["tuft"], C["Land"], (x, y, height(x, y) - 0.01), random.uniform(0.7, 1.5))
            n += 1
    for _ in range(200 if KIT_MODE else 520):
        x, y = random.uniform(-22, 11), random.uniform(-3, 10)
        if free(x, y, -0.6) and height(x, y) > 0.8:
            col = random.choice(("white", "orange", "red"))
            put("Flower", kit["flower_" + col], C["Land"], (x, y, height(x, y)), random.uniform(1.1, 2.1))
    n = 0
    while n < 330:  # pines on the hills and side shores
        x, y = random.uniform(-150, 150), random.uniform(-2, 185)
        z = height(x, y)
        if z > 1.5 and math.hypot(x, y) > 45 and not (-52 < x < 6 and y < 128) and random.random() < 0.5 + 0.5 * noise.noise(Vector((x * .05, y * .05, 7))):
            s = random.uniform(0.75, 1.5)
            put("Pine", kit["pine"], C["Land"], (x, y, z - 0.2), s)
            n += 1
    for x, y, s in ((-46, 97, 1), (-30, 121, 1.1), (4, 99, .9), (-62, 100, 1.2), (28, 100, 1.1), (-3, 118, 1), (44, -14, 1.1),
                    (32, -15, 1.2), (27, 9.6, .8)):
        broad(kit, C["Land"], x, y, s)
    for i, (x, y, s) in enumerate(((-6, 9.6, .5), (7.4, 9.4, .45), (9, 10.4, .7), (-11, 10.6, .7), (17, 8.6, .6), (-1.4, 10.1, .3))):
        rock(f"Shore_Rock{i}", (x, y, height(x, y)), (s, s * .8, s * .6), C["Land"], i + 1, cuts=3)


def clouds():
    spots = [(-150, 330, 118, 1.5, 0), (60, 360, 128, 1.8, 0), (175, 330, 105, 1.4, 0), (95, 215, 62, .9, 1), (-70, 230, 66, .9, 1)]
    for i, (x, y, z, s, grey) in enumerate(spots):
        for k in range(9):
            r = random.uniform(8, 15) * s
            o = xs.sphere(f"Cloud{i}", r, (x + (k - 4) * 11 * s, y + random.uniform(-8, 8), z + r * 0.55), C["Land"],
                          M["rain_cloud" if grey else "cloud"], scale=(1.15, 1, 0.75), sub=1, seg=20)
            o.visible_shadow = False


    # the shower the rainbow is made in: thin slanted streaks over the far shore
    verts, faces = [], []
    for _ in range(1500):
        x, y, z = random.uniform(-120, 150), random.uniform(118, 190), random.uniform(16, 58)
        k, L = len(verts), random.uniform(1.5, 4)
        verts += [(x, y, z), (x + .05, y, z), (x + .05 - L * .12, y, z - L), (x - L * .12, y, z - L)]
        faces.append((k, k + 1, k + 2, k + 3))
    mesh("Rain", verts, faces, C["Land"], xs.flat("#DCEBFA", "Rain", 0.6), smooth_shade=False).visible_shadow = False


def footpath():
    """Stepping stones from the learner's start to the jetty, the stall and the road: the way round the stops."""
    legs = [((.6, -9), (1.6, -3)), ((1.6, -3), (4.4, 8.2)), ((1.6, -3), (-6, -4.6)), ((1.6, -3), (10, -4.4))]
    i = 0
    for a, b in legs:
        a, b = Vector(a), Vector(b)
        n = int((b - a).length / .85)
        for k in range(n):
            q = a.lerp(b, k / n) + Vector((.22 * math.sin(k * 1.9), .1 * math.sin(k * 2.7)))
            PATHSTONES.append(q)
            r = .3 + .06 * math.sin(i * 2.3)
            o = xs.cyl("Path_Stone", r, .1, (q.x, q.y, height(q.x, q.y) + .02), C["Land"], xs.flat("#D9C7A0", "PathStone", .85), seg=9, bev=.02)
            o.scale, o.rotation_euler = (1.15, .85, 1), (0, 0, i * 1.1)
            i += 1


PATHSTONES = []


# --------------------------------------------------------------------------- village and tea stall
def house(c, x, y, w, d, h, wall, roof, yaw=0.0):
    z = height(x, y)
    root = xs.empty("House", (0, 0, 0), c)
    wallm = xs.flat(wall, "Wall" + wall, 0.85)
    parts = [xs.box("House_Body", (w, d, h + 2), (0, 0, h / 2 - 1), c, wallm, bev=0.05),
             xs.box("House_Plinth", (w + .3, d + .3, 2.4), (0, 0, -0.9), c, M["stone"], bev=0.05)]
    rise = w * 0.24
    ov = 0.45
    for s in (-1, 1):
        L = math.hypot(w / 2 + ov, rise * (1 + 2 * ov / w))
        parts.append(xs.box("House_Roof", (L, d + 1, 0.1), (s * (w / 4 + ov / 2), 0, h + rise / 2 - ov * .24), c, M[roof],
                            rot=(0, s * math.degrees(math.atan2(rise, w / 2)), 0), bev=0.03))
    parts.append(mesh("House_Gable", [(-w / 2, -d / 2, h), (w / 2, -d / 2, h), (0, -d / 2, h + rise), (-w / 2, d / 2, h),
                                      (w / 2, d / 2, h), (0, d / 2, h + rise)], [(0, 1, 2), (5, 4, 3)], c, wallm, smooth_shade=False))
    for k in range(int(h // 2.6)):
        for wx in (-w * .3, w * .3):
            parts.append(xs.box("House_Window", (w * .17, .1, 1.05), (wx, -d / 2 - .02, 1.6 + k * 2.7), c, M["window"], bev=0.02))
            parts.append(xs.box("House_Frame", (w * .17 + .22, .07, 1.27), (wx, -d / 2 - .005, 1.6 + k * 2.7), c, M["white"], bev=0.02))
    parts.append(xs.box("House_Door", (0.95, .1, 1.95), (0, -d / 2 - .03, 1.0), c, M["blue"], bev=0.02))
    xs.parent(parts, root)
    root.location, root.rotation_euler = (x, y, z), (0, 0, yaw)


def village():
    c = C["Village"]
    walls = ["#F6D9A8", "#F2A65A", "#EFEBE1", "#8CC7D8", "#F3B7B0", "#F5E07A"]
    roofs = ["red", "teal", "blue", "red", "orange"]
    spots = [(-44, 101), (-36, 99), (-27, 100), (-17, 98.5), (-8, 99.5), (-39, 110), (-30, 111), (-21, 109), (-11, 110), (-34, 121), (-24, 120), (-14, 121)]
    for i, (x, y) in enumerate(spots):
        house(c, x + random.uniform(-.7, .7), y, random.uniform(6, 7.6), random.uniform(5, 6.4), random.choice((3.2, 5.6, 5.8)),
              walls[i % 6], roofs[i % 5], random.uniform(-.15, .15))
    x, y = 1.5, 100.5  # temple with a flag, the village landmark
    z = height(x, y)
    xs.box("Temple_Base", (8, 8, 3), (x, y, z - .3), c, M["stone"], bev=0.1)
    xs.box("Temple_Hall", (5, 5, 3.4), (x, y, z + 2.8), c, M["white"], bev=0.1)
    prof = [(3.0 * (1 - (t / 14) ** 1.9) * (1.0 if t % 2 else 0.94) + 0.12, t * 0.6) for t in range(15)]
    xs.lathe("Temple_Tower", prof, c, M["white"], loc=(x, y, z + 4.5), seg=8)
    xs.sphere("Temple_Finial", 0.5, (x, y, z + 13.2), c, xs.mat("plastic", "#FFC300", label="Gold"))
    rod("Temple_Pole", (x, y, z + 13), (x, y, z + 16.4), 0.07, c, M["steel"])
    mesh("Temple_Flag", [(x, y, z + 16.3), (x, y, z + 14.7), (x + 2.6, y - .4, z + 15.4)], [(0, 1, 2)], c, M["flag"])
    xs.box("Temple_Door", (1.4, .2, 2.4), (x, y - 2.5, z + 2.4), c, M["window"], bev=0.03)


def kettle(c, loc, s=1.0):
    ink = xs.mat("brushed_metal", "#B9BEC8", label="Kettle")
    x, y, z = loc
    body = [(0, 0), (.1, 0), (.125, .03), (.13, .08), (.11, .13), (.06, .16), (0, .165)]
    xs.lathe("Kettle_Body", [(r * s, h * s) for r, h in body], c, ink, loc=loc)
    xs.sphere("Kettle_Knob", .016 * s, (x, y, z + .18 * s), c, M["rubber"])
    xs.tube("Kettle_Spout", [(x, y - .11 * s, z + .05 * s), (x, y - .18 * s, z + .09 * s), (x, y - .21 * s, z + .16 * s)], .017 * s, c, ink)
    xs.tube("Kettle_Handle", [(x, y - .08 * s, z + .14 * s), (x, y - .05 * s, z + .25 * s), (x, y + .05 * s, z + .25 * s), (x, y + .08 * s, z + .14 * s)], .01 * s, c, M["rubber"])


def tea_stall():
    c, x, y, z = C["Cooker"], -9.0, -0.5, GROUND
    for px in (-1.6, 1.6):
        for py in (-1.1, 1.1):
            xs.box("Stall_Post", (.12, .12, 2.6 + (.25 if py > 0 else 0)), (x + px, y + py, z + 1.3), c, M["wood"], bev=0.015)
    xs.box("Stall_Roof", (4.2, 3.2, .07), (x, y, z + 2.72), c, M["teal"], rot=(5, 0, 0), bev=0.02)
    for k in range(14):
        xs.box("Stall_Rib", (.05, 3.2, .04), (x - 1.95 + k * .3, y, z + 2.765), c, M["teal"], rot=(5, 0, 0), bev=0.01)
    xs.box("Stall_Back", (3.2, .06, 2.0), (x, y + 1.12, z + 1.0), c, xs.mat("painted_metal", "#F5B52E", label="Mustard"), bev=0.02)
    xs.box("Stall_Side", (.7, 2.0, .95), (x + 1.25, y, z + .475), c, xs.mat("painted_metal", "#E9573F", label="StallRed"), bev=0.03)
    xs.box("Stall_Top", (.86, 2.2, .06), (x + 1.25, y, z + .98), c, M["wood"], bev=0.015)
    for k in range(5):
        xs.lathe("Tea_Glass", [(0, 0), (.026, 0), (.036, .1), (.033, .1), (.024, .008), (0, .008)], c, xs.mat("glass"),
                 loc=(x + 1.1 + .13 * (k % 2), y - .7 + k * .16, z + 1.01))
        xs.cyl("Tea_Fill", .028, .07, (x + 1.1 + .13 * (k % 2), y - .7 + k * .16, z + 1.055), c, xs.mat("plastic", "#C9793A", label="Tea"), bev=0)
    for k in range(4):
        xs.lathe("Stall_Jar", [(0, 0), (.09, 0), (.1, .03), (.1, .19), (.07, .22), (0, .22)], c,
                 xs.mat("plastic", ("#F2A65A", "#E45B7A", "#8CC76A", "#F5D96A")[k], label=f"Jar{k}"), loc=(x + 1.25, y + .25 + k * .22, z + 1.01))
    xs.box("Bench_Seat", (.36, 1.7, .06), (x + 2.6, y + .8, z + .45), c, M["wood"], bev=0.012)
    for s in (-.65, .65):
        xs.box("Bench_Leg", (.3, .07, .43), (x + 2.6, y + .8 + s, z + .215), c, M["wood"], bev=0.01)


# --------------------------------------------------------------------------- the seven light stops
UMB = Vector((-17.0, 1.6, GROUND + 1.75))


def grove(kit):
    c = C["Grove"]
    for x, y, s in ((-15.5, -7.5, 1.0), (-20.5, -6.4, 1.15), (-25, -3, 1.2), (-23.5, 4.2, 1.1), (-27, 9, 1.1), (-19, 9.5, .85), (-30, -9, 1.2)):
        broad(kit, c, x, y, s)
    # beams all follow the one sun direction; one meets the umbrella and stops
    ends = [Vector((x, y, GROUND + .02)) for x, y in ((-15.6, 3.6), (-18.6, 5.2), (-20.4, 2.2), (-16.4, 6.6), (-21.6, 5.8))]
    for i, e in enumerate(ends):
        rod(f"Sunbeam{i}", e, e + SUN * 13.5, .13, c, M["sunbeam"], 24).visible_shadow = False
        rod(f"SunbeamCore{i}", e, e + SUN * 13.5, .03, c, M["beam"], 12).visible_shadow = False
        d = xs.cyl(f"Sunspot{i}", .19, .004, e, c, M["spot"], bev=0)
        d.scale = (1, 1 / math.sin(ALT), 1)
    rod("Sunbeam_Stopped", UMB + SUN * .1, UMB + SUN * 10.5, .13, c, M["sunbeam"], 24).visible_shadow = False
    rod("SunbeamCore_Stopped", UMB + SUN * .1, UMB + SUN * 10.5, .03, c, M["beam"], 12).visible_shadow = False
    prof = [(0, .3), (.2, .285), (.42, .22), (.6, .12), (.7, 0), (.69, 0), (.59, .105), (.41, .2), (.2, .265), (0, .28)]
    o = xs.lathe("Umbrella", prof, c, M["cloth_red"], seg=8)
    aim(o, (0, 0, 1), SUN)
    o.location = UMB - SUN * .28
    foot = Vector((UMB.x, UMB.y + .9, GROUND))
    rod("Umbrella_Stick", UMB, foot + Vector((0, 0, .05)), .013, c, M["steel"])
    rock("Umbrella_Stone", foot, (.26, .26, .16), c, 9, cuts=3)
    arrow("Arrow_Grove", UMB + Vector((0, 0, .55)), 3.2, CAMS["CAM_Grove"][0])


EYE = Vector((2.9, 13.6, 1.7))


def lake_stop():
    c = C["Lake"]
    for k in range(17):
        xs.box("Jetty_Plank", (1.9, .46, .07), (4.6, 9.0 + k * .5, .95), c, M["wood"], bev=0.012)
    for y in (10.5, 13.5, 16.8):
        for s in (-.85, .85):
            xs.cyl("Jetty_Pile", .09, 2.8, (4.6 + s, y, 0), c, M["wood"], bev=0.01)
    bx, by = -5.6, 16.6  # shikara-style boat
    secs, faces = [], []
    n, k = 21, 9
    for i in range(n):
        t = -1 + 2 * i / (n - 1)
        w, sheer = .75 * (1 - abs(t) ** 2.6) + .02, .38 + .75 * abs(t) ** 3
        for j in range(k):
            a = math.pi * j / (k - 1)
            secs.append((bx + t * 3.1, by - w * math.cos(a), sheer - (sheer + .16 * (1 - t * t)) * math.sin(a)))
    faces = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(n - 1) for j in range(k - 1)]
    hull = mesh("Boat_Hull", secs, faces, c, M["blue"])
    s = hull.modifiers.new("Thick", "SOLIDIFY")
    s.thickness = .05
    for t in (-.9, 0, .9):
        xs.box("Boat_Seat", (.3, 1.2, .05), (bx + t, by, .34), c, M["wood"], bev=0.01)
    for sx in (-1.1, 1.1):
        for sy in (-.5, .5):
            rod("Boat_Post", (bx + sx, by + sy, .3), (bx + sx, by + sy, 1.75), .025, c, M["wood"])
    xs.box("Boat_Canopy", (2.7, 1.35, .06), (bx, by, 1.78), c, M["orange"], bev=0.02)
    top = Vector((bx + 1.3, by, 3.0))
    rod("Boat_Mast", (bx + 1.3, by, .3), top, .025, c, M["wood"])
    mesh("Boat_Flag", [top, top - Vector((0, 0, .55)), top + Vector((-.95, 0, -.28))], [(0, 1, 2)], c, M["cloth_red"])
    # law of reflection: hit point from the mirror image of the flag tip
    t = top.z / (top.z + EYE.z)
    hit = Vector((top.x + (EYE.x - top.x) * t, top.y + (EYE.y - top.y) * t, .01))
    beam("LakeRay", [top, hit, EYE], c, .018, .06)
    for q in range(7):
        rod("Lake_Normal", hit + Vector((0, 0, .1 + q * .3)), hit + Vector((0, 0, .26 + q * .3)), .014, c, M["line"])
    a_in, a_out = math.atan2(top.z, (top - hit).xy.length), math.atan2(EYE.z, (EYE - hit).xy.length)
    assert abs(a_in - a_out) < 0.01, (a_in, a_out)
    along = (EYE - hit).to_2d().normalized()
    for sgn in (-1, 1):
        pts = [hit + Vector((sgn * along.x * math.sin(a), sgn * along.y * math.sin(a), math.cos(a))) * 1.1
               for a in [i / 14 * (math.pi / 2 - a_in) for i in range(15)]]
        xs.tube("Lake_Angle", pts, .014, c, M["beam"]).visible_shadow = False
    for q in (0.25, .5):
        xs.torus("Lake_Ripple", q, .008, hit, c, M["line"])
    arrow("Arrow_Lake", hit + Vector((0, -.05, 2.35)), 3.0, CAMS["CAM_Lake"][0])


def wheels(parts, c, W, ys, r):
    for y in ys:
        for s in (-1, 1):
            parts.append(xs.cyl("Wheel", r, .24, (s * (W / 2 - .1), y, r), c, M["rubber"], rot=(0, 90, 0), bev=0.03))
            parts.append(xs.cyl("Wheel_Hub", r * .5, .26, (s * (W / 2 - .1), y, r), c, M["steel"], rot=(0, 90, 0), bev=0.01))


def bus(c, loc, yaw):
    root, p = xs.empty("Bus", (0, 0, 0), c), []
    p.append(xs.box("Bus_Body", (2.3, 7.4, 1.35), (0, 0, 1.15), c, M["orange"], bev=0.12))
    p.append(xs.box("Bus_Top", (2.26, 7.3, 1.2), (0, 0, 2.3), c, M["white"], bev=0.14))
    p.append(xs.box("Bus_Stripe", (2.34, 7.2, .16), (0, 0, 1.55), c, M["blue"], bev=0.02))
    p.append(xs.box("Bus_Wind", (1.95, .1, .85), (0, 3.64, 2.28), c, M["window"], bev=0.04))
    for k in range(6):
        for s in (-1, 1):
            p.append(xs.box("Bus_Win", (.08, .92, .72), (s * 1.12, -2.9 + k * 1.1, 2.32), c, M["window"], bev=0.03))
    for s in (-1, 1):
        p.append(xs.cyl("Bus_Lamp", .16, .08, (s * .8, 3.72, 1.0), c, M["lamp"], rot=(90, 0, 0), bev=0.01))
    p.append(xs.box("Bus_Bumper", (2.3, .16, .24), (0, 3.74, .6), c, M["ink"], bev=0.04))
    wheels(p, c, 2.3, (-2.4, 2.4), .46)
    xs.parent(p, root)
    root.location, root.rotation_euler = loc, (0, 0, yaw)


def cap_mirror(name, c, centre, normal, R, a, m):
    """Convex road mirror: a true spherical cap of radius of curvature R, bulging towards `normal`."""
    prof = [(R * math.sin(t), R * math.cos(t) - R) for t in [i / 28 * math.asin(a / R) for i in range(29)]]
    o = xs.lathe(name, prof, c, m, seg=72)
    aim(o, (0, 0, 1), normal)
    o.location = centre
    xs.shade_smooth(o)
    return o


ROADMIRROR = Vector((11.6, -1.0, GROUND + 2.35))


def bend():
    c = C["Bend"]
    rock("Bend_Rock", (22.5, -10.6, GROUND + .4), (6.0, 5.0, 5.2), c, 3)
    rock("Bend_Rock2", (29, -11.5, GROUND), (5.5, 4.6, 3.8), c, 6)
    bus(c, (22.8, -3.9, GROUND + .09), math.radians(88))
    to_eye = (Vector(CAMS["CAM_Bend"][0]) - ROADMIRROR).normalized()
    to_bus = (Vector((19.5, -3.8, GROUND + 1.7)) - ROADMIRROR).normalized()
    n = (to_eye + to_bus).normalized()
    cap_mirror("Bend_Mirror", c, ROADMIRROR, n, 1.9, .6, M["mirror"])
    ring = xs.torus("Bend_Mirror_Rim", .615, .05, ROADMIRROR - n * .1, c, M["orange"])
    aim(ring, (0, 0, 1), n)
    back = xs.cyl("Bend_Mirror_Back", .6, .05, ROADMIRROR - n * .15, c, M["orange"], bev=0.01)
    aim(back, (0, 0, 1), n)
    # the app's mirror turns on top of its post, so there the post stops at the rim (.86 below the middle)
    sections, tall, back_off = (5, (2.35 - .86) / 5, 0) if KIT_MODE else (6, .5, .22)
    for k in range(sections):
        xs.cyl("Bend_Post", .055, tall, (ROADMIRROR.x - n.x * back_off, ROADMIRROR.y - n.y * back_off, GROUND + tall * (.5 + k)), c, M["white" if k % 2 else "red"], bev=0)
    # parapet along the outer edge
    for k in range(10):
        x = 9.2 + k * 1.75
        xs.box("Parapet", (1.2, .32, .62), (x, .35 + .02 * k, GROUND + .3), c, M["white" if k % 2 else "ink"], bev=0.05)
    eye = Vector(CAMS["CAM_Bend"][0])
    arrow("Arrow_Bend", ROADMIRROR + Vector((0, 0, .72)), 3.0, eye)


SCOOT = Vector((13.1, -20.0, GROUND + .09))


def ambulance():
    c = C["Ambulance"]
    root, p = xs.empty("Ambulance", (0, 0, 0), c), []
    p.append(xs.box("Amb_Body", (2.0, 3.6, 1.75), (0, -.9, 1.45), c, M["white"], bev=0.12))
    p.append(xs.box("Amb_Cab", (1.96, 1.5, 1.35), (0, 1.35, 1.25), c, M["white"], bev=0.16))
    p.append(xs.box("Amb_Nose", (1.92, .8, .85), (0, 2.1, .92), c, M["white"], bev=0.14))
    p.append(xs.box("Amb_Stripe", (2.04, 3.5, .2), (0, -.9, 1.25), c, M["red"], bev=0.02))
    wind = xs.box("Amb_Wind", (1.66, .06, .72), (0, 2.06, 1.62), c, M["window"], rot=(8, 0, 0), bev=0.03)
    p.append(wind)
    p.append(xs.box("Amb_Bumper", (1.94, .14, .22), (0, 2.5, .5), c, M["ink"], bev=0.04))
    for s in (-1, 1):
        p.append(xs.cyl("Amb_Lamp", .12, .07, (s * .74, 2.5, .78), c, M["lamp"], rot=(90, 0, 0), bev=0.01))
        p.append(xs.box("Amb_Beacon", (.42, .22, .16), (s * .36, 1.0, 2.0), c, xs.glow(("#FF2A2A", "#2F6BFF")[s > 0], 2.0, f"Beacon{s}"), bev=0.03))
    wheels(p, c, 2.0, (-1.8, 1.5), .36)
    xs.parent(p, root)
    root.location = (13.7, -26.6, GROUND + .09)
    # painted reversed on the nose, so a driver ahead reads it the right way round in the mirror
    t = xs.print_label("Amb_Word", "AMBULANCE", .27, (13.7, -26.6 + 2.512, GROUND + .09 + 1.12), c, M["print_red"], rot=(90, 0, 180), depth=.004)
    t.scale.x *= -1
    # the scooter in front
    x, y, z = SCOOT
    body = xs.mat("painted_metal", "#16998C", label="Teal")
    xs.box("Scoot_Shield", (.42, .1, .62), (x, y + .62, z + .58), c, body, rot=(-14, 0, 0), bev=0.05)
    xs.sphere("Scoot_Head", .17, (x, y + .72, z + .98), c, body, scale=(1.15, .9, .75))
    xs.cyl("Scoot_Lamp", .085, .05, (x, y + .87, z + .98), c, M["lamp"], rot=(90, 0, 0), bev=0.01)
    xs.cyl("Scoot_Dial", .07, .03, (x, y + .64, z + 1.1), c, M["window"], rot=(35, 0, 0), bev=0.008)
    xs.sphere("Scoot_Fender", .24, (x, y + .92, z + .34), c, body, scale=(.5, 1, .8))
    xs.cyl("Scoot_Wheel", .22, .1, (x, y + .92, z + .22), c, M["rubber"], rot=(0, 90, 0), bev=0.02)
    xs.tube("Scoot_Bar", [(x - .36, y + .46, z + 1.06), (x - .16, y + .62, z + 1.05), (x + .16, y + .62, z + 1.05), (x + .36, y + .46, z + 1.06)], .018, c, M["steel"])
    for s in (-1, 1):
        rod("Scoot_Grip", (x + s * .26, y + .54, z + 1.055), (x + s * .4, y + .43, z + 1.06), .026, c, M["rubber"])
        ctr = Vector((x + s * .4, y + .62, z + 1.34))
        rod("Scoot_Stem", (x + s * .24, y + .58, z + 1.06), ctr - Vector((0, 0, .06)), .009, c, M["steel"])
        eye, word = Vector(CAMS["CAM_Ambulance"][0]), Vector((13.7, -24.05, GROUND + 1.2))
        n = ((eye - ctr).normalized() + (word - ctr).normalized()).normalized()
        q = Matrix((n.cross(Vector((0, 0, 1))).normalized() * -1, Vector((0, 0, 1)) - n * n.z, n)).transposed()
        for nm, sz, off, m in (("Scoot_MirrorBack", (.3, .19, .03), -.018, body), ("Scoot_Mirror", (.27, .16, .004), .001, M["mirror"])):
            o = xs.box(nm, sz, ctr + n * off, c, m, bev=0.012 if off < 0 else 0)
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = q.to_quaternion()
        if s > 0:
            arrow("Arrow_Amb", ctr + Vector((0, 0, .12)), .9, eye)


DISH = Vector((-4.6, -2.4, GROUND + .85))


def cooker():
    c = C["Cooker"]
    f, a = .62, .78  # parabola r^2 = 4 f z: rays along the axis meet at the focus
    prof = [(a * i / 32, (a * i / 32) ** 2 / (4 * f)) for i in range(33)]
    o = xs.lathe("Cooker_Dish", prof, c, M["mirror"], seg=96)
    aim(o, (0, 0, 1), SUN)
    o.location = DISH
    t = o.modifiers.new("Thick", "SOLIDIFY")
    t.thickness, t.offset = .012, 1
    q = Vector((0, 0, 1)).rotation_difference(SUN)

    def w(x, y, z):
        return DISH + q @ Vector((x, y, z))

    rim = xs.torus("Cooker_Rim", a, .02, w(0, 0, a * a / (4 * f)), c, M["ink"])
    aim(rim, (0, 0, 1), SUN)
    focus = w(0, 0, f)
    for k in range(5):
        x = (-.62, -.34, 0, .34, .62)[k]
        # the plane holding the sun and the vertical, so the learner sees the rays from the side
        hit = w(0, x, x * x / (4 * f) + .004)
        if abs(x) > .01:
            beam(f"Cooker_Ray{k}", [hit + SUN * 2.3, hit, focus - (focus - hit).normalized() * .1], c, .008, .026)
    base = focus + Vector((0, 0, -.1))
    kettle(c, base, 1.05)
    xs.torus("Cooker_Ring", .1, .009, base, c, M["ink"])
    gx, gy = DISH.x, DISH.y
    for s in (-1, 1):  # a frame outside the dish holds the kettle ring at the focus
        ex = gx + s * .95
        rod("Cooker_Leg", (ex, focus.y, GROUND), (ex, focus.y, base.z), .018, c, M["ink"])
        rod("Cooker_Arm", (ex, focus.y, base.z), (focus.x + s * .1, focus.y, base.z), .013, c, M["ink"])
        rod("Cooker_Foot", (ex, focus.y - .4, GROUND + .02), (ex, gy + .55, GROUND + .02), .018, c, M["ink"])
        rod("Cooker_Stay", (ex, gy + .5, GROUND + .02), (gx + s * .6, gy + .12, DISH.z + .1), .016, c, M["ink"])
    rod("Cooker_Bar", (gx - .95, gy + .5, GROUND + .02), (gx + .95, gy + .5, GROUND + .02), .018, c, M["ink"])
    arrow("Arrow_Cooker", focus + Vector((0, 0, .3)), 1.7, CAMS["CAM_Cooker"][0])


DROP = Vector((-2.6, 3.2, GROUND + 1.25))


def taro_leaf(c, tip, yaw, size, name):
    """Heart-shaped arbi leaf ending in a drip tip at `tip`; ribs are the leaf's own raised veins."""
    verts, faces, n, k = [], [], 30, 12
    place = Matrix.Translation(tip) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(math.radians(24), 4, "X")
    for i in range(n + 1):
        t = i / n  # 0 tip .. 1 back
        w = size * .42 * (math.sin(math.pi * min(1, t ** .8 * .86)) ** .85) if t else .0006
        for j in range(-k, k + 1):
            u = j / k
            vein = abs(math.sin((t * 9 - abs(u) * 2.2) * math.pi)) ** 14
            z = size * (.05 * abs(u) ** 1.5 + .05 * math.sin(t * 2.6)) - size * .008 * vein * (1 - abs(u)) - size * .014 * math.exp(-(u * 14) ** 2)
            verts.append(place @ Vector((u * w, t * size, z)))
    r = 2 * k + 1
    faces = [(i * r + j, i * r + j + 1, (i + 1) * r + j + 1, (i + 1) * r + j) for i in range(n) for j in range(r - 1)]
    o = mesh(name, verts, faces, c, M["leaf_light"])
    s = o.modifiers.new("Thick", "SOLIDIFY")
    s.thickness = size * .006
    joint = place @ Vector((0, size * .72, size * .04))
    xs.tube(name + "_Stem", [joint, joint + Vector((0, .1, -.35)), Vector((joint.x, joint.y + .1, GROUND))], .009, c, M["leaf"])
    return place


def dewdrop():
    c = C["Dewdrop"]
    p = taro_leaf(c, DROP, 1.0, .34, "Leaf_Hero")
    prof = [(0, -.0125)] + [(.0125 * math.cos(a), .0125 * math.sin(a)) for a in [-math.pi / 2 + i / 30 * (math.pi * .84) for i in range(1, 31)]]
    prof += [(.0032, .0145), (.0012, .018), (0, .0185)]
    o = xs.lathe("Dewdrop", prof, c, M["drop"], seg=64, loc=DROP - Vector((0, 0, .0165)))
    bm = bmesh.new()  # outward normals, or Cycles swaps the refractive index
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    xs.shade_smooth(o)
    for u, t, r in ((.02, .09, .006), (-.035, .15, .008), (.05, .2, .005), (.0, .24, .01)):
        xs.sphere("Leaf_Bead", r, p @ Vector((u, t, .34 * .05 + r * .5)), c, M["drop"], scale=(1, 1, .8), sub=1)
    for i, (dx, dy, dz, yaw) in enumerate(((.62, .35, -.3, -1.2), (.42, .5, -.35, -.7), (-.1, .7, -.45, .1))):
        taro_leaf(c, DROP + Vector((dx, dy, dz)), yaw, .4, f"Leaf{i}")


def rainbow(cam_pos):
    """Bow for one viewer: centred on the point opposite the sun, red outside at 42.4 deg, violet inside at 40.6."""
    for o in list(C["Rainbow"].objects):
        bpy.data.objects.remove(o)
    ax, d = -SUN, 165.0
    u = ax.cross(Vector((0, 0, 1))).normalized()
    v = u.cross(ax).normalized()
    stops = [(40.3, xs.SPECTRUM[0], 0)] + [(40.6 + 1.8 * i / 6, c, 1) for i, c in enumerate(xs.SPECTRUM)] + [(42.8, xs.SPECTRUM[-1], 0)]
    seg, verts, cols, faces = 160, [], [], []
    for ang, col, al in stops:
        for i in range(seg + 1):
            a = math.pi * i / seg
            r = d * math.tan(math.radians(ang))
            verts.append(Vector(cam_pos) + ax * d + (u * math.cos(a) + v * math.sin(a)) * r)
            cc = xs.rgba(col)
            cols.append((cc[0], cc[1], cc[2], al))
    for j in range(len(stops) - 1):
        for i in range(seg):
            k = j * (seg + 1) + i
            faces.append((k, k + 1, k + seg + 2, k + seg + 1))
    m = bpy.data.materials.get("XRS_Rainbow")
    if not m:
        m = bpy.data.materials.new("XRS_Rainbow")
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out, mix = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeMixShader")
        a, e, t = nt.nodes.new("ShaderNodeVertexColor"), nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeBsdfTransparent")
        k = nt.nodes.new("ShaderNodeMath")
        k.operation, k.inputs[1].default_value, a.layer_name = "MULTIPLY", .62, "Col"
        e.inputs[1].default_value = 1.25
        nt.links.new(a.outputs["Color"], e.inputs[0])
        nt.links.new(a.outputs["Alpha"], k.inputs[0])
        nt.links.new(k.outputs[0], mix.inputs[0])
        nt.links.new(t.outputs[0], mix.inputs[1])
        nt.links.new(e.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs[0])
    o = mesh("Rainbow", verts, faces, C["Rainbow"], m, cols)
    o.visible_shadow = False
    o.visible_diffuse = False


# --------------------------------------------------------------------------- sky, light, cameras
def sky():
    w = bpy.data.worlds.new("XRS_HillSky")
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new("ShaderNodeOutputWorld"), nt.nodes.new("ShaderNodeBackground")
    tc, sep, ramp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, xs.rgba("#BFE6F7")
    e[1].position, e[1].color = .75, xs.rgba("#1559B8")
    mid = e.new(.22)
    mid.color = xs.rgba("#4C9FE0")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[1].default_value = 1.0
    d = bpy.data.lights.new("Sun", "SUN")
    d.energy, d.angle, d.color = 4.2, math.radians(1.2), (1.0, .93, .8)
    o = bpy.data.objects.new("Sun", d)
    C["Rig"].objects.link(o)
    aim(o, (0, 0, 1), SUN)


# name: position, target, lens, Pixi (side, lift, depth, expression, pose) or None
CAMS = {
    "CAM_Hero": ((0.6, -13.0, 4.3), (2.2, 30, 5.6), 20, (.1, -.5, 2.3, "happy", "wave")),
    "CAM_Grove": ((-10.2, 2.2, 2.9), (-19, 2.0, 3.3), 26, (.72, .1, 1.8, "curious", "point")),
    "CAM_Lake": ((-.9, 8.4, 2.5), (-.35, 20, 1.95), 23, None),
    "CAM_Bend": ((14.4, -5.6, GROUND + 1.6), (12.0, -1.0, GROUND + 2.2), 34, (-.72, -.25, 1.5, "careful", "point")),
    "CAM_Ambulance": ((13.1, -20.12, GROUND + 1.62), (13.28, -19.0, GROUND + 1.36), 30, (-.76, .3, 1.4, "surprised", "point")),
    "CAM_Cooker": ((-1.5, -3.3, GROUND + 1.55), (-4.75, -2.55, GROUND + 1.15), 30, (-.76, .05, 1.6, "happy", "point")),
    "CAM_Dewdrop": ((-2.6, 3.08, GROUND + 1.222), (-2.604, 3.2, GROUND + 1.236), 40, None),
    "CAM_Rainbow": ((5.3, 9.6, 2.75), (10.5, 40, 5.6), 21, (-.62, -.3, 2.0, "surprised", "point")),
}


def cameras():
    out = {}
    for name, (pos, tgt, lens, px) in CAMS.items():
        d = bpy.data.cameras.new(name)
        d.lens, d.clip_start, d.clip_end = lens, .01, 900
        cam = bpy.data.objects.new(name, d)
        C["Rig"].objects.link(cam)
        cam.location = pos
        fwd = (Vector(tgt) - Vector(pos)).normalized()
        cam.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
        pc = coll("Pixi_" + name[4:])
        out[name] = (cam, pc)
        if px:
            side, lift, depth, expr, pose = px
            right = fwd.cross(Vector((0, 0, 1))).normalized()
            half = depth * 18 / lens
            p = Vector(pos) + fwd * depth + right * side * half + right.cross(fwd) * lift * half * .5625
            xs.build_pixi(pc, p, face_towards=pos, expr=expr if expr in xs.PIXI_EXPRESSIONS else "happy", pose=pose, name="Pixi_" + name[4:])
    pc = out["CAM_Lake"][1]  # here Pixi is the eye the reflected ray reaches
    xs.build_pixi(pc, EYE + Vector((.12, 0, 0)), face_towards=(-3, 13, 1.6), expr="curious", pose="rest", name="Pixi_Lake")
    dew = bpy.data.objects["CAM_Dewdrop"].data
    dew.dof.use_dof, dew.dof.focus_distance, dew.dof.aperture_fstop = True, .115, 22
    return out


RAYS = {"CAM_Grove": ("Sunbeam", "Sunspot", "Arrow_Grove"), "CAM_Bend": ("Arrow_Bend",), "CAM_Ambulance": ("Arrow_Amb",),
        "CAM_Lake": ("LakeRay", "Lake_Normal", "Lake_Angle", "Lake_Ripple", "Arrow_Lake"),
        "CAM_Cooker": ("Cooker_Ray", "Arrow_Cooker")}


def show_for(cam):
    """One lesson at a time: a stop's rays and arrow show only at that stop (the opening view keeps the sunbeams)."""
    for owner, names in RAYS.items():
        for o in bpy.data.objects:
            if o.name.startswith(names):
                o.hide_render = owner != cam and not (cam == "CAM_Hero" and o.name.startswith(("Sunbeam", "Cooker_Ray")))


print("faces:", list(xs.PIXI_EXPRESSIONS))
land()
lake()
KIT = make_plants()
PATH = road()
footpath()
clouds()
village()
tea_stall()
grove(KIT)
lake_stop()
if KIT_MODE:  # the approved bend: a wider rock, and the bus out of the child's sight
    ROADMIRROR = Vector((12.0, -4.8, GROUND + 2.35))  # nearer the child than in the pictures, so it is easy to see in VR
    rock("Bend_Rock3", (18.9, -7.7, GROUND + .3), (2.8, 3.0, 4.4), C["Bend"], 8)
bend()
ambulance()
if KIT_MODE:
    bpy.data.objects["Bus"].location = (28.6, -2.9, GROUND + .09)
    leaf = taro_leaf(C["Dewdrop"], DROP, 1.0, .55, "HeroLeaf")  # a big arbi leaf, so a child can hold its edge
    for i_, (dx, dy, dz, yaw_) in enumerate(((.8, .5, -.4, -1.2), (.55, .75, -.45, -.7), (-.2, 1.0, -.55, .1))):
        taro_leaf(C["Dewdrop"], DROP + Vector((dx, dy, dz)), yaw_, .45, f"Leaf{i_}")
    print("EXPORT leaf placement", [[round(v, 5) for v in r] for r in leaf])
    for nm, x_, y_ in (("flower", -11.9, -1), ("flowerhead", -14.35, .75), ("cooker", -2.35, -3.75), ("dew", -2.5, 2.7), ("rainbow", 2, 7), ("scooter", 13.1, -20.12), ("hero", .6, -13)):
        print("EXPORT ground", nm, round(height(x_, y_), 3))
    for x_, y_, s_ in ((-7, -27, 1.1), (4, -33, 1.2), (12, -40, 1), (22, -38, 1.1)):
        broad(KIT, C["Land"], x_, y_, s_)
    plant_land(KIT, PATH)
    bpy.context.view_layer.update()
    kit_export.export(OUT, SUN)
    sys.exit(0)
cooker()
dewdrop()
sky()
RIGS = cameras()
if "--steps" in ARGS:
    import light_world_steps as steps  # noqa: E402
    steps.build(globals())
plant_land(KIT, PATH)  # last: every operator call gets slower as the scene fills up
xs.render_settings(samples=SAMPLES, exposure=-0.15)
sc = bpy.context.scene
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1600, 900, PERCENT
sc.cycles.transparent_max_bounces = 24
rainbow(CAMS["CAM_Hero"][0])
sc.camera = RIGS["CAM_Hero"][0]
os.makedirs(os.path.join(OUT, "renders"), exist_ok=True)
if "--steps" not in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "light_world.blend"))
if "--steps" in ARGS:
    steps.render(globals(), ONLY, OUT)
elif "--render" in ARGS:
    for name in ONLY or list(CAMS):
        for other, (_cam, pc) in RIGS.items():
            for o in pc.objects:
                o.hide_render = other != name
        show_for(name)
        rainbow(CAMS[name][0])
        sc.camera = RIGS[name][0]
        sc.render.filepath = os.path.join(OUT, "renders", name + ".png")
        bpy.ops.render.render(write_still=True)
        print("rendered", name, flush=True)
print("DONE", len(bpy.data.objects), "objects")
