"""Plant Pollination: the school kitchen garden, one outdoor world at true size (metres), for approval pictures.

Usage: blender --factory-startup -b --python scripts/blender/build_pollination_garden.py -- <out> [--only 1,4a]
       [--samples N] [--percent P]
Brief: docs/superpowers/specs/2026-12-31-plant-pollination-brief.md. The learner starts at (0, 0) looking to +Y,
with the low morning sun behind them on the left. Flowers and visitors are built in pollination_plants.py; the
school and village are the project's own Rainwater models. Nothing is downloaded.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pollination_plants as P  # noqa: E402
import xrs_lab as lab  # noqa: E402
import xrs_style as xs  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(ARGS[0])


def arg(flag, default):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS else default


KIT = "--kit" in ARGS  # the light copy for the app: same garden, far fewer pieces (export_pollination_kit.py)
if KIT:
    import export_pollination_kit as kit
    kit.simplify_shapes()
    if "--closeups" in ARGS:  # the finer copies of what stands close to the child
        import export_pollination_closeups as closeups
        closeups.prepare()


def less(full, light):
    return light if KIT else full


ONLY = [x for x in arg("--only", "").split(",") if x]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
xs.FONT_PATH = os.path.abspath("tmp/pollination/Nunito-Black.ttf")
ROOT = xs.collection("PollinationGarden")
C = {k: xs.collection(k, ROOT) for k in ("Land", "Far", "Plants", "Props", "Rig", "Kit")}
STOPS = ("0", "1", "2", "3", "4a", "4b", "4c", "5", "6", "7")
for _k in ("Land", "Plants"):  # thousands of leaves: linked at the very end, or every operator call crawls
    ROOT.children.unlink(C[_k])
SC = {k: xs.collection("Stop_" + k, ROOT) for k in STOPS}  # things that show only at one stop
SUN = Vector((-.62, -.60, .56)).normalized()
Z = Vector((0, 0, 1))
smooth, mix, col, TAU = P.smooth, P.mix, P.col, math.tau

NET, OPEN, BED = Vector((-1.9, 3.5, 0)), Vector((1.9, 3.5, 0)), (2.7, 2.0)
RED, PINK, MARI, MAIZE, TABLE = Vector((-4.7, 7.7, 0)), Vector(less((-2.0, 9.0, 0), (-2.42, 7.82, 0))), Vector((1.0, 8.4, 0)), Vector((5.9, 8.6, 0)), Vector((6.0, 3.3, 0))
PATH = [Vector(p) for p in ((0, -3.5), (0, .6), (-3.0, 1.3), (-4.2, 3.4), (-3.7, 5.9), (-1.0, 6.5), (2.0, 6.5), (4.1, 6.3), (4.3, 3.6), (3.2, 1.3), (0, .6))]

M = {
    "leaf": P.painted(.55, .22, "Leaf"), "matte": P.painted(.95, 0, "Ground"), "wood": xs.mat("wood", grain_scale=1.2),
    "white": xs.mat("painted_metal", "#F6F6F2", label="White"), "steel": xs.mat("brushed_metal"),
    "clay": xs.flat("#C8683A", "Clay", .8), "brick": xs.flat("#B9553A", "Brick", .85), "cloud": xs.flat("#FFFFFF", "Cloud", 1.0),
    "net": xs.flat("#FFFFFF", "Net", .8), "bamboo": xs.flat("#D8B45C", "Bamboo", .6), "red": xs.mat("fabric", "#F0461C", label="Sock"),
    "arrow": xs.glow("#FFC300", 1.0, "Arrow"), "ink": xs.glow("#160A33", 1.0, "ArrowInk"), "ring": xs.glow("#FFC300", 1.1, "Ring"),
    "life": xs.glow("#3EE06B", 1.05, "Life"), "stop": xs.glow("#FF4545", 1.0, "Wrong"), "glass": xs.mat("glass"),
    "blue": xs.mat("painted_metal", "#1F6FD0", label="Blue"), "bristle": xs.flat("#F3E3C0", "Bristle", .9),
}


def dist_path(p):
    return min(((p - (a + (b - a) * max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared)))).length for a, b in zip(PATH, PATH[1:])))


def in_bed(x, y, m=.12):
    for ctr, (w, d) in ((NET, BED), (OPEN, BED), (MARI, (2.5, 1.5)), (MAIZE, (3.4, 1.7))):
        if abs(x - ctr.x) < w / 2 + m and abs(y - ctr.y) < d / 2 + m:
            return True
    return False


def grassy(x, y):
    return dist_path(Vector((x, y))) > .58 and not in_bed(x, y)


def height(x, y):
    n = noise.noise(Vector((x * .35, y * .35, 0)))
    return .035 * n - .02 * (1 - smooth(.35, .7, dist_path(Vector((x, y))))) + .9 * smooth(16, 70, math.hypot(x, y - 4)) * (.4 + n)


# --------------------------------------------------------------------------- helpers
def place(o, loc, axis=(0, 0, 1), s=1.0, spin=0.0):
    o.matrix_world = Matrix.Translation(Vector(loc)) @ P.turn(axis) @ Matrix.Rotation(spin, 4, "Z") @ Matrix.Scale(s, 4)
    return o


def inst(name, data, c, loc, axis=(0, 0, 1), s=1.0, spin=0.0):
    o = bpy.data.objects.new(name, data)
    c.objects.link(o)
    return place(o, loc, axis, s, spin)


def rod(name, a, b, r, c, m, seg=10):
    a, b = Vector(a), Vector(b)
    o = xs.cyl(name, r, (b - a).length, (a + b) / 2, c, m, seg=seg, bev=0)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Z.rotation_difference(b - a)
    return o


def arrow(c, tip, scale, face):
    """The shared marker: a flat arrow with a dark edge, pointing down at `tip`, turned to the learner."""
    shape = [(0, 0), (.042, .06), (.016, .06), (.016, .15), (-.016, .15), (-.016, .06), (-.042, .06)]
    root = xs.empty("Arrow", (0, 0, 0), c)
    a = lab.slab("Arrow_Face", shape, .022, c, M["arrow"], loc=(0, -.016, 0), bev=.003)
    b = lab.slab("Arrow_Edge", [(x * 1.28, (z - .075) * 1.17 + .072) for x, z in shape], .02, c, M["ink"], loc=(0, -.008, 0), bev=.002)
    for o in (a, b):
        o.parent, o.visible_shadow = root, False
    root.location, root.scale = tip, (scale,) * 3
    root.rotation_euler = (0, 0, math.atan2(face[1] - tip[1], face[0] - tip[0]) + math.pi / 2)


def ring(c, loc, r, axis=(0, 0, 1), dashed=False, m="ring", thick=.03):
    """Solid ring = take this. Dashed ring = it goes here."""
    q = P.turn(axis)
    n = 14 if dashed else 1
    for i in range(n):
        a0, a1 = TAU * i / n, TAU * (i + (.6 if dashed else 1)) / n
        k = 6 if dashed else 40
        pts = [Vector(loc) + (q @ Vector((r * math.cos(a0 + (a1 - a0) * j / k), r * math.sin(a0 + (a1 - a0) * j / k), 0))) for j in range(k + 1)]
        xs.tube("Ring", pts, r * thick, c, M[m], resolution=4).visible_shadow = False


def trail(c, pts, r, m="life", dots=0):
    xs.tube("Trail", pts, r, c, M[m]).visible_shadow = False
    if dots:
        d = P.Mesh()
        for i in range(dots):
            t = (i + .5) / dots * (len(pts) - 1)
            k = int(t)
            d.ball(Vector(pts[k]).lerp(Vector(pts[k + 1]), t - k), r * 2.4, col("#FFC21A"), 10)
        d.obj("Trail_Pollen", c, P.painted(.85, 0, "Pollen"))


def brush(c, tip, direction, s=1.0, pollen=True):
    """A soft paintbrush; `direction` points from the tip back up the handle."""
    root = xs.empty("Brush", (0, 0, 0), c)
    parts = [xs.lathe("Brush_Hair", [(0, 0), (.0035, .006), (.0062, .016), (.0055, .03)], c, M["bristle"], seg=20),
             xs.lathe("Brush_Band", [(.0056, .029), (.0060, .031), (.0060, .046), (.0048, .048)], c, M["steel"], seg=20),
             xs.lathe("Brush_Handle", [(.0048, .047), (.0066, .07), (.0050, .12), (.0030, .19), (0, .194)], c, M["blue"], seg=20)]
    if pollen:
        d, rnd = P.Mesh(), random.Random(3)
        for _ in range(70):
            z, a = rnd.uniform(.001, .018), rnd.uniform(0, TAU)
            rr = .0006 + (.0056 * smooth(0, .016, z))
            d.ball((rr * math.cos(a), rr * math.sin(a), z), rnd.uniform(.0006, .0011), col("#FFC21A"), 6)
        parts.append(d.obj("Brush_Pollen", c, P.painted(.85, 0, "Pollen")))
    for p in parts:
        p.parent = root
    place(root, tip, direction, s)


def hand_lens(c, centre, axis, handle, s=1.0):
    root = xs.empty("Lens", (0, 0, 0), c)
    q = P.turn(axis)
    rim = xs.torus("Lens_Rim", .05, .0045, (0, 0, 0), c, M["blue"])
    rim.matrix_world = Matrix.Translation(centre) @ q @ Matrix.Scale(s, 4)
    h = Vector(handle).normalized()
    rod("Lens_Handle", Vector(centre) + h * .053 * s, Vector(centre) + h * .16 * s, .0075 * s, c, M["wood"], 16)
    root.hide_render = True


# --------------------------------------------------------------------------- land and far view
def land():
    g = P.Mesh()
    grass, grass2, earth, earth2 = col("#4FA53A"), col("#7CC24A"), col("#C98F56"), col("#DDAE74")

    def patch(x0, x1, y0, y1, n):
        def fn(u, v):
            x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * v
            t = smooth(.62, .40, dist_path(Vector((x, y))) + .12 * noise.noise(Vector((x * 2.2, y * 2.2, 3))))
            k = .5 + .5 * noise.noise(Vector((x * .8, y * .8, 9)))
            return (x, y, height(x, y)), mix(mix(grass, grass2, k), mix(earth, earth2, .5 + .5 * noise.noise(Vector((x * 5, y * 5, 1)))), t)
        g.grid(fn, n, n)
    was, P.COARSE = P.COARSE, 1.0  # its paint is baked into a picture, so it stays fine
    patch(-9, 10, -5, 14, less(210, 170))
    g.obj("Ground_Near", C["Land"], M["matte"])
    P.COARSE = was
    g = P.Mesh()

    def far(u, v):
        r, a = 9 + 240 * u ** 2.2, TAU * v
        x, y = r * math.cos(a) + .5, 4.5 + r * math.sin(a)
        dip = -.12 if r < 13 else 0
        return (x, y, height(x, y) + dip), mix(grass, grass2, .5 + .5 * noise.noise(Vector((x * .12, y * .12, 9))))
    g.grid(far, less(46, 22), less(120, 48), wrap=True)
    g.obj("Ground_Far", C["Land"], M["matte"])


def hills():
    m = P.Mesh()
    for R, h, a, b, sd in ((210, 26, "#3E8E4C", "#6DB85A", 1), (235, 44, "#5C9FB0", "#8CC3CF", 5)):
        def fn(u, v, R=R, h=h, a=a, b=b, sd=sd):
            t = math.radians(-10) + math.radians(200) * v
            n = .5 + .5 * noise.fractal(Vector((math.cos(t) * 3, math.sin(t) * 3, sd)), .8, 2.1, 4)
            return (R * math.cos(t), R * math.sin(t), -3 + h * (.35 + .8 * n) * u), mix(col(a), col(b), u)
        m.grid(fn, less(5, 2), less(150, 60))
    m.obj("Hills", C["Far"], M["matte"])


def glb(name, loc, yaw=0.0, s=1.0):
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f"apps/web/public/models/rainwater/{name}.glb"))
    objs = list(bpy.context.selected_objects)
    top = xs.empty(name, (0, 0, 0), C["Far"])
    for o in objs:
        xs.link(o, C["Far"])
        if o.type == "MESH":
            o.data["imported"] = True  # its corners are split, see pieces_of
        if o.parent not in objs:
            o.parent = top
    top.location, top.scale, top.rotation_euler = loc, (s,) * 3, (0, 0, yaw)


TREES = []  # each tree of the light copy and its round parts: the app hangs leafy sprays on them


def tree(x, y, s, seed):
    rnd = random.Random(seed)
    blobs = [((0, 0, 4.6), 1.7)] + [((1.5 * math.cos(a + seed), 1.5 * math.sin(a + seed), 3.9 + rnd.uniform(-.3, .7)), rnd.uniform(.95, 1.3)) for a in (0, 1.25, 2.5, 3.75, 5)]
    m = P.Mesh()
    for (p, r) in blobs:
        m.ball(p, r * less(.86, .66), col(less("#256B33", "#17481F")), less(14, 8))
    m.tube([(0, 0, -.3), (.05, 0, 1.5), (0, .05, 3.6)], .26, .14, col("#6B442A"), col("#7F5636"), 10)
    wood, m = m, P.Mesh() if KIT else m
    for _ in range(less(3600, 420)):
        p, r = rnd.choices(blobs, [b[1] ** 2 for b in blobs])[0]
        n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.25, 1))).normalized()
        q = Vector(p) + n * r * rnd.uniform(.86, 1.08)
        d = (n + Vector((rnd.gauss(0, .5), rnd.gauss(0, .5), rnd.gauss(-.3, .4)))).normalized()
        sd = d.cross(n + Vector((.01, .02, .3))).normalized()
        L, k = less(.19, .42) * rnd.uniform(.7, 1.3), len(m.v)
        cc = mix(col("#2F8A3C"), col("#94D24A"), min(1, max(0, .45 + .4 * n.z + rnd.uniform(-.2, .2))))
        m.v += [q - d * L, q + sd * L * .5, q + d * L, q - sd * L * .5]
        m.c += [cc] * 4
        m.f.append((k, k + 1, k + 2, k + 3))
    for name, part in ((("Tree", wood), ("Spray_Tree", m)) if KIT else (("Tree", m),)):
        o = part.obj(name, C["Far"], M["leaf"], flat=True)
        place(o, (x, y, height(x, y)), s=s, spin=seed)
    TREES.append((o, blobs, s))


def clouds():
    rnd = random.Random(3)
    for x, y, z, s in ((-95, 170, 62, .8), (20, 200, 74, 1.0), (110, 180, 58, .75), (-30, 190, 50, .5)):
        for k in range(8):
            o = xs.sphere("Cloud", rnd.uniform(6, 11) * s, (x + (k - 4) * 8.5 * s, y + rnd.uniform(-5, 5), z + rnd.uniform(0, 4) * s), C["Far"], M["cloud"], scale=(1.2, 1, .72), seg=less(20, 8))
            o.visible_shadow = False


def sky():
    w = bpy.data.worlds.new("GardenSky")
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new("ShaderNodeOutputWorld"), nt.nodes.new("ShaderNodeBackground")
    tc, sep, ramp = (nt.nodes.new("ShaderNode" + n) for n in ("TexCoord", "SeparateXYZ", "ValToRGB"))
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0, xs.rgba("#C9EBF8")
    e[1].position, e[1].color = .75, xs.rgba("#1559B8")
    e.new(.24).color = xs.rgba("#4C9FE0")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    d = bpy.data.lights.new("Sun", "SUN")
    d.energy, d.angle, d.color = 4.3, math.radians(1.0), (1.0, .92, .78)
    o = bpy.data.objects.new("Sun", d)
    C["Rig"].objects.link(o)
    o.rotation_mode, o.rotation_quaternion = "QUATERNION", Z.rotation_difference(SUN)


def tufts():
    ms = []
    for s in range(4):
        rnd, m = random.Random(s), P.Mesh()
        for _ in range(less(24, 7)):
            a, r0 = rnd.uniform(0, TAU), rnd.uniform(0, .07)
            b = Vector((r0 * math.cos(a), r0 * math.sin(a), 0))
            d, sd, h = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(.02, .09), Vector((-math.sin(a), math.cos(a), 0)) * less(.0055, .010), rnd.uniform(.07, .18)
            k = len(m.v)
            m.v += [b - sd, b + sd, b + d * .5 + sd * .8 + Z * h * .6, b + d * .5 - sd * .8 + Z * h * .6, b + d * 1.4 + Z * h]
            m.c += [col("#2F7F30")] * 2 + [col("#5DB03F")] * 2 + [col("#A6DB5E")]
            m.f += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
        ms.append(m.data("Tuft", M["leaf"], flat=True))
    n = 0
    while n < less(3400, 620):
        x, y = random.uniform(-9, 10), random.uniform(-3.5, 14)
        if dist_path(Vector((x, y))) < .58 or in_bed(x, y) or (Vector((x, y, 0)) - RED).length < .5 or (abs(x - TABLE.x) < .9 and abs(y - TABLE.y) < .5):
            continue
        inst("Tuft", random.choice(ms), C["Land"], (x, y, height(x, y)), s=random.uniform(.6, 1.25), spin=random.uniform(0, TAU))
        n += 1


# --------------------------------------------------------------------------- beds and plants
def bed(ctr, w, d, name):
    m = P.Mesh()

    def soil(u, v):
        x, y = (u - .5) * w, (v - .5) * d
        edge = min(1, 7 * min(u, 1 - u, v, 1 - v))
        n = noise.fractal(Vector((x * 9 + ctr.x, y * 9, ctr.y)), .7, 2.2, 4)
        return (ctr.x + x, ctr.y + y, .04 + .09 * edge ** .5 + .028 * n), mix(col("#4A2C1A"), col("#8A5732"), max(0, min(1, .5 + .6 * n)))
    m.grid(soil, int(w * less(48, 12)), int(d * less(48, 12)))
    m.obj(name + "_Soil", C["Plants"], M["matte"])
    k = 0
    for (a, b, L) in (((-w / 2, -d / 2), (1, 0), w), ((-w / 2, d / 2), (1, 0), w), ((-w / 2, -d / 2), (0, 1), d), ((w / 2, -d / 2), (0, 1), d)):
        n = int(L / .235)
        for i in range(n + 1):
            t = i * L / n
            o = inst("Brick", BRICK, C["Plants"], (ctr.x + a[0] + b[0] * t, ctr.y + a[1] + b[1] * t, .055 + .006 * math.sin(k * 2.1)), spin=(0 if b[0] else math.pi / 2) + .05 * math.sin(k * 1.7))
            o.name = f"Brick{k}"
            k += 1


def leaf_at(c, base, top, tilt, s, spin, lib):
    base, top = Vector(base), Vector(top)
    mid = (base + top) / 2 + Vector((0, 0, (top - base).length * .18))
    P.Mesh().tube(P.bezier(base, mid, top, 7), .0052 * s, .0036 * s, col("#6DAE3E"), col("#9CCB58"), 6).obj("LeafStalk", c, M["leaf"])
    return inst("PumpkinLeaf", random.choice(lib), c, top, tilt, s, spin)


def vine(ctr, seed, gaps):
    """Pumpkin leaves on their own stalks over the bed; `gaps` are (x, y, radius) kept clear for a stop's hero things."""
    rnd = random.Random(seed)
    w, d = BED
    for k in range(5):
        y0 = ctr.y - d / 2 + .25 + k * .38
        pts = [Vector((ctr.x - w / 2 + .15 + i * .3, y0 + .1 * math.sin(i * 1.3 + k), .135 + .015 * math.sin(i * 2.2))) for i in range(9)]
        P.Mesh().tube(pts, .0085, .006, col("#5C9A32"), col("#8CBF4A"), 7).obj("Vine", C["Plants"], M["leaf"])
    n, tries, done = 0, 0, []
    while n < 74 and tries < 4000:
        tries += 1
        x, y = ctr.x + rnd.uniform(-.5, .5) * (w - .15), ctr.y + rnd.uniform(-.5, .5) * (d - .1)
        if any(math.hypot(x - gx, y - gy) < gr for gx, gy, gr in gaps) or any(math.hypot(x - a, y - b) < .175 for a, b in done):
            continue
        done.append((x, y))
        h = rnd.uniform(.27, .46) * (1 - .22 * smooth(ctr.y, ctr.y - d / 2, y))
        out = Vector((rnd.uniform(-.35, .35), rnd.uniform(-.55, .05), 1)).normalized()
        leaf_at(C["Plants"], (x + rnd.uniform(-.06, .06), y + .08, .12), (x, y, h), out, rnd.uniform(.78, 1.12), rnd.uniform(-2.4, -.7), LEAVES)
        n += 1


def flower(kind, c, loc, axis, s=1.0, spin=0.0, **kw):
    r, parts = P.pumpkin_flower(c, kind, female=kind == "Female", **kw)
    place(r, loc, axis, s, spin)
    mw = r.matrix_world.copy()
    parts["stem"] = Vector((.01, .01, -.112)) if kind == "Female" else Vector((.012, .01, -.15))  # where the short stalk ends
    return {k: mw @ v for k, v in parts.items()}


def net_tunnel(ctr, open_front=False, c=None):
    """White hoops and a fine net. Real threads (a wire mesh), so nothing see-through is layered."""
    c = c or C["Plants"]
    w, d, h = BED[0] + .16, BED[1] + .16, 1.05

    def prof(v):  # flat-sided arch across the bed's depth
        a = math.pi * v
        return ctr.y - math.cos(a) * d / 2 * (1 if v in (0, 1) else 1), .06 + h * math.sin(a) ** .62

    m, cell = P.Mesh(), .055
    nx, ny = int(w / cell), int((d + 2 * h) / cell)
    m.grid(lambda u, v: ((ctr.x + (u - .5) * w, prof(v)[0], prof(v)[1]), (1, 1, 1, 1)), nx, ny)
    if open_front:
        m.f = [f for f in m.f if not (sum(m.v[i].y for i in f) / 4 < ctr.y - .1 and abs(sum(m.v[i].x for i in f) / 4 - ctr.x) < .95)]
    for sx in (-1, 1):
        m.grid(lambda u, v, sx=sx: ((ctr.x + sx * w / 2, prof(v)[0], .06 + (prof(v)[1] - .06) * u), (1, 1, 1, 1)), int(h / cell), ny)
    o = m.obj("Net", c, M["net"], flat=True)
    wf = o.modifiers.new("Threads", "WIREFRAME")
    wf.thickness, wf.use_even_offset = .0021, False
    o.visible_shadow = False
    for i in range(4):
        x = ctr.x + (i / 3 - .5) * w
        xs.tube("Hoop", [(x, *prof(k / 14)) for k in range(15)], .011, c, M["white"], resolution=6)
    rod("Net_Ridge", (ctr.x - w / 2, ctr.y, .06 + h), (ctr.x + w / 2, ctr.y, .06 + h), .009, c, M["white"])
    if open_front:  # the flap, rolled up under the ridge
        rod("Net_Roll", (ctr.x - .95, ctr.y - .16, h + .02), (ctr.x + .95, ctr.y - .16, h + .02), .032, c, M["net"], 16)


def hibiscus_leaf():
    m = P.Mesh()

    def fn(u, v):
        s = v * 2 - 1
        w = .030 * math.sin(math.pi * min(.985, u ** .72)) ** .85 * (1 + .05 * math.sin(u * 50) * abs(s))
        return (.09 * u, s * w, .010 * math.sin(u * 2.6) + .009 * s * s - .012 * u * u), mix(mix(col("#1F6B2C"), col("#4FA83A"), .3 + .5 * u * abs(s)), col("#A5D66A"), .8 * math.exp(-(s * 9) ** 2))
    m.grid(fn, 9, 6)
    return m.data("HibiscusLeaf", P.painted(.32, .18, "LeafGloss"))


def bush(ctr, R, H, seed, blooms, body, eye, rim, gaps=()):
    rnd = random.Random(seed)
    m = P.Mesh()
    for i in range(13):
        a, t = i * 2.4, rnd.uniform(.35, .85)
        e = ctr + Vector((math.cos(a) * R * t, math.sin(a) * R * t, H * rnd.uniform(.72, .98)))
        m.tube(P.bezier(ctr + Vector((.05 * math.cos(a), .05 * math.sin(a), -.03)), ctr + Vector((math.cos(a) * R * t * .4, math.sin(a) * R * t * .4, H * .5)), e, 9), .017, .005, col("#7A5636"), col("#6D8F3E"), 7)
    m.obj("Bush_Stems", C["Plants"], P.painted(.8, 0, "Bark"))
    for _ in range(less(1500, 560)):
        n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.15, .9))).normalized()
        k = rnd.uniform(.55, 1.04)
        p = ctr + Vector((n.x * R * k, n.y * R * k, H * .58 + n.z * H * .46 * k))
        if p.z < .12 or any((p - Vector(g)).length < gr for g, gr in gaps):
            continue
        d = (n + Vector((rnd.gauss(0, .5), rnd.gauss(0, .5), rnd.gauss(-.35, .35)))).normalized()
        up = (n * .5 + Z).normalized()
        y = up.cross(d).normalized()
        o = inst("Spray_Leaf", HLEAF, C["Plants"], (0, 0, 0))
        s = rnd.uniform(.8, 1.45) * less(1, 1.45)
        o.matrix_world = Matrix.Translation(p) @ Matrix((d, y, d.cross(y))).transposed().to_4x4() @ Matrix.Scale(s, 4)
    out = []
    for i, (dx, dy, dz, ax) in enumerate(blooms):
        r, parts = P.hibiscus(C["Plants"], f"Hibiscus{seed}_{i}", body, eye, rim, detail=.75, seed=seed * 10 + i)
        place(r, ctr + Vector((dx, dy, dz)), ax, 1.12, i)
        out.append({k: r.matrix_world @ v for k, v in parts.items()} | {"at": ctr + Vector((dx, dy, dz))})
    return out


def marigolds():
    if KIT:
        P.COARSE, P.FEW = .2, .17
    rnd = random.Random(5)
    heads = [P.marigold(s, *cc).data("Marigold", P.painted(.7, .15, "MariPetal")) for s, cc in enumerate((("#FF8A00", "#FFB81F"), ("#FFB000", "#FFD84A"), ("#F2600C", "#FF9A2E")))]
    leaf = (kit.marigold_leaf() if KIT else P.marigold_leaf()).data("MarigoldLeaf", M["leaf"])
    for i in range(9):
        for j in range(5):
            x, y = MARI.x - 1.08 + i * .27 + rnd.uniform(-.05, .05), MARI.y - .56 + j * .28 + rnd.uniform(-.05, .05)
            h = rnd.uniform(.32, .46)
            stem = P.Mesh()
            for k in range(rnd.choice((2, 3, 3))):
                a = rnd.uniform(0, TAU)
                tip = Vector((x + math.cos(a) * .075 * k, y + math.sin(a) * .075 * k, h - .05 * k + .1))
                stem.tube(P.bezier((x, y, .1), (x, y, h * .7), tip - Z * .016, 6), .0042, .003, col("#4E8F35"), col("#7DB548"), 5)
                if (tip - BFLY).length > .10:
                    inst("Marigold", heads[(i + j + k) % 3], C["Plants"], tip, (rnd.uniform(-.25, .25), rnd.uniform(-.45, .1), 1), rnd.uniform(.95, 1.3), rnd.uniform(0, TAU))
            for k in range(less(20, 8)):
                a, z = k * 2.4, .13 + .3 * k / less(20, 8) * (h / .4)
                d = Vector((math.cos(a), math.sin(a), rnd.uniform(.15, .7))).normalized()
                yv = Z.cross(d).normalized()
                o = inst("MarigoldLeaf", leaf, C["Plants"], (0, 0, 0))
                o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix((d, yv, d.cross(yv))).transposed().to_4x4() @ Matrix.Scale(rnd.uniform(1.0, 1.6) * less(1, 1.25), 4)
            stem.obj("MarigoldStem", C["Plants"], M["leaf"])
    # the butterfly's flower stands a little higher than the rest
    P.Mesh().tube([BFLY - Vector((0, 0, .4)), BFLY - Vector((.01, 0, .2)), BFLY - Z * .016], .0045, .0035, col("#4E8F35"), col("#7DB548"), 6).obj("MariHeroStem", C["Plants"], M["leaf"])
    inst("MarigoldHero", heads[0], C["Plants"], BFLY, (-.1, -.25, 1), 1.25)


def maize_row():
    if KIT:
        P.COARSE, P.FEW = .26, .15
    kinds = []
    for s in range(3):
        g, t, k, spots = P.maize(s + 1, 1.95 + .07 * s)
        kinds.append(((g.data("Maize", M["leaf"]), t.data("Tassel", P.painted(.8, .1, "Tassel")), k.data("Silk", P.painted(.45, .25, "Silk"))), spots))
    spots = []
    for i in range(6):
        for j in range(2):
            v = (i + j) % 3
            x, y = MAIZE.x - 1.45 + i * .58 + .28 * j, MAIZE.y - .55 + j * .85
            # every cob leans towards the learner's side
            cd = kinds[v][1]["dir"]
            spin = math.radians(-105 + 24 * math.sin(i * 2 + j)) - math.atan2(cd.y, cd.x)
            for d in kinds[v][0]:
                inst("Maize", d, C["Plants"], (x, y, .1), spin=spin)
            mw = Matrix.Translation((x, y, .1)) @ Matrix.Rotation(spin, 4, "Z")
            if j == 0:
                spots.append({k: mw @ p for k, p in kinds[v][1].items() if k != "dir"})
    return spots


def windsock(loc, direction):
    c = C["Props"]
    rod("Sock_Pole", loc, Vector(loc) + Z * 2.32, .016, c, M["white"])
    if KIT:
        return  # the app turns the sock itself
    top, d = Vector(loc) + Z * 2.28, Vector(direction).normalized()
    m = P.Mesh()
    m.tube([top + d * (.05 + .065 * i) - Z * .006 * i * i for i in range(8)], .070, .036, col("#F0461C"), seg=18)
    m.f = [f for f in m.f if len(f) == 4]
    n = 18
    for i in range(len(m.c)):
        m.c[i] = col("#FFFFFF") if (i // n) % 2 else col("#F0461C")
    m.obj("Sock", c, P.painted(.8, .2, "Sock"))


def fence():
    c = C["Props"]
    for x in [i * 1.3 - 8.5 for i in range(15)]:
        rod("Fence_Post", (x, 11.7, -.1), (x, 11.7 + .02 * math.sin(x), 1.05 + .05 * math.sin(x * 3)), .032, c, M["bamboo"])
    for z in (.45, .85):
        rod("Fence_Rail", (-8.6, 11.66, z), (9.8, 11.66, z), .022, c, M["bamboo"])


def pot(c, loc, s=1.0):
    return xs.lathe("Pot", [(0, 0), (.062, 0), (.085, .13), (.097, .13), (.097, .165), (.084, .165), (.080, .14), (0, .14)], c, M["clay"], loc=loc, seg=36).__setattr__("scale", (s, s, s))


def table():
    c = C["Props"]
    x, y = TABLE.x, TABLE.y
    for i in range(5):
        xs.box("Table_Plank", (1.9, .15, .035), (x, y - .32 + i * .16, .80), c, M["wood"], bev=.006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            xs.box("Table_Leg", (.07, .07, .80), (x + sx * .82, y + sy * .28, .39), c, M["wood"], bev=.006)
        xs.box("Table_Brace", (.05, .56, .05), (x + sx * .82, y, .25), c, M["wood"], bev=.006)


# --------------------------------------------------------------------------- the stops
import time  # noqa: E402
_T0 = time.time()


def tick(what):
    print(f"{time.time() - _T0:6.1f}s {what}", flush=True)

BRICK = xs.box("BrickMesh", (.225, .105, .085), (0, 0, 0), C["Kit"], M["brick"], bev=.008).data
C["Kit"].hide_render = True
if KIT:
    P.COARSE, P.FEW = .26, .25
LEAVES = [P.pumpkin_leaf(.165, 1, s).data("PumpkinLeaf", M["leaf"]) for s in range(5)]
HLEAF = hibiscus_leaf()
BFLY = Vector((MARI.x - .2, MARI.y - .74, .60))
BEEF = Vector((OPEN.x - .55, OPEN.y - .80, .46))  # the bee's flower, on the open vine
LIFT = less(0, .2)  # in a headset the three flowers must be within a child's reach
NF = [Vector((NET.x - .42, NET.y - .62, .55 + LIFT)), Vector((NET.x + .05, NET.y - .70, .58 + LIFT)), Vector((NET.x + .48, NET.y - .60, .54 + LIFT))]

land(), hills(), clouds(), sky(), tufts(), fence()
glb("school", (-5.5, 21, 0), .12, 1.5)
for i, (x, y, s) in enumerate(((-13.5, 17, 1.2), (3.5, 19, 1.0), (8.6, 17, 1.15), (14, 20, 1.3), (-17, 9, 1.1), (15, 11, 1.1), (1, 30, 1.2), (22, 27, 1.3), (-22, 25, 1.4), (11, 32, 1.3))):
    tree(x, y, s, i + 1)
rndh = random.Random(8)
for i, (x, y) in enumerate(((14, 44), (21, 47), (28, 43), (35, 48), (42, 45), (19, 55), (31, 56))[:less(7, 4)]):
    glb("sundargram-house", (x, y, height(x, y)), rndh.uniform(-.4, .4), 1.25)

tick("before bed(NET,")
bed(NET, *BED, "NetBed"), bed(OPEN, *BED, "OpenBed"), bed(MARI, 2.5, 1.5, "MariBed"), bed(MAIZE, 3.4, 1.7, "MaizeBed")
PUMP = [(OPEN.x - .15, OPEN.y - .72, .20), (OPEN.x + .62, OPEN.y - .55, .17)]
vine(NET, 11, [(p.x, p.y - .10, .27) for p in NF] + [(NET.x - .9, NET.y - .75, .12)])
vine(OPEN, 23, [(x, y - .05, .25) for x, y, _ in PUMP] + [(BEEF.x, BEEF.y, .17)] + less([], [(OPEN.x - .98, OPEN.y - .85, .2)]))
if KIT:
    P.FEW = .12
for i, (x, y, r) in enumerate(PUMP):
    place(P.pumpkin(C["Plants"], f"Pumpkin{i}", r, 1.0), (x, y, .10), (.12, -.1, 1), 1, i * 1.3)
up = Vector((.05, -.40, .92))
if KIT:  # a female flower beside the bee's male one, to compare what is below them
    PAIR = flower("Female", C["Plants"], (OPEN.x - .98, OPEN.y - .80, .52), (.05, -.62, .78), 1.15, seed=12)
FEM = [flower("Female", C[less("Plants", "Rig")], p, up + Vector((.1 * i - .1, 0, 0)), 1.12, i, seed=i) for i, p in enumerate(NF)]
flower("Male", C["Plants"], (NET.x - .95, NET.y - .55, .50), (-.2, -.6, .8), 1.1, seed=4)
flower("Male", C["Plants"], (NET.x + .98, NET.y - .35, .52), (.2, -.5, .85), 1.1, seed=5)
flower("Male", C["Plants"], (NET.x + .2, NET.y + .25, .56), (0, -.5, .85), 1.1, seed=6)
MALE = flower("Male", C["Plants"], BEEF, (.10, -.72, .69), 1.2, seed=7)
flower("Male", C["Plants"], (OPEN.x + 1.0, OPEN.y - .72, .46), (.2, -.6, .8), 1.1, seed=8)
flower("Male", C["Plants"], (OPEN.x + .1, OPEN.y + .1, .56), (-.1, -.5, .85), 1.1, seed=9)
flower("Female", C["Plants"], (OPEN.x - .95, OPEN.y - .3, .52), (-.2, -.6, .8), 1.1, seed=10)
for part in FEM + [MALE] + less([], [PAIR] if KIT else []):  # long stalks from the flower's own stem down to the vine
    e = part["stem"]
    d = (e - part.get("ovary", part["centre"])).normalized()
    P.Mesh().tube(P.bezier(e - d * .012, e + d * .10, (e.x + .02, e.y + .10, .10), 12), .0056, .0066, col("#5C9A32"), col("#4E8A2C"), 8).obj("FlowerStalk", C["Rig" if KIT and any(part is f for f in FEM) else "Plants"], M["leaf"])

# net: closed at the start, flap rolled up in the mission
CLOSED, FLAP = xs.collection("Net_Closed", ROOT), xs.collection("Net_Flap", ROOT)
if not KIT:  # the app draws the net itself
    net_tunnel(NET, False, CLOSED)
    net_tunnel(NET, True, FLAP)

tick("before BIG = Ve")
BIG = Vector((RED.x + .62, RED.y - 1.22, 1.12))  # stop 2's big flower
SB_AX = Vector((.52, -.80, .28))
RB = bush(RED, .82, 1.62, 1, [(less(.32, .48), less(-.74, -.72), .92, (.2, -.9, .4)), (-.42, -.70, 1.18, (-.35, -.85, .4)), (.74, -.34, 1.30, SB_AX), (-.1, -.68, 1.55, (0, -.7, .7)), (-.52, -.60, .74, (-.6, -.7, .3))],
          "#E3122C", "#6E0418", "#FF4A4F", gaps=[(RED + Vector((.9, -.62, 1.34)), .24)])
PB = bush(PINK, .78, 1.42, 2, [less((-.30, -.74, .88, (-.3, -.9, .35)), (-.66, -.62, 1.08, (-.35, -.85, .4))), (.34, -.68, 1.12, (.3, -.85, .4)), (.02, -.62, 1.36, (0, -.7, .7)), (.50, -.56, .78, (.5, -.8, .3))],
          "#FF7FB0", "#C4124A", "#FFC0D8")
marigolds()
CORN = maize_row()
windsock((MAIZE.x - 1.62, MAIZE.y - 1.15, 0), (1, .12, -.05))
table()

if KIT:
    (closeups if "--closeups" in ARGS else kit).export(sys.modules[__name__])
    sys.exit(0)

tick("before # 1: one")
# 1: one leaf on each vine lifted; arrow on the netted one
c = SC["1"]
LL = Vector((NET.x + .02, NET.y - .80, .34))
leaf_at(C["Plants"], (LL.x, LL.y + .10, .12), LL, (0, -.45, 1), 1.12, -1.57, LEAVES)
arrow(c, LL + Z * .20, 1.5, (0, 0, 0))
ring(c, LL + Vector((0, -.05, .02)), .23, (0, -.45, 1))

# 2: big hibiscus, five times life size, base cut open, brush on the anthers
c = SC["2"]
r, parts = P.hibiscus(c, "BigHibiscus", cut=True, detail=2.2, seed=3)
place(r, BIG, (.10, .10, 1), 5.0)
BP = {k: r.matrix_world @ v for k, v in parts.items()}
pot(c, (BIG.x, BIG.y, .20), 1.9)
xs.cyl("Plinth", .24, .2, (BIG.x, BIG.y, .10), c, M["wood"], bev=.012)
P.Mesh().tube([(BIG.x, BIG.y, .46), (BIG.x + .01, BIG.y, .62), (BIG.x + .015, BIG.y + .05, .74)], .014, .012, col("#3F8F2E"), seg=10).obj("BigStalk", c, M["leaf"])
brush(c, BP["anther"] + Vector((.045, -.02, 0)), (.85, -.25, .42), 1.9)
arrow(c, BP["stigma"] + Z * .05, .85, (BIG.x, BIG.y - 2, 1))
ring(c, BP["stigma"], .055, (.1, -1, .2), dashed=True, thick=.055)

# 3: three trips, drawn as low arcs between the flowers
c = SC["3"]
def hop(a, b, h):
    a, b = Vector(a), Vector(b)
    return [a.lerp(b, i / 12) + Vector((0, -.22 * math.sin(math.pi * i / 12), h * math.sin(math.pi * i / 12))) for i in range(13)]
trail(c, hop(RB[0]["stigma"], RB[1]["stigma"], .16), .010, dots=5)
trail(c, hop(RB[0]["stigma"], PB[0]["stigma"], .55), .010, dots=11)
ring(c, PB[0]["stigma"] + Vector((-.01, -.03, 0)), .11, (-.2, -1, .2), dashed=True)
arrow(c, PB[0]["stigma"] + Z * .17, 1.25, (-2.4, 4, 1))
brush(c, PB[0]["stigma"] + Vector((-.02, -.06, .01)), (.55, -.6, .55), 1.5)

# 4a: bee on the pumpkin flower
c = SC["4a"]
b = P.bee(c, flap=48)
mw = place(b, (0, 0, 0)).matrix_world
fz = P.turn((.10, -.72, .69)).to_3x3() @ Z
d = Vector((-.82, .12, .18))
d = (d - fz * d.dot(fz)).normalized()
b.matrix_world = Matrix.Translation(MALE["centre"] + fz * .0152 + Vector((.006, 0, 0))) @ Matrix((d, fz.cross(d), fz)).transposed().to_4x4() @ Matrix.Scale(1.55, 4)

# 4b: plain tiger on the marigold
c = SC["4b"]
b = P.butterfly(c, open_deg=30)
f = Vector((-.50, .62, .16)).normalized()
b.matrix_world = Matrix.Translation(BFLY + Vector((.006, 0, .043))) @ Matrix((f, Z.cross(f).normalized(), f.cross(Z.cross(f).normalized()))).transposed().to_4x4()

# 4c: sunbird perched beside a hibiscus flower, beak in its throat
c = SC["4c"]
b = P.sunbird(c)
fl = RB[2]
target = fl["at"] + SB_AX.normalized() * .020 + Vector((.016, -.012, -.020))
bx = Vector((-.95, .28, .06)).normalized()
by = Z.cross(bx).normalized()
rot = Matrix((bx, by, bx.cross(by))).transposed()
b.matrix_world = Matrix.Translation(target - rot @ Vector((.0595, 0, .0345))) @ rot.to_4x4()
feet = target - rot @ Vector((.0595, 0, .0345)) + rot @ Vector((.004, 0, -.0335))
P.Mesh().tube(P.bezier(RED + Vector((.45, -.30, .85)), feet + Vector((-.10, .10, -.07)), feet + Vector((-.030, .012, -.006)), 8) + [feet + Vector((0, 0, -.0025)), feet + Vector((.03, -.010, .004)), feet + Vector((.065, -.02, .016))], .0055, .0024, col("#7A5636"), col("#6D9A3E"), 8).obj("Perch", c, M["leaf"])

# 5: pollen drifting from one tassel to the next plant's silks
c = SC["5"]
S0, S1 = CORN[1], CORN[3]
rnd5, dust = random.Random(9), P.Mesh()
for _ in range(300):
    t = rnd5.random() ** .85
    p = S0["tassel"].lerp(S1["silk"], t) + Vector((.10 * math.sin(t * 3), -.34 * math.sin(math.pi * t), .10 * math.sin(math.pi * t)))
    sp = .035 + .13 * math.sin(math.pi * min(1, t * .85 + .1))
    dust.ball(p + Vector((rnd5.gauss(0, sp), rnd5.gauss(0, sp * .6), rnd5.gauss(0, sp))), rnd5.uniform(.0065, .0115), col("#FFC21A"), 6)
dust.obj("WindPollen", c, P.painted(.85, 0, "Pollen"))
arrow(c, S0["tassel"] + Z * .13, 1.3, (5, 5, 1))
ring(c, S1["silk"], .12, (-.1, -1, .15), dashed=True)

# 6: potting table with the big cut-open female flower, the pollen tube, two real-size flowers and the day wheel
c = SC["6"]
T = Vector((TABLE.x - .12, TABLE.y - .02, .82))
r, parts = P.pumpkin_flower(c, "BigFemale", True, True, seed=2)
place(r, T + Z * .42, (0, -.04, 1), 4.6)
G = {k: r.matrix_world @ v for k, v in parts.items()}
xs.cyl("Stand", .15, .03, T + Z * .015, c, M["wood"], bev=.006)
tip = G["stigma"] + Vector((.045, -.045, -.005))
P.Mesh().ball(tip, .017, col("#FFC21A"), 18).obj("BigPollen", c, P.painted(.85, 0, "Pollen"))
goal = G["ovule110"] if "ovule110" in G else G["ovule101"]
sx_, top_, ov_ = G["stigma"].x, G["stigma"].z, G["ovary"].z
trail(c, [tip + Vector((-.006, -.012, -.012)), Vector((sx_ + .022, T.y - .052, top_ - .045)), Vector((sx_ + .008, T.y - .040, top_ - .085)), Vector((sx_ + .003, T.y - .036, top_ - .125)),
          Vector((sx_ + .004, T.y - .020, ov_ + .080)), Vector((sx_ + .006, T.y - .016, ov_ + .055)), goal + Vector((-.010, -.010, .022)), goal + Vector((0, -.010, .006))], .0060)
ring(c, goal + Vector((0, -.012, 0)), .026, (0, -1, 0), dashed=True, thick=.09)
for sx, name in ((-.68, "NoPollen"), (.50, "GotPollen")):
    q = Vector((TABLE.x + sx, TABLE.y - .10, .82))
    pot(c, q, 1.0)
    xs.cyl("PotSoil", .078, .01, q + Z * .142, c, xs.mat("soil"), bev=0)
    P.Mesh().tube(P.bezier(q + Z * .14, q + Vector((.0, 0, .24)), q + Vector((.0, -.03, .30)), 8), .006, .0055, col("#7DB53C"), seg=8).obj("PotStem", c, M["leaf"])
    inst("PotLeaf", LEAVES[1], c, q + Vector((-.05 if sx < 0 else .07, .05, .26)), (-.3 if sx < 0 else .4, -.4, .8), .62, 1.2)
    if sx > 0:
        place(P.pumpkin(c, "YoungPumpkin", .072, .55), q + Vector((.0, -.05, .25)), (0, -.15, 1))
    else:  # shrivelled and yellow, hanging over
        w = P.Mesh()
        w.ball((0, 0, 0), .017, col("#D9B23A"), 16, (1, 1, 1.15), col("#B07A22"))
        for k in range(5):
            a = TAU * k / 5
            w.grid(lambda u, v, a=a: ((math.cos(a) * (.008 + .010 * u) + .007 * (v - .5) * math.sin(a), math.sin(a) * (.008 + .010 * u), -.014 - .045 * u + .004 * math.sin(v * 9 + a)), mix(col("#C98A1E"), col("#8A5A1E"), u)), 6, 4)
        place(w.obj("Shrivelled", c, P.painted(.9, .1, "Dry")), q + Vector((.0, -.035, .285)), (.1, -.25, 1))
W = Vector((TABLE.x + .80, TABLE.y - .22, 1.03))
dial = xs.cyl("DayWheel", .13, .022, W, c, M["blue"], rot=(90, 0, 0), bev=.004)
xs.torus("DayWheel_Rim", .13, .010, W, c, M["white"], rot=(90, 0, 0))
for k in range(8):
    a = TAU * k / 8
    xs.sphere("DayWheel_Knob", .013, W + Vector((math.cos(a) * .10, -.014, math.sin(a) * .10)), c, M["arrow"] if k == 2 else M["white"], sub=0, seg=14)
rod("DayWheel_Post", (W.x, W.y + .02, .82), (W.x, W.y + .02, 1.0), .014, c, M["steel"])
arrow(c, tip + Z * .05, .9, (TABLE.x, 0, 1))

# 7: the learner's brush on the middle female flower
c = SC["7"]
brush(c, FEM[1]["centre"] + Vector((0, -.004, .004)), (.45, -.62, .62), 1.35)
arrow(c, FEM[2]["centre"] + Vector((0, -.02, .125)), .75, (NET.x, 0, 1))
ring(c, FEM[2]["centre"] + Vector((0, -.055, .012)), .10, (0, -.95, .30), dashed=True, thick=.035)

# --------------------------------------------------------------------------- cameras: position, target, lens, Pixi
tick("before CAMS = {")
CAMS = {
    "0": ((.1, -3.6, 2.35), (.15, 6.5, .95), 23, (0, -.42, 3.0, "happy", "wave")),
    "1": ((-.10, -.75, 1.65), (-.10, 3.4, .62), 22, (.02, .10, 3.0, "curious", "point")),
    "2": ((BIG.x + .14, BIG.y - 1.62, 1.52), (BIG.x + .06, BIG.y, 1.40), 38, (.70, -.15, 1.85, "happy", "point")),
    "3": ((-3.35, 3.75, 1.62), (-3.45, 8.3, 1.0), 25, (.10, .56, 2.8, "curious", "point")),
    "4a": (tuple(MALE["centre"] + Vector((.030, -.150, .110))), tuple(MALE["centre"] + Vector((.002, -.004, .010))), 66, None),
    "4b": (tuple(BFLY + Vector((-.06, -.27, .20))), tuple(BFLY + Vector((.004, 0, .042))), 52, None),
    "4c": (tuple(target + Vector((.14, -.42, .015))), tuple(target + Vector((.040, 0, -.004))), 58, None),
    "5": ((5.35, 5.25, 1.55), (5.38, 8.0, 1.66), 28, (-.60, -.66, 2.0, "happy", "point")),
    "6": ((TABLE.x + .04, TABLE.y - 1.80, 1.52), (TABLE.x + .04, TABLE.y, 1.17), 32, (-.80, .56, 2.1, "curious", "point")),
    "7": ((NET.x + .10, NET.y - 1.75, .92), (NET.x + .06, NET.y - .55, .56), 34, (-.70, .52, 1.5, "happy", "point")),
}
RIG = {}
for k, (pos, tgt, lens, px) in CAMS.items():
    d = bpy.data.cameras.new("CAM_" + k)
    d.lens, d.clip_start, d.clip_end = lens, .01, 900
    o = bpy.data.objects.new("CAM_" + k, d)
    C["Rig"].objects.link(o)
    fwd = (Vector(tgt) - Vector(pos)).normalized()
    o.location, o.rotation_euler = pos, fwd.to_track_quat("-Z", "Y").to_euler()
    if k in ("4a", "4b", "4c"):
        d.dof.use_dof, d.dof.focus_distance, d.dof.aperture_fstop = True, (Vector(tgt) - Vector(pos)).length, 45 if k == "4a" else 14
    RIG[k] = o
    if px:
        side, lift, depth, expr, pose = px
        right = fwd.cross(Z).normalized()
        half = depth * 18 / lens
        xs.build_pixi(SC[k], Vector(pos) + fwd * depth + right * side * half + right.cross(fwd) * lift * half * .5625, face_towards=pos, expr=expr, pose=pose, name="Pixi_" + k)

for _k in ("Land", "Plants"):
    ROOT.children.link(C[_k])
xs.render_settings(samples=int(arg("--samples", 96)), exposure=.06)
sc = bpy.context.scene
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1600, 900, int(arg("--percent", 100))
sc.cycles.transparent_max_bounces, sc.cycles.max_bounces = 16, 6
sc.render.use_persistent_data = True
sc.render.image_settings.file_format = "PNG"
os.makedirs(OUT, exist_ok=True)
if "--save" in ARGS:  # build once, then render stops side by side with render_pollination_stops.py
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "garden.blend"), compress=False)
    print("SAVED", len(bpy.data.objects), flush=True)
    sys.exit(0)
for k in ONLY or STOPS:
    for q, cc in SC.items():
        cc.hide_render = q != k and not (k == "0" and q in ("4b",))
    CLOSED.hide_render, FLAP.hide_render = k == "7", k != "7"
    sc.camera = RIG[k]
    sc.render.filepath = os.path.join(OUT, f"stop-{k}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", k, flush=True)
print("DONE", len(bpy.data.objects), flush=True)
