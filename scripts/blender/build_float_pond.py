"""What Floats, What Sinks?: a village pond with stone steps, at true size (metres), for approval pictures.

Usage: blender --factory-startup -b --python scripts/blender/build_float_pond.py -- <out> [--only 1,2a] [--samples N] [--percent P]
Brief: docs/superpowers/specs/2026-12-31-float-or-sink-brief.md. The learner stands at (0, 0) looking to +Y over the pond.
Everything is built here or comes from the project's own village models. Nothing is downloaded.
"""
import ast
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pollination_plants as P  # noqa: E402
import xrs_lab as lab  # noqa: E402, F401  (used by the borrowed arrow)
import xrs_style as xs  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(ARGS[0])
KIT = "--kit" in ARGS  # the light copy for the app, see export_float_kit.py


def arg(flag, default):
    return ARGS[ARGS.index(flag) + 1] if flag in ARGS else default


def less(full, light):
    return full


random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
SHOTS = ("1", "1b", "1c", "2a", "2b", "3", "4", "5", "6", "7")
ROOT = xs.collection("FloatPond")
C = {k: xs.collection(k, ROOT) for k in ("Land", "Far", "Props", "Rig")}
SC = {k: xs.collection("Shot_" + k, ROOT) for k in SHOTS}
SUN = Vector((-.55, -.62, .62)).normalized()
Z = Vector((0, 0, 1))
smooth, mix, col, TAU = P.smooth, P.mix, P.col, math.tau
M = {
    "leaf": P.painted(.55, .22, "Leaf"), "matte": P.painted(.95, 0, "Ground"), "cloud": xs.flat("#FFFFFF", "Cloud", 1.0),
    "arrow": xs.glow("#FFC300", 1.0, "Arrow"), "ink": xs.glow("#160A33", 1.0, "ArrowInk"), "ring": xs.glow("#FFC300", 1.1, "Ring"),
    "push": xs.glow("#FF2E93", 1.0, "Push"), "white": xs.glow("#FFFFFF", 1.0, "PushEdge"),
}

# The garden script runs as soon as it is imported, so only its helper functions are taken from it.
_want = {"place", "inst", "rod", "arrow", "ring", "hills", "clouds", "sky", "glb"}
with open(os.path.join(HERE, "build_pollination_garden.py"), encoding="utf8") as _f:
    _tree = ast.parse(_f.read())
_tree.body = [n for n in _tree.body if isinstance(n, ast.FunctionDef) and n.name in _want]
exec(compile(_tree, "garden helpers", "exec"))  # noqa: S102

if KIT:  # the child may look all round, so the hills go all round too, and the clouds are softer
    def hills():
        m = P.Mesh()
        for R, h, a, b, sd in ((210, 26, "#3E8E4C", "#6DB85A", 1), (235, 44, "#5C9FB0", "#8CC3CF", 5)):
            def fn(u, v, R=R, h=h, a=a, b=b, sd=sd):
                t = math.radians(-10) + TAU * v
                n = .5 + .5 * noise.fractal(Vector((math.cos(t) * 3, math.sin(t) * 3, sd)), .8, 2.1, 4)
                return (R * math.cos(t), R * math.sin(t), -3 + h * (.35 + .8 * n) * u), mix(col(a), col(b), u)
            m.grid(fn, 5, 300)
        m.obj("Hills", C["Far"], M["matte"])

    def clouds():
        rnd, m = random.Random(3), P.Mesh()
        for a, far_, z, s in ((-34, 195, 64, 1.0), (4, 205, 78, 1.25), (30, 205, 60, .8), (78, 200, 72, 1.1), (128, 205, 62, .9), (176, 200, 76, 1.2), (-82, 200, 74, 1.1), (-130, 205, 60, .9)):
            x0, y0 = far_ * math.sin(math.radians(a)), far_ * math.cos(math.radians(a))
            side = Vector((math.cos(math.radians(a)), -math.sin(math.radians(a)), 0))
            for _ in range(95):
                t = .8 * math.sin(rnd.uniform(-1.57, 1.57)) * rnd.uniform(.75, 1)
                up = (1 - t * t) * rnd.random() ** 1.4
                r = s * (2.2 + 4.6 * (1 - abs(t)) * (1 - .55 * up)) * rnd.uniform(.7, 1.1)
                m.ball(Vector((x0, y0, z)) + side * t * 30 * s + Z * (up * 13 * s + r * .25) + Vector((0, rnd.gauss(0, 3), 0)), r, col("#FFFFFF"), 22, (1, 1, .8))
        m.obj("Cloud", C["Far"], M["cloud"]).visible_shadow = False

WL = -.45                                  # the pond's water level; the steps' top is z = 0
TANK, TOP = Vector((-.20, 1.62, 0)), .74   # the tank stands on a stone table whose top is at TOP
TW, TD, TH, FILL = 1.30, .56, .56, .44
SURF = TOP + .012 + FILL                   # the water level in the tank
FLOOR = TOP + .044                         # the top of the sand in the tank
LOG = Vector((5.0, 10.4, 0))               # only in the opening: seen through the tank later, it would look like a thing in the tank
BAL = Vector((-2.75, 1.75, 0))


# --------------------------------------------------------------------------- materials
def rough(name, stops, scale=6, rough_=.8, bump=.3, fine=40, stretch=(1, 1, 1), vary=0.0, metal=0.0, coat=0.0):
    """A real-looking surface from sums: colour patches, fine grain, a bump, and a small change from piece to piece."""
    m = bpy.data.materials.new("FP_" + name)
    m.use_nodes = True
    nt, N = m.node_tree, m.node_tree.nodes
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    tc, mp, info = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping"), N.new("ShaderNodeObjectInfo")
    mp.inputs["Scale"].default_value = stretch
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(info.outputs["Random"], mp.inputs["Location"])
    a, f = N.new("ShaderNodeTexNoise"), N.new("ShaderNodeTexNoise")
    for t, s, d in ((a, scale, 6), (f, fine, 8)):
        t.inputs["Scale"].default_value, t.inputs["Detail"].default_value = s, d
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
    add = N.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    add.inputs[1].default_value, add.inputs[2].default_value = .3, -.15
    nt.links.new(f.outputs["Fac"], add.inputs[0])
    both = N.new("ShaderNodeMath")
    nt.links.new(a.outputs["Fac"], both.inputs[0])
    nt.links.new(add.outputs[0], both.inputs[1])
    ramp = N.new("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = .30, xs.rgba(stops[0])
    e[1].position, e[1].color = .70, xs.rgba(stops[-1])
    for i, s in enumerate(stops[1:-1]):
        e.new(.30 + .4 * (i + 1) / (len(stops) - 1)).color = xs.rgba(s)
    nt.links.new(both.outputs[0], ramp.inputs["Fac"])
    hsv, val = N.new("ShaderNodeHueSaturation"), N.new("ShaderNodeMath")
    val.operation = "MULTIPLY_ADD"
    val.inputs[1].default_value, val.inputs[2].default_value = vary, 1 - vary / 2
    nt.links.new(info.outputs["Random"], val.inputs[0])
    nt.links.new(val.outputs[0], hsv.inputs["Value"])
    nt.links.new(ramp.outputs[0], hsv.inputs["Color"])
    nt.links.new(hsv.outputs[0], b.inputs["Base Color"])
    bp = N.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = bump, .01
    nt.links.new(both.outputs[0], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], b.inputs["Normal"])
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value, b.inputs["Coat Weight"].default_value = rough_, metal, coat
    return m


def clear(name, tint, see, gloss=1.0, ripple=0.0, body=None):
    """See-through without bending light, as the headset will draw it (design language 7.2). `body`: colour of deep water."""
    m = bpy.data.materials.new("FP_" + name)
    m.use_nodes = True
    nt, N = m.node_tree, m.node_tree.nodes
    N.clear()
    out, tr, df, gl = (N.new("ShaderNode" + k) for k in ("OutputMaterial", "BsdfTransparent", "BsdfDiffuse", "BsdfGlossy"))
    m1, m2, fr, k = N.new("ShaderNodeMixShader"), N.new("ShaderNodeMixShader"), N.new("ShaderNodeFresnel"), N.new("ShaderNodeMath")
    tr.inputs[0].default_value, df.inputs[0].default_value = xs.rgba(tint), xs.rgba(body or tint)
    gl.inputs["Roughness"].default_value = .03
    fr.inputs["IOR"].default_value = 1.33
    k.operation, k.inputs[1].default_value = "MULTIPLY", gloss
    m1.inputs[0].default_value = 1 - see
    nt.links.new(tr.outputs[0], m1.inputs[1])
    nt.links.new(df.outputs[0], m1.inputs[2])
    nt.links.new(fr.outputs[0], k.inputs[0])
    nt.links.new(k.outputs[0], m2.inputs[0])
    nt.links.new(m1.outputs[0], m2.inputs[1])
    nt.links.new(gl.outputs[0], m2.inputs[2])
    nt.links.new(m2.outputs[0], out.inputs[0])
    if ripple:
        tc, mp, t, bp = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping"), N.new("ShaderNodeTexNoise"), N.new("ShaderNodeBump")
        mp.inputs["Scale"].default_value = (1, 2.2, 1)
        t.inputs["Scale"].default_value, t.inputs["Detail"].default_value = 2.2, 3
        bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = ripple, .05
        for x, y in ((tc.outputs["Object"], mp.inputs["Vector"]), (mp.outputs[0], t.inputs["Vector"]), (t.outputs["Fac"], bp.inputs["Height"]), (bp.outputs[0], gl.inputs["Normal"]), (bp.outputs[0], fr.inputs["Normal"])):
            nt.links.new(x, y)
    return m


M.update({
    "stone": rough("Stone", ["#9C8466", "#C4A982", "#D9C29C"], 5, .85, .35, 60, vary=.22),
    "slab": rough("Slab", ["#8D8478", "#B5AC9C", "#CCC4B4"], 4, .7, .3, 70, vary=.14),
    "bark": rough("Bark", ["#4B3220", "#7A5636", "#A07A50"], 9, .92, 1.0, 50, stretch=(.35, 2.4, 2.4)),
    "wood": rough("WoodBlock", ["#A8682F", "#C98A48", "#E0AC6A"], 5, .55, .12, 50, stretch=(.5, 7, 7)),
    "boat": rough("BoatWood", ["#7A4E2A", "#A06C3A", "#BF8A50"], 5, .6, .3, 50, stretch=(.5, 6, 6)),
    "iron": rough("Iron", ["#33373D", "#4A4F57", "#60666F"], 8, .42, .15, 90, metal=.85),
    "steel": rough("Steel", ["#B4BAC3", "#C6CBD2", "#D6DADF"], 3, .30, .02, 90, metal=.8),
    "brass": rough("Brass", ["#B98524", "#D9A63A", "#EBC265"], 5, .24, .05, 80, metal=1.0),
    "brick": rough("Brick", ["#8E3A22", "#B5502F", "#CC6A44"], 14, .92, .6, 90),
    "clay": rough("Clay", ["#8A5A3A", "#A56E48", "#B98258"], 7, .78, .25, 50),
    "water": clear("TankWater", "#E2F2FC", .955, 0, body="#4AAEEA"), "surface": clear("TankSurface", "#BFE6F4", .74, .9, ripple=.03, body="#3FA9DE"),
    "sand": rough("Sand", ["#B99A68", "#DCC192", "#F0DDB6"], 22, .95, .5, 160), "line": clear("WaterLine", "#FFFFFF", .25, .5, body="#F2FCFF"),
    "blockwater": clear("BlockWater", "#9ED8F2", .62, 1.0, body="#2A93DA"),
    "glass": clear("Glass", "#F3FBFA", .985, .55, body="#BFE6E0"),
    "bangle": clear("BangleGlass", "#F0506A", .30, 1.2, body="#D9123A"),
    "pond": clear("Pond", "#4F8F86", .22, .95, ripple=.10, body="#1D6A68"),
    "frame": xs.flat("#2A3350", "TankFrame", .35), "bubble": clear("Bubble", "#FFFFFF", .75, 2.5, body="#FFFFFF"),
    "lead": xs.flat("#2B2B33", "Lead", .5), "yellow": xs.mat("plastic", "#F2B90F", label="PencilPaint"), "red": xs.mat("plastic", "#D8232F", label="PencilEnd"),
    "tip": xs.flat("#E6BE8A", "PencilWood", .7),
})


# --------------------------------------------------------------------------- land
def shore(x, y):
    """Below 1 inside the pond; its edge wanders a little."""
    a = math.atan2(y - 11.3, x)
    return math.hypot(x / 13.5, (y - 11.3) / 8.0) / (1 + .05 * math.sin(3 * a + 1) + .03 * math.sin(7 * a))


def height(x, y):
    n = noise.noise(Vector((x * .35, y * .35, 0)))
    z = .03 * n + .9 * smooth(18, 70, math.hypot(x, y - 6)) * (.4 + n)
    z = z * (1 - (k := smooth(1.12, .88, shore(x, y)))) + k * -1.5
    if abs(x) < (4.7 if KIT and y < 2.4 else 4.9) and (-4.3 if KIT else -99) < y < 5.4:
        z = min(z, -.5)
    return z


def land():
    g1, g2, mud, mud2 = col("#4FA53A"), col("#7CC24A"), col("#8A6A42"), col("#C29A64")

    def colour(x, y):
        k = .5 + .5 * noise.noise(Vector((x * .8, y * .8, 9)))
        f = .5 + .5 * noise.noise(Vector((x * 6, y * 6, 2)))
        s = shore(x, y) + .035 * noise.noise(Vector((x * 1.7, y * 1.7, 5)))
        return mix(mix(g1, g2, .7 * k + .3 * f), mix(mud, mud2, smooth(.96, 1.08, s)), smooth(1.13, 1.05, s))
    g = P.Mesh()
    back = -18 if KIT else -5
    g.grid(lambda u, v: ((x := -20 + 40 * u, y := back + (25 - back) * v, height(x, y)), colour(x, y)), 340, 360 if KIT else 260)
    g.obj("Ground_Near", C["Land"], M["matte"])

    def far(u, v):
        r, a = 13.5 + 238 * u ** 2.2, TAU * v
        x, y = r * math.cos(a), 9 + r * math.sin(a)
        return (x, y, height(x, y) - (.35 if r < 17.5 else 0)), colour(x, y)
    g = P.Mesh()
    g.grid(far, 46, 120, wrap=True)
    g.obj("Ground_Far", C["Land"], M["matte"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 11.3, WL))
    o = bpy.context.object
    o.scale = (31, 19, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.name = "PondWater"
    xs.link(o, C["Land"])
    xs.assign(o, M["pond"])


def ghat():
    """Paved platform and steps down into the water, one rounded stone at a time."""
    rnd = random.Random(4)

    def row(y, d, z, h, mat="stone"):
        x = -4.8
        while x < 4.75:
            w = min(rnd.uniform(.62, 1.15), 4.8 - x)
            if w < .3:  # a narrow stone ends the row, so the foot of the side wall never shows
                xs.box("Stone", (w - .014, d - .014, h), (x + w / 2, y + d / 2, z - h / 2), C["Props"], M[mat], bev=.014)
                break
            o = xs.box("Stone", (w - .014, d - .014, h), (x + w / 2, y + d / 2, z - h / 2 + rnd.uniform(-.006, .006)), C["Props"], M[mat], bev=.014)
            o.rotation_euler.z = rnd.uniform(-.004, .004)
            x += w
    y = -4.4
    while y < 2.5:
        row(y, .69, 0, .22)
        y += .69
    for i in range(7):
        row(y + i * .36, .36, -.16 * (i + 1), .34)
    for sx in (-1, 1):  # low side walls with a round cap stone
        xs.box("SideWall", (.42, 2.9, .60), (sx * 5.0, 3.75, -.22), C["Props"], M["stone"], bev=.03)
        xs.box("SideCap", (.52, 3.0, .10), (sx * 5.0, 3.75, .13), C["Props"], M["slab"], bev=.035)


def tufts():
    ms = []
    for s in range(5):
        rnd, m = random.Random(s), P.Mesh()
        for _ in range(26):
            a, r0 = rnd.uniform(0, TAU), rnd.uniform(0, .06)
            b = Vector((r0 * math.cos(a), r0 * math.sin(a), 0))
            d, sd, h = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(.03, .10), Vector((-math.sin(a), math.cos(a), 0)) * .0045, rnd.uniform(.08, .2)
            k = len(m.v)
            for t in (0, .35, .7):
                q = b + d * 1.5 * t * t + Z * h * t * (1.25 - .25 * t)
                m.v += [q - sd * (1 - t * .6), q + sd * (1 - t * .6)]
                m.c += [mix(col("#2F7F30"), col("#8CCB4C"), t)] * 2
            m.v.append(b + d * 1.5 + Z * h)
            m.c.append(col("#B5E066"))
            m.f += [(k, k + 1, k + 3, k + 2), (k + 2, k + 3, k + 5, k + 4), (k + 4, k + 5, k + 6)]
        ms.append(m.data("Tuft", M["leaf"]))
    n = 0
    while n < (9000 if KIT else 5200):
        x, y = (random.uniform(-20, 20), random.uniform(-17, 23)) if KIT else (random.uniform(-17, 17), random.uniform(-2, 22))
        if shore(x, y) < 1.06 or (abs(x) < 5.4 and (-4.5 if KIT else -9) < y < 5.6):
            continue
        inst("Tuft", random.choice(ms), C["Land"], (x, y, height(x, y)), s=random.uniform(.6, 1.5), spin=random.uniform(0, TAU))
        n += 1


def reeds(x, y, n, seed):
    rnd, m = random.Random(seed), P.Mesh()
    for _ in range(n):
        a = rnd.uniform(0, TAU)
        r = rnd.uniform(0, .55)
        px, py, h = x + r * math.cos(a), y + r * .6 * math.sin(a), rnd.uniform(.7, 1.35)
        b, lean = Vector((px, py, min(height(px, py), WL) - .05)), Vector((rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), 0))
        pts = [b + lean * t * t + Z * (h + .3) * t for t in (i / 6 for i in range(7))]
        m.tube(pts, .010, .0025, col("#3F7E2E"), col("#9CC653"), 6)
        if rnd.random() < .22:
            m.ball(pts[-1] - Z * .07, .016, col("#6B4223"), 10, (1, 1, 4))
    m.obj("Reeds", C["Props"], M["leaf"])


def tree(x, y, s, seed):
    """A round village tree: many small pointed leaves, so its edge is leafy and not lumpy."""
    rnd = random.Random(seed)
    blobs = [((0, 0, 4.9), 1.7)] + [((1.6 * math.cos(a + seed), 1.6 * math.sin(a + seed), 4.0 + rnd.uniform(-.3, .8)), rnd.uniform(1.0, 1.35)) for a in (0, 1.05, 2.1, 3.15, 4.2, 5.25)]
    m = P.Mesh()
    for p, r in blobs:
        m.ball(p, r * .80, col("#1F5A2C"), 24)
    m.tube([(0, 0, -.3), (.04, 0, .5), (.08, .02, 1.6), (.02, .05, 3.0), (0, .05, 4.2)], .30, .13, col("#5E3D27"), col("#7F5636"), 18)
    for a in range(5):
        t = a * TAU / 5 + seed
        m.tube([(.02, .03, 2.5), (.7 * math.cos(t), .7 * math.sin(t), 3.2), (1.4 * math.cos(t), 1.4 * math.sin(t), 4.0)], .11, .04, col("#6B472D"), col("#7F5636"), 12)
    for _ in range(11000):
        p, r = rnd.choices(blobs, [b[1] ** 2 for b in blobs])[0]
        n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.2, 1))).normalized()
        q = Vector(p) + n * r * rnd.uniform(.82, 1.06)
        d = (n * .7 + Vector((rnd.gauss(0, .6), rnd.gauss(0, .6), rnd.gauss(-.45, .4)))).normalized()
        sd = d.cross(n + Vector((.01, .02, .3))).normalized()
        L, k = .115 * rnd.uniform(.7, 1.3), len(m.v)
        c = mix(col("#2C8038"), col("#8ECB48"), min(1, max(0, .42 + .4 * n.z + rnd.uniform(-.25, .25))))
        m.v += [q - d * L, q - d * L * .3 + sd * L * .36, q + d * L * .4 + sd * L * .28, q + d * L, q + d * L * .4 - sd * L * .28, q - d * L * .3 - sd * L * .36]
        m.c += [c] * 6
        m.f.append(tuple(range(k, k + 6)))
    place(m.obj("Tree", C["Far"], M["leaf"]), (x, y, height(x, y)), s=s, spin=seed)


def lotus():
    rnd = random.Random(9)
    pads = []
    for cx, cy, n in ((-4.2, 6.6, 15), (7.2, 9.4, 13), (-.6, 12.0, 12), (-7.5, 10.5, 12), (7.6, 12.5, 12)):
        tries = 0
        while n and tries < 400:
            tries += 1
            x, y, r = cx + rnd.gauss(0, 1.0), cy + rnd.gauss(0, .7), rnd.uniform(.17, .32)
            if shore(x, y) > .92 or (abs(x - LOG.x) < 1.7 and abs(y - LOG.y) < .9) or any(math.hypot(x - a, y - b) < r + q + .01 for a, b, q in pads):
                continue
            pads.append((x, y, r))
            n -= 1
            gap, turn, m = .16, rnd.uniform(0, TAU), P.Mesh()

            def fn(u, v, r=r, turn=turn):
                a = turn + gap + (TAU - 2 * gap) * v
                vein = .5 + .5 * math.cos(a * 16)
                rr = r * u * (1 + .025 * math.sin(a * 5))
                return (x + rr * math.cos(a), y + rr * math.sin(a), WL + .008 + .022 * u ** 6 + .003 * math.sin(a * 3)), mix(col("#8CC46A"), mix(col("#2F7F46"), col("#4FA055"), vein ** 5), min(1, .25 + u * 1.3))
            m.grid(fn, 10, 72)
            m.obj("LotusPad", C["Props"], M["leaf"])
    for x, y, s in ((-3.5, 6.1, 1.0), (-4.7, 7.1, .9), (6.5, 8.5, 1.0), (7.6, 9.6, .9), (-.3, 11.7, 1.1), (-7.2, 10.3, 1.1), (7.4, 12.2, 1.1)):
        flower(C["Props"], (x, y, WL + .10), s * 1.1)


def flower(c, loc, s):
    m = P.Mesh()
    for ring_, (n, L, W, lean) in enumerate(((9, .145, .034, 1.05), (8, .135, .033, .70), (7, .115, .030, .38))):
        for i in range(n):
            a = TAU * (i + .5 * ring_) / n
            out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))

            def fn(u, v, out=out, side=side, L=L, W=W, lean=lean):
                t = lean * (.45 + .75 * u)
                w = W * math.sin(math.pi * min(1, .12 + .88 * u) ** .85) ** .8 * (v - .5) * 2
                p = out * (.016 + L * u * math.sin(t)) + Z * (L * u * math.cos(t)) + side * w - out * (.35 * abs(w) * (1 - u) - .9 * w * w / W * .5)
                return p, mix(mix(col("#FFF3F5"), col("#F78DB4"), u ** .8), col("#E23E82"), smooth(.72, 1, u))
            m.grid(fn, 12, 8)
    m.ball((0, 0, .03), .024, col("#F2C230"), 20, (1, 1, .9), col("#D9A51C"))
    for i in range(34):
        a = i * 2.4
        b = Vector((.022 * math.cos(a), .022 * math.sin(a), .02))
        m.tube([b, b * 1.5 + Z * .018], .0015, .0024, col("#FFD23A"), col("#FFE884"), 6)
    place(m.obj("LotusFlower", c, M["leaf"]), loc, s=s)


def boat(loc, yaw):
    """A small wooden village boat: one smooth hull with a rim, ribs and two seats."""
    L, W, H = 3.0, .46, .40

    def half(t):
        return W * max(0, 1 - abs(t) ** 2.6) ** .75

    def rise(t):
        return .24 * abs(t) ** 2.8

    def skin(th):
        def fn(u, v):
            t, a = -1 + 2 * u, math.pi * v
            w, z0 = max(.004, half(t) - th), rise(t)
            return (t * (L / 2 - th), -w * math.cos(a), z0 + (H - th) * (1 - math.sin(a) ** .8) + th), (1, 1, 1, 1)
        return fn
    root = xs.empty("Boat", (0, 0, 0), C["Props"])
    for nm, th in (("Hull", 0), ("Inside", .035)):
        m = P.Mesh()
        m.grid(skin(th), 60, 28)
        m.obj(nm, C["Props"], M["boat"], root)
    for s in (-1, 1):
        o = xs.tube("Rim", [Vector((t * (L / 2 - .01), s * max(0, half(t) - .012), rise(t) + H + .01)) for t in (-1 + i / 12 for i in range(25))], .026, C["Props"], M["boat"])
        o.parent = root
    for t in (-.42, .38):
        o = xs.box("Seat", (.20, half(t) * 1.9, .03), (t * L / 2, 0, rise(t) + H - .09), C["Props"], M["wood"], bev=.006)
        o.parent = root
    root.location, root.rotation_euler = loc, (0, 0, yaw)


def log(c, loc, yaw):
    """A real-looking tree trunk: uneven bark, and cut ends with rings."""
    L, R = 1.9, .19
    m = P.Mesh()

    def bark(u, v):
        x, a = (u - .5) * L, TAU * v
        q = Vector((x * 1.3, math.cos(a) * 1.4, math.sin(a) * 1.4))
        ridge = abs(noise.noise(Vector((x * 1.1, a * 4.2 + math.sin(x * 3) * .3, 2)))) if 0 < v < 1 else 0
        r = R * (1 + .035 * noise.noise(q)) + .016 * (1 - 2 * ridge) * smooth(0, .03, v) * smooth(1, .97, v)
        return (x, r * math.cos(a), r * math.sin(a)), (1, 1, 1, 1)
    m.grid(bark, 160, 150, wrap=True)
    root = xs.empty("Log", (0, 0, 0), c)
    m.obj("Log_Bark", c, M["bark"], root)
    for s in (-1, 1):
        e = P.Mesh()

        def end(u, v, s=s):
            a = TAU * v
            q = Vector((s * .5 * L * 1.3, math.cos(a) * 1.4, math.sin(a) * 1.4))
            r = (R * (1 + .035 * noise.noise(q)) + .008) * u
            k = .5 + .5 * math.sin(r * 420 + 2 * noise.noise(Vector((math.cos(a), math.sin(a), u * 3))))
            return (s * (.5 * L + .002), r * math.cos(a), r * math.sin(a)), mix(mix(col("#E3B981"), col("#B57F45"), k ** 2), col("#5A3A22"), smooth(.90, .97, u))
        e.grid(end, 60, 90, wrap=True)
        e.obj("Log_End", c, P.painted(.8, 0, "LogEnd"), root)
    root.location, root.rotation_euler, root.scale = loc, (0, 0, yaw), (1.25,) * 3


# --------------------------------------------------------------------------- the tank and the balance
def table(cx, cy, w, d):
    xs.box("Table_Top", (w, d, .09), (cx, cy, TOP - .045), C["Props"], M["slab"], bev=.016)
    for sx in (-1, 1):
        xs.box("Table_Leg", (.26, d - .16, TOP - .09), (cx + sx * (w / 2 - .26), cy, (TOP - .09) / 2), C["Props"], M["stone"], bev=.02)


def tank():
    c, t = C["Props"], .012
    x, y = TANK.x, TANK.y
    for nm, size, loc in (("Front", (TW, t, TH), (x, y - TD / 2, TOP + TH / 2)), ("Back", (TW, t, TH), (x, y + TD / 2, TOP + TH / 2)),
                          ("Left", (t, TD, TH), (x - TW / 2, y, TOP + TH / 2)), ("Right", (t, TD, TH), (x + TW / 2, y, TOP + TH / 2))):
        xs.box("Tank_" + nm, size, loc, c, M["glass"], bev=0).visible_shadow = False
    w = xs.box("Tank_Water", (TW - .03, TD - .03, FILL), (x, y, TOP + .012 + FILL / 2), c, M["water"], bev=0)
    w.visible_shadow = False
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, SURF + .0006))
    s = bpy.context.object
    s.scale = (TW - .028, TD - .028, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    xs.link(s, c)
    xs.assign(s, M["surface"]).visible_shadow = False
    xs.box("Tank_Sand", (TW - .032, TD - .032, FLOOR - TOP - .012), (x, y, (FLOOR + TOP + .012) / 2), c, M["sand"], bev=.004)
    for z, h in ((TOP + .009, .018), (TOP + TH, .018)):  # a thin frame, top and bottom
        for s in (-1, 1):
            xs.box("Tank_Rim", (TW + .03, .022, h), (x, y + s * TD / 2, z), c, M["frame"], bev=.004)
            xs.box("Tank_Rim", (.022, TD + .03, h), (x + s * TW / 2, y, z), c, M["frame"], bev=.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            xs.box("Tank_Post", (.02, .02, TH), (x + sx * TW / 2, y + sy * TD / 2, TOP + TH / 2), c, M["frame"], bev=.004)


BLOCK = .13


def block(c, loc, m, spin=0.0):
    o = xs.box("Block", (BLOCK,) * 3, loc, c, M[m], bev=.006 if m != "blockwater" else .003)
    o.rotation_euler.z = spin
    return o


def balance(c, left, right, tilt):
    """A tarazu. tilt > 0: the right pan goes down."""
    x, y, H, arm = BAL.x, BAL.y, .74, .36
    top = Vector((x, y, TOP + H))
    xs.lathe("Bal_Foot", [(0, 0), (.15, 0), (.15, .018), (.10, .034), (.035, .05), (.022, .09), (0, .09)], c, M["brass"], loc=(x, y, TOP))
    xs.lathe("Bal_Post", [(.016, .06), (.016, H - .05), (.026, H - .03), (.026, H + .01), (.010, H + .03), (.018, H + .06), (0, H + .085)], c, M["brass"], loc=(x, y, TOP))
    d = Vector((math.cos(tilt), 0, -math.sin(tilt)))
    front = Vector((0, -.03, 0))
    b = xs.tube("Bal_Beam", [top + front - d * arm, top + front - d * arm * .5 + Z * .018, top + front + Z * .030, top + front + d * arm * .5 + Z * .018, top + front + d * arm], .012, c, M["brass"])
    b.visible_shadow = True
    xs.cyl("Bal_Pin", .02, .05, top + front + Z * .018, c, M["brass"], rot=(90, 0, 0))
    for s, what in ((-1, left), (1, right)):
        hook = top + front + d * arm * s
        pan = hook - Z * .44
        xs.sphere("Bal_Ball", .016, hook, c, M["brass"])
        xs.lathe("Bal_Pan", [(0, 0), (.08, .002), (.125, .012), (.142, .030), (.146, .030), (.128, .008), (.08, -.003), (0, -.005)], c, M["brass"], loc=pan, seg=64)
        for i in range(3):
            a = TAU * i / 3 + math.pi / 2
            rod("Bal_Chain", hook, pan + Vector((.140 * math.cos(a), .140 * math.sin(a), .03)), .0028, c, M["brass"], 8)
        block(c, pan + Z * (BLOCK / 2 + .002), what, .0)


# --------------------------------------------------------------------------- the things to test
def melon(c, loc, tilt=(math.radians(8), math.radians(12), .5)):
    R, m = .105, P.Mesh()

    def fn(u, v):
        t, a = math.pi * u, TAU * v
        r = R * (1 + .010 * math.cos(9 * a) * math.sin(t))
        p = Vector((r * math.sin(t) * math.cos(a), r * math.sin(t) * math.sin(a), 1.10 * r * math.cos(t)))
        q = p.normalized()
        wob = .30 * noise.noise(q * 9) + .22 * noise.noise(q * 24 + Vector((3, 1, 7)))
        k = .5 + .5 * math.cos(9 * a + 2.4 * wob)
        fine = .5 + .5 * noise.noise(q * 34)
        return p, mix(mix(col("#8FC65A"), col("#6BAA42"), fine), mix(col("#123F20"), col("#1F5C2B"), fine), smooth(.48, .66, k + .25 * wob))
    m.grid(fn, 150, 260, wrap=True)
    root = xs.empty("Watermelon", (0, 0, 0), c)
    m.obj("Melon", c, P.painted(.32, 0, "Rind"), root)
    s = P.Mesh()
    s.tube([(0, 0, .110), (.003, 0, .126), (.012, .004, .138), (.024, .006, .142)], .0055, .0035, col("#7C8F3C"), col("#A08A4A"), 12)
    s.obj("Melon_Stalk", c, M["leaf"], root)
    root.location, root.rotation_euler = loc, (math.radians(62) + tilt[0], tilt[1], tilt[2])
    return root


def brick(c, loc, yaw=.25):
    o = xs.box("TestBrick", (.23, .11, .075), loc, c, M["brick"], bev=.005)
    o.rotation_euler.z = yaw
    return o


def pencil(c, loc, yaw, pitch=0.0):
    root, r, L = xs.empty("Pencil", (0, 0, 0), c), .0048, .175
    for o in (xs.cyl("Pencil_Body", r, L - .028, (-.014, 0, 0), c, M["yellow"], rot=(0, 90, 0), seg=6, bev=0),
              xs.cyl("Pencil_Cut", r, .018, (L / 2 - .019, 0, 0), c, M["tip"], rot=(0, 90, 0), r2=.0017, seg=32, bev=0),
              xs.cyl("Pencil_Lead", .0017, .008, (L / 2 - .006, 0, 0), c, M["lead"], rot=(0, 90, 0), r2=.0003, seg=20, bev=0),
              xs.cyl("Pencil_End", r * 1.02, .012, (-L / 2 - .006, 0, 0), c, M["red"], rot=(0, 90, 0), seg=32, bev=.001)):
        o.parent = root
    root.location, root.rotation_euler, root.scale = loc, (0, pitch, yaw), (1.35,) * 3
    return root


def bangle(c, loc, axis=(0, 0, 1)):
    o = xs.torus("Bangle", .033, .0036, (0, 0, 0), c, M["bangle"], seg=96, minor=20)
    place(o, loc, axis, 1.25)
    g = P.Mesh()
    for i in range(26):
        a = TAU * i / 26
        g.ball((.0366 * math.cos(a), .0366 * math.sin(a), 0), .0010, col("#FFD76A"), 10)
    place(g.obj("Bangle_Gold", c, P.painted(.3, 0, "Gold")), loc, axis, 1.25)


def nail(c, loc, axis):
    o = xs.lathe("Nail", [(0, 0), (.0022, .009), (.0022, .088), (.0062, .089), (.0062, .0915), (0, .092)], c, M["iron"], seg=32)
    place(o, loc, axis, 1.3)


def bowl(c, loc, m="steel", R=.085, H=.055, t=.0022, wobble=0.0, axis=(0, 0, 1)):
    """Steel katori, or the clay boat (long, thicker, with finger marks)."""
    g = P.Mesh()
    prof = [(0, 0)] + [(R * .62 * i / 6, 0) for i in range(1, 7)] + [(R * (.62 + .38 * math.sin(a)), H * (1 - math.cos(a))) for a in (math.pi / 2 * i / 14 for i in range(1, 15))]
    inner = [(max(0, r - t * (1 if z > t else 0)), max(z, t)) for r, z in reversed(prof)]
    lip = [(R + t * .1, H + t * .5), (R - t * .5, H + t * .9)]
    full = prof + lip + inner
    long_ = 1.55 if wobble else 1

    def fn(u, v):
        r, z = full[min(len(full) - 1, round(u * (len(full) - 1)))]
        a = TAU * v
        k = 1 + wobble * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, z * 25)))
        pinch = (1 + .10 * abs(math.cos(a)) ** 6) if wobble else 1
        up = .012 * abs(math.cos(a)) ** 4 * (z / H) if wobble else 0
        return (r * k * long_ * pinch * math.cos(a), r * k * math.sin(a), z + up), (1, 1, 1, 1)
    g.grid(fn, len(full) - 1, 120, wrap=True)
    return place(g.obj("Bowl", c, M[m]), loc, axis)


def claw(c, loc):
    g = P.Mesh()

    def fn(u, v):
        t, a = math.pi * u, TAU * v
        d = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)))
        return d * (.056 * (1 + .045 * noise.noise(d * 1.3))), (1, 1, 1, 1)
    g.grid(fn, 60, 100, wrap=True)
    return place(g.obj("ClayBall", c, M["clay"]), loc)


def waterline(c, *objs):
    """The thin bright line where water meets a floating thing, cut from its real shape."""
    bpy.context.view_layer.update()
    pts = []
    for o in objs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.transform(o.matrix_world)
        cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, SURF), plane_no=(0, 0, 1))
        pts += [v.co.copy() for v in cut["geom_cut"] if isinstance(v, bmesh.types.BMVert)]
        bm.free()
    mid = sum(pts, Vector()) / len(pts)
    far = {}
    for q in pts:
        k = round(math.atan2(q.y - mid.y, q.x - mid.x) / TAU * 48) % 48
        far[k] = max(far.get(k, q), q, key=lambda w: (w - mid).length)
    line = [far[k] + (far[k] - mid).normalized() * .0006 for k in sorted(far)]
    xs.tube("WaterLine", [Vector((q.x, q.y, SURF + .0009)) for q in line], .0011, c, M["line"], closed=True, resolution=3, handle="VECTOR").visible_shadow = False


def marigold(c, loc, s=1.0):
    place(P.marigold(2).obj("Marigold", c, M["leaf"]), loc, s=s)


def force(c, at, L, up):
    """A flat pink arrow with a white edge, facing the learner. `at` is where it starts."""
    s = 1 if up else -1
    w, h, hh = .016, .042, .055
    for nm, e, dy, m in (("Force", 0, -.008, "push"), ("Force_Edge", .007, 0, "white")):
        pts = [(-w - e, -e), (w + e, -e), (w + e, L - hh + (-e if e else 0)), (h + e * 2, L - hh - e), (0, L + e * 1.7), (-h - e * 2, L - hh - e), (-w - e, L - hh + (-e if e else 0))]
        pts = [(x, z * s) for x, z in pts]
        o = lab.slab(nm, pts if up else pts[::-1], .006, c, M[m], loc=(at[0], at[1] + dy, at[2]), bev=0)
        o.visible_shadow = False


def bubbles(c, base, n, seed, high):
    rnd = random.Random(seed)
    for _ in range(n):
        h = rnd.uniform(.03, high)
        xs.sphere("Bubble", rnd.uniform(.003, .0085), Vector(base) + Vector((rnd.gauss(0, .018 + h * .09), rnd.gauss(0, .02), h)), c, M["bubble"], seg=16).visible_shadow = False


# --------------------------------------------------------------------------- build
land()
ghat()
hills()
clouds()
sky()
lotus()
REEDS = ((-6.3, 4.9, 46, 1), (6.4, 5.0, 46, 2), (-10.5, 8.0, 50, 3), (11.0, 9.0, 50, 4), (-5.5, 18.6, 60, 5), (6.0, 18.8, 60, 6))
for a in REEDS:
    reeds(*a)
glb("sundargram-house", (-6.6, 25.5, height(-6.6, 25.5)), .25)
glb("sundargram-house", (4.0, 36.0, height(4.0, 36.0)), -.7)
glb("sundargram-house", (16.5, 24.5, height(16.5, 24.5)), -.5)
for a in ((-12.5, 21, 1.25, 1), (-1.0, 23.5, 1.15, 2), (11.5, 22.0, 1.35, 3), (-17, 15, 1.3, 4), (17, 14, 1.3, 5), *(((-21, 1.9, 1.3, 6), (21, 1.6, 1.3, 7), (-12, -19, 1.3, 10), (3, -21, 1.3, 11), (16, -14, 1.4, 12)) if KIT else ((-9.6, 2.9, 1.1, 6), (9.8, 2.6, 1.1, 7))), (15, 30, 1.4, 8), (-19, 29, 1.4, 9)):
    tree(*a)
boat((-5.0, 9.6, WL - .13), .5)
for k in ("1", "1c"):
    log(SC[k], (LOG.x, LOG.y, WL - .045), .20)
table(.18, 1.62, 2.9, .84)
table(BAL.x, BAL.y, 1.5, .84)
tank()
if KIT:
    import export_float_kit
    tufts()
    export_float_kit.export(sys.modules[__name__])
    sys.exit(0)

X, Y = TANK.x, TANK.y
SIDE = Vector((.72, 1.50, TOP))  # where the waiting things lie, right of the tank

for k in ("1", "1b"):
    c = SC[k]
    marigold(c, (X - .26, Y - .08, SURF - .010), 1.5)
    nail(c, (X + .16, Y - .10, FLOOR + .008), (.93, .30, .02))

balance(SC["2a"], "wood", "blockwater", math.radians(13))
balance(SC["2b"], "iron", "blockwater", math.radians(-13))

c = SC["3"]
wz = SURF - BLOCK * .10  # six tenths of the wood are under water
wood = block(c, (X - .30, Y, wz), "wood", .12)
block(c, (X + .28, Y, FLOOR + BLOCK / 2), "iron", -.12)
fy = Y - .11
waterline(c, wood)
force(c, (X - .425, fy, wz - .08), .16, True)
force(c, (X - .175, fy, wz + .08), .16, False)
force(c, (X + .155, fy, FLOOR + .01), .18, True)
force(c, (X + .405, fy, FLOOR + .38), .36, False)

c = SC["4"]
katori = bowl(c, (X - .30, Y - .04, SURF - .030), R=.115, H=.075)
waterline(c, katori)
bowl(c, (X + .28, Y - .04, FLOOR + .016), R=.115, H=.075, axis=(.20, -.22, 1))
bubbles(c, (X + .28, Y - .04, FLOOR + .05), 34, 5, .34)

GUESS = Vector((X + .30, Y - .03, SURF))


def waiting(c, *names):
    for n in names:
        if n == "bangle":
            bangle(c, SIDE + Vector((.13, -.13, .005)))
        if n == "pencil":
            pencil(c, SIDE + Vector((.44, -.17, .0068)), .35)
        if n == "brick":
            brick(c, SIDE + Vector((.50, .12, .038)), .18)
        if n == "clay":
            claw(c, SIDE + Vector((-.02, .17, .054)))


def floating_melon(c, x, y):
    waterline(c, melon(c, (x, y, SURF - .64 * .105)).children[0])


c = SC["5"]
floating_melon(c, X - .22, Y)
waiting(c, "bangle", "pencil", "brick", "clay")
arrow(c, SIDE + Vector((.13, -.13, .10)), 1.05, (.2, -1))
ring(c, SIDE + Vector((.13, -.13, .006)), .075, thick=.05)
ring(c, GUESS + Z * .006, .11, dashed=True, thick=.045)

c = SC["6"]
claw(c, (X - .30, Y - .02, FLOOR + .054))
boat_ = bowl(c, (X + .24, Y - .04, SURF - .046), "clay", R=.095, H=.062, t=.011, wobble=.05)
waterline(c, boat_)

c = SC["7"]
floating_melon(c, X - .36, Y + .02)
pencil(c, (X + .10, Y - .06, SURF - .001), .28)
bangle(c, (X - .10, Y - .10, FLOOR + .005))
brick(c, (X + .36, Y + .02, FLOOR + .038), .22)

# --------------------------------------------------------------------------- cameras: position, target, lens, host
CAMS = {
    "1": ((.55, -1.45, 1.95), (.55, 6.0, .10), 22, (-.66, .42, 2.5, "happy", "wave")),
    "1b": ((X - .02, .28, 1.25), (X - .02, Y, 1.03), 38, None),
    "1c": ((4.2, 5.2, 1.15), (5.0, 10.4, -.25), 42, (-.62, .42, 2.3, "surprised", "point")),
    "2a": ((BAL.x + .02, -.05, 1.52), (BAL.x + .02, BAL.y, 1.22), 36, (.74, .30, 1.7, "curious", "point")),
    "2b": ((BAL.x + .02, -.05, 1.52), (BAL.x + .02, BAL.y, 1.22), 36, (.74, .30, 1.7, "surprised", "point")),
    "3": ((X + .0, .08, 1.21), (X + .0, Y, 1.03), 33, None),
    "4": ((X + .0, .10, 1.30), (X + .0, Y, 1.03), 35, None),
    "5": ((.20, -.20, 1.58), (.24, Y, .98), 29, (.66, .58, 1.9, "curious", "point")),
    "6": ((X + .0, .10, 1.31), (X + .0, Y, 1.03), 35, None),
    "7": ((X + .0, .10, 1.27), (X + .0, Y, 1.03), 35, None),
}
RIG = {}
for k, (pos, tgt, lens, px) in CAMS.items():
    d = bpy.data.cameras.new("CAM_" + k)
    d.lens, d.clip_start, d.clip_end = lens, .01, 900
    o = bpy.data.objects.new("CAM_" + k, d)
    C["Rig"].objects.link(o)
    fwd = (Vector(tgt) - Vector(pos)).normalized()
    o.location, o.rotation_euler = pos, fwd.to_track_quat("-Z", "Y").to_euler()
    RIG[k] = o
    if px:
        side, lift, depth, expr, pose = px
        right = fwd.cross(Z).normalized()
        half = depth * 18 / lens
        host = xs.build_pixi(SC[k], Vector(pos) + fwd * depth + right * side * half + right.cross(fwd) * lift * half * .5625, face_towards=pos, expr=expr, pose=pose, name="Host_" + k)
        for o in host.children_recursive:
            o.visible_shadow = False

tufts()  # thousands of blades: last, or every step before it crawls
xs.render_settings(samples=int(arg("--samples", 96)), exposure=.06)
sc = bpy.context.scene
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1600, 900, int(arg("--percent", 100))
sc.cycles.transparent_max_bounces, sc.cycles.max_bounces = 24, 6
sc.render.use_persistent_data = True
sc.render.image_settings.file_format = "PNG"
os.makedirs(OUT, exist_ok=True)
if "--save" in ARGS:  # build once, then render shots side by side with render_float_pond.py
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "pond.blend"), compress=False)
    print("SAVED", len(bpy.data.objects), flush=True)
    big = sorted(((max(o.dimensions), o.name, tuple(round(v, 1) for v in o.location)) for o in bpy.data.objects if o.type == "MESH"), reverse=True)
    print("BIGGEST", big[:14], flush=True)
    sys.exit(0)
for k in [x for x in arg("--only", "").split(",") if x] or SHOTS:
    for q, cc in SC.items():
        cc.hide_render = q != k
    sc.camera = RIG[k]
    sc.render.filepath = os.path.join(OUT, f"shot-{k}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", k, flush=True)
print("DONE", len(bpy.data.objects), flush=True)
