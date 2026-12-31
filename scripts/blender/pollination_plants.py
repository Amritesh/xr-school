"""Plants and visitors for the Plant Pollination garden, built from scratch at true size (metres).

Every flower's axis is local +Z (it faces up); callers turn and scale the returned empty. Colour is painted per
vertex ("Col"), so the same meshes can go to the headset kit without textures.
"""
import math
import random

import bpy
from mathutils import Matrix, Vector

import xrs_style as xs

TAU = math.tau
# The headset kit sets these below 1: fewer pieces in each surface, and fewer surfaces (hairs, seeds, petals).
COARSE, FEW = 1.0, 1.0


def few(n):
    return max(1, round(n * FEW))


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def col(h):
    return xs.rgba(h)


_PAINT = {}


def painted(rough=0.6, glowthrough=0.0, name="Paint"):
    """Vertex-coloured matte surface; glowthrough lets thin petals and leaves pass some sunlight."""
    key = (rough, glowthrough)
    if key in _PAINT:
        return _PAINT[key]
    m = bpy.data.materials.new(f"PP_{name}_{rough}_{glowthrough}")
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    b.inputs["Roughness"].default_value = rough
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Col"
    nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    if glowthrough:
        t, x = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
        x.inputs[0].default_value = glowthrough
        nt.links.new(a.outputs["Color"], t.inputs["Color"])
        nt.links.new(b.outputs[0], x.inputs[1])
        nt.links.new(t.outputs[0], x.inputs[2])
        nt.links.new(x.outputs[0], out.inputs[0])
    _PAINT[key] = m
    return m


class Mesh:
    """Collects painted geometry, so one plant is one object."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def grid(self, fn, nu, nv, wrap=False):
        """fn(u, v) -> (point, colour) with u, v in 0..1."""
        if COARSE < 1:
            nu, nv = min(nu, max(3 if wrap else 2, round(nu * COARSE))), min(nv, max(4 if wrap else 2, round(nv * COARSE)))
        return self._grid(fn, nu, nv, wrap)

    def _grid(self, fn, nu, nv, wrap):
        k = len(self.v)
        cols = nv if wrap else nv + 1
        for i in range(nu + 1):
            for j in range(cols):
                p, c = fn(i / nu, j / nv)
                self.v.append(Vector(p))
                self.c.append(c)
        for i in range(nu):
            for j in range(nv):
                a, b = k + i * cols + j, k + i * cols + (j + 1) % cols
                self.f.append((a, b, b + cols, a + cols))
        return self

    def ball(self, p, r, c, seg=8, squash=(1, 1, 1), c2=None):
        p = Vector(p)

        def fn(u, v):
            t, a = math.pi * u, TAU * v
            d = Vector((math.sin(t) * math.cos(a) * squash[0], math.sin(t) * math.sin(a) * squash[1], math.cos(t) * squash[2]))
            return p + d * r, mix(c, c2, u) if c2 else c
        return self.grid(fn, max(4, seg // 2), seg, wrap=True)

    def tube(self, pts, r0, r1, c0, c1=None, seg=6):
        pts = [Vector(p) for p in pts]
        if COARSE < 1:
            keep = min(len(pts) - 1, max(2, round((len(pts) - 1) * COARSE)))
            pts, seg = [pts[round(i * (len(pts) - 1) / keep)] for i in range(keep + 1)], min(seg, max(3, round(seg * COARSE)))
        n = len(pts) - 1
        c1 = c1 or c0

        def fn(u, v):
            i = min(n, int(round(u * n)))
            d = (pts[min(n, i + 1)] - pts[max(0, i - 1)]).normalized()
            s = d.cross(Vector((0.31, 0.17, 0.93)))
            if s.length < .05:
                s = d.cross(Vector((1, 0, 0)))
            s.normalize()
            w, a = d.cross(s), TAU * v
            return pts[i] + (s * math.cos(a) + w * math.sin(a)) * (r0 + (r1 - r0) * u), mix(c0, c1, u)
        self._grid(fn, n, seg, True)
        for end, at in ((0, 0), (n, len(self.v) - seg)):
            base = at if end else len(self.v) - (n + 1) * seg
            self.f.append(tuple(base + j for j in range(seg)))
        return self

    def add(self, other, m):
        k = len(self.v)
        self.v += [m @ p for p in other.v]
        self.c += other.c
        self.f += [tuple(i + k for i in f) for f in other.f]
        return self

    def data(self, name, material, flat=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        layer = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", [x for c in self.c for x in c])
        me.materials.append(material)
        if not flat:
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.update()
        return me

    def obj(self, name, c, material, parent=None, flat=False):
        o = bpy.data.objects.new(name, self.data(name, material, flat))
        c.objects.link(o)
        o.parent = parent
        return o


def bezier(p0, p1, p2, n):
    p0, p1, p2 = map(Vector, (p0, p1, p2))
    return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in (i / n for i in range(n + 1))]


def turn(axis):
    return Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix().to_4x4()


# --------------------------------------------------------------------------- hibiscus
def hibiscus(c, name="Hibiscus", body="#E3122C", eye="#6E0418", rim="#FF4A4F", cut=False, detail=1.0, seed=1):
    """Five overlapping ruffled petals, one long column with yellow anthers and five red stigma pads.

    cut=True opens the base on the -Y side, so the ovary and its ovules show.
    Returns (root, {part: local position}).
    """
    rnd = random.Random(seed)
    root = xs.empty(name, (0, 0, 0), c, size=.02)
    cb, ce, cr = col(body), col(eye), col(rim)
    L, W = .074, .036
    nu, nv = int(26 * detail), int(22 * detail)
    petals = Mesh()
    for i in range(5):
        a0 = TAU * i / 5 + .31 + (0 if not cut else TAU * .05)
        ph, droop = rnd.uniform(0, TAU), rnd.uniform(-.12, .12)
        ca, sa = math.cos(a0), math.sin(a0)
        # the petal's spine: rises from the cup, then rolls outwards
        spine, r, z = [], .0035, .004
        for k in range(nu + 1):
            u = k / nu
            th = math.radians(24 + 58 * smooth(.05, .62, u) + 22 * smooth(.6, 1, u)) + droop * u
            spine.append((r, z, th))
            r += math.sin(th) * L / nu
            z += math.cos(th) * L / nu

        def fn(u, v, a0=a0, ph=ph, ca=ca, sa=sa, spine=spine):
            s = v * 2 - 1
            r, z, th = spine[int(round(u * nu))]
            w = W * (.16 + .84 * smooth(0, .62, u)) * (math.sqrt(max(0, 1 - ((u - .64) / .372) ** 2)) if u > .64 else 1)
            edge = abs(s) ** 2.2
            ruffle = .0042 * edge * smooth(.3, .8, u) * math.sin(u * 23 + ph + s * 2) + .003 * smooth(.8, 1, u) * math.sin(s * 9 + ph)
            lift = .0045 * s * smooth(.1, .5, u) + .004 * s * s + ruffle  # one edge over, one edge under
            crease = -.0011 * math.exp(-(s * 7) ** 2)
            veins = .00055 * math.cos(s * 26) * smooth(.05, .3, u) * (1 - u)
            n = lift + crease + veins
            x, y, zz = r - math.cos(th) * n, s * w, z + math.sin(th) * n
            t = smooth(.10, .40, u + .05 * math.cos(s * 26))
            cc = mix(ce, cb, t)
            cc = mix(cc, cr, .55 * smooth(.62, 1, u) + .25 * edge * u)
            streak = max(0, math.cos(s * 26)) ** 6 * smooth(.12, .3, u) * (1 - smooth(.5, .95, u))
            cc = mix(cc, ce, .38 * streak)
            return (x * ca - y * sa, x * sa + y * ca, zz), cc
        petals.grid(fn, nu, nv)
    petals.ball((0, 0, .0035), .0062, ce, 14, (1, 1, .35))  # closes the throat
    petals.obj(name + "_Petals", c, painted(.5, .22, "Petal"), root)

    # the column: a tube that carries the anthers and, at its tip, the stigma
    col_pts = bezier((0, 0, .004), (0, 0, .045), (.007, -.004, .079), 12)
    m = Mesh().tube(col_pts, .0021, .0012, col("#FF9DA0"), col("#F2455A"), 10)
    m.obj(name + "_Column", c, painted(.45, 0, "Part"), root)
    an = Mesh()
    for k in range(few(int(64 * min(1, detail + .2)))):
        t = rnd.uniform(.42, .93)
        p = col_pts[int(t * 12)].lerp(col_pts[min(12, int(t * 12) + 1)], t * 12 % 1)
        a = k * 2.39996
        d = Vector((math.cos(a), math.sin(a), rnd.uniform(.1, .6))).normalized()
        q = p + d * rnd.uniform(.0052, .0085)
        an.tube([p, p.lerp(q, .5), q], .0003, .00025, col("#FFC2B8"), seg=4)
        an.ball(q, .00165, col("#FFC21A"), 12, (1.15, 1, .75), col("#F59A00"))
    an.obj(name + "_Anthers", c, painted(.85, 0, "Pollen"), root)
    st, tip = Mesh(), col_pts[-1]
    for k in range(5):
        a = TAU * k / 5
        q = tip + Vector((math.cos(a) * .0052, math.sin(a) * .0052, .0062))
        st.tube(bezier(tip - Vector((0, 0, .001)), tip + Vector((0, 0, .004)), q, 5), .0006, .0005, col("#F2455A"), seg=5)
        st.ball(q, .0021, col("#A80C2C"), 10, (1, 1, .85), col("#D81E48"))
    st.obj(name + "_Stigma", c, painted(.35, 0, "Part"), root)

    # green cup, ovary and stalk
    base = Mesh()
    for i in range(5):
        a = TAU * (i + .5) / 5 + .31
        if cut and math.sin(a) < .2:
            continue

        def sep(u, v, a=a):
            s = v * 2 - 1
            w = .0072 * (1 - u ** 2.4) + .0002
            r = .0062 + .0045 * math.sin(u * 1.9)
            p = Vector((r - .0012 * s * s, s * w, -.011 + .026 * u))
            return Matrix.Rotation(a, 3, "Z") @ p, mix(col("#3F8F2E"), col("#8CC84A"), u)
        base.grid(sep, 7, 6)
    base.tube(bezier((0, 0, -.011), (0, 0, -.05), (.004, .012, -.085), 8), .0021, .0024, col("#5FA83A"), col("#3F8F2E"), 8)
    if base.v:
        base.obj(name + "_Cup", c, painted(.6, .1, "Leaf"), root)
    if cut:
        ov = Mesh()

        def shell(u, v):  # an egg with its front (-Y) quarter taken away
            t, a = math.pi * u, math.radians(-38) + math.radians(256) * v
            r = .0072 * math.sin(t) * (1 - .18 * math.cos(t))
            return (r * math.cos(a), r * math.sin(a), -.003 + .0085 * math.cos(t)), mix(col("#A6D65A"), col("#5FA83A"), u)
        ov.grid(shell, 14, 30)
        for s in (math.radians(-38), math.radians(218)):
            def face(u, v, s=s):
                t = math.pi * u
                r = .0072 * math.sin(t) * (1 - .18 * math.cos(t)) * v
                return (r * math.cos(s), r * math.sin(s), -.003 + .0085 * math.cos(t)), mix(col("#F4F9CF"), col("#C9E58A"), smooth(.75, 1, v))
            ov.grid(face, 14, 6)
        ov.obj(name + "_Ovary", c, painted(.5, 0, "Part"), root)
        eggs = Mesh()
        for k in range(4):
            for side in (-1, 1):
                eggs.ball((side * .00155, -.0012 - .0004 * (k % 2), .0018 - k * .0029), .00125, col("#FFFBE8"), 9, (1, 1, 1.15), col("#F1DFA0"))
        eggs.obj(name + "_Ovules", c, painted(.4, 0, "Part"), root)
    return root, {"petal": Vector((.05, .02, .03)), "anther": col_pts[8], "stigma": tip + Vector((0, 0, .006)), "ovary": Vector((0, 0, -.003))}


# --------------------------------------------------------------------------- pumpkin
def pumpkin_corolla(m, arc=TAU, start=0.0, size=1.0, seed=0, nu=22, nv=100):
    rnd = random.Random(seed)
    ph = rnd.uniform(0, TAU)

    def fn(u, v):
        a = start + arc * v
        lobe = abs(math.cos(2.5 * a)) ** .75  # 1 on a lobe's middle, 0 in the notch
        L = .058 + .040 * lobe
        s = u * L
        flare = smooth(.028, .092, s)
        th = math.radians(17 + 50 * flare + 26 * smooth(.074, .1, s))
        r = .012 + s * math.sin(math.radians(17)) + (s - .028) * flare * .52
        z = s * math.cos(th * .62)
        ruff = smooth(.035, .09, s) * (.0035 * math.sin(a * 17 + ph) + .0028 * math.sin(a * 9 + ph * 2 + s * 90))
        rib = -.0014 * math.exp(-((1 - lobe) * 9) ** 2)
        r += ruff + rib
        c = mix(col("#F08A00"), col("#FFC41A"), smooth(.1, .85, u))
        c = mix(c, col("#A9B43A"), .55 * math.exp(-((1 - lobe) * 14) ** 2) * (1 - smooth(.55, 1, u)))
        c = mix(c, col("#FFD84A"), .5 * smooth(.8, 1, u))
        return (r * size * math.cos(a), r * size * math.sin(a), z * size), c
    m.grid(fn, nu, nv, wrap=abs(arc - TAU) < 1e-6)


def pumpkin_flower(c, name, female=False, cut=False, seed=0):
    """Big orange trumpet. Male: one pollen-covered post on a thin stalk. Female: knobbly stigma above a tiny pumpkin."""
    root = xs.empty(name, (0, 0, 0), c, size=.03)
    m = Mesh()
    pumpkin_corolla(m, *((math.pi * 1.06, -.03 * math.pi) if cut else (TAU, 0.0)), seed=seed)
    if not cut:
        m.ball((0, 0, .0005), .0128, col("#C98A1E"), 16, (1, 1, .22))
    m.obj(name + "_Petals", c, painted(.55, .28, "Petal"), root)
    g = Mesh()
    for i in range(5):
        a = TAU * (i + .5) / 5
        if cut and math.sin(a) < 0:
            continue
        p = Vector((math.cos(a) * .0148, math.sin(a) * .0148, 0))
        d = Vector((math.cos(a), math.sin(a), 0))
        g.tube(bezier(p, p + d * .012 + Vector((0, 0, .008)), p + d * .02 + Vector((0, 0, .026)), 6), .0016, .0004, col("#6DB23A"), seg=5)
    parts = {}
    if female:
        s = Mesh()
        s.tube([(0, 0, 0), (0, 0, .008), (0, 0, .016)], .0062, .005, col("#F5D25A"), col("#F2B32A"), 14)
        for k in range(3):
            a = TAU * k / 3 + math.pi / 2
            for sd in (-1, 1):
                q = Vector((math.cos(a + sd * .36) * .0088, math.sin(a + sd * .36) * .0088, .0215))
                s.ball(q, .0063, col("#FF9A12"), 14, (1, 1, 1.12), col("#E87400"))
        s.obj(name + "_Stigma", c, painted(.4, 0, "Part"), root)
        R, zc = .021, -.021

        def ribbed(t, a):
            return R * math.sin(t) ** .85 * (1 + .055 * math.cos(a * 10)) if 0 < t < math.pi else 0.0
        o = Mesh()
        a0, arc = (0.0, math.pi) if cut else (0.0, TAU)

        def skin(u, v):
            t, a = math.pi * u, a0 + arc * v
            r = ribbed(t, a)
            stripe = max(0, math.cos(a * 10)) ** 2
            return (r * math.cos(a), r * math.sin(a), zc + R * 1.02 * math.cos(t)), mix(col("#5E9E34"), col("#D9DE6A"), .25 + .7 * stripe)
        o.grid(skin, 20, 60, wrap=not cut)
        if cut:
            for a in (0.0, math.pi):
                def flesh(u, v, a=a):
                    t = math.pi * u
                    r = ribbed(t, a) * v
                    return (r * math.cos(a), 0, zc + R * 1.02 * math.cos(t)), mix(col("#FFF6C4"), mix(col("#F7E07A"), col("#8DBB4A"), smooth(.9, 1, v)), smooth(.45, .98, v))
                o.grid(flesh, 20, 16)
        o.obj(name + "_Ovary", c, painted(.5, 0, "Part"), root)
        if cut:
            e = Mesh()
            for sd in (-1, 1):
                for row in range(2):
                    for k in range(4):
                        z = zc + .0105 - k * .0068 - row * .003
                        x = sd * (.0048 + row * .0062) * (1 - .1 * abs(k - 1.5))
                        e.ball((x, -.0006, z), .0022, col("#FFFFFF"), 12, (.75, .7, 1.25), col("#F3E6BE"))
                        parts[f"ovule{sd}{row}{k}"] = Vector((x, -.0016, z))
            e.obj(name + "_Ovules", c, painted(.35, 0, "Part"), root)
        g.tube(bezier((0, 0, zc - R), (0, 0, zc - R - .03), (.01, .01, zc - R - .07), 8), .0052, .005, col("#7DB53C"), col("#5C9A32"), 8)
        parts.update(stigma=Vector((0, 0, .027)), ovary=Vector((0, 0, zc)), centre=Vector((0, 0, .022)))
    else:
        s = Mesh()
        s.tube([(0, 0, 0), (0, 0, .01), (0, 0, .017)], .0052, .0042, col("#F7E08A"), seg=12)
        s.tube([(0, 0, .015), (0, 0, .02), (0, 0, .03), (0, 0, .037), (0, 0, .0405)], .0066, .0040, col("#FFB300"), col("#FFCB2E"), 28)
        rnd = random.Random(seed)
        for _ in range(few(170)):
            z, a = rnd.uniform(.016, .04), rnd.uniform(0, TAU)
            r = .0066 - (z - .015) / .0255 * .0026
            s.ball((r * math.cos(a), r * math.sin(a), z), rnd.uniform(.0006, .0010), col("#FFD94A"), 9)
        s.obj(name + "_Anthers", c, painted(.85, 0, "Pollen"), root)
        g.tube(bezier((0, 0, 0), (0, 0, -.06), (.012, .01, -.15), 10), .0058, .0034, col("#8CC048"), col("#5C9A32"), 8)
        parts.update(centre=Vector((0, 0, .034)), anther=Vector((0, 0, .034)))
    g.obj(name + "_Green", c, painted(.6, .05, "Leaf"), root)
    return root, parts


def pumpkin(c, name, r=.13, ripe=1.0):
    root = xs.empty(name, (0, 0, 0), c, size=.05)
    m = Mesh()

    def skin(u, v):
        t, a = math.pi * u, TAU * v
        rib = abs(math.sin(a * 6)) ** .55
        rr = r * math.sin(t) ** .8 * (.86 + .14 * rib)
        z = r * .74 * math.cos(t) - r * .16 * (math.exp(-(t / .42) ** 2) - math.exp(-((math.pi - t) / .42) ** 2)) + r * .7
        c0 = mix(col("#4F8A2C"), col("#F07A12"), ripe)
        c1 = mix(col("#8FBF4A"), col("#FFA62B"), ripe)
        return (rr * math.cos(a), rr * math.sin(a), z), mix(c0, c1, rib)
    m.grid(skin, 26, 96, wrap=True)
    m.tube(bezier((0, 0, r * 1.2), (0, 0, r * 1.6), (r * .35, 0, r * 1.75), 8), r * .13, r * .09, col("#7E8F3A"), col("#5C6B2A"), 7)
    m.obj(name + "_Skin", c, painted(.38, 0, "Fruit"), root)
    return root


def pumpkin_leaf(size=.15, detail=1, seed=0):
    """Broad heart with five soft lobes, pale veins and a dished centre. Stalk joins at the origin, tip towards +X."""
    rnd = random.Random(seed)
    m, ph = Mesh(), rnd.uniform(0, TAU)
    dark, light, vein = col("#2E7D32"), col("#5DB03F"), col("#B9DD84")
    na = 80 if detail else 36

    def fn(u, v):
        a = TAU * v - math.pi
        lobes = .80 + .20 * abs(math.cos(a * 2.5)) ** .8
        notch = 1 - .72 * math.exp(-((math.pi - abs(a)) / .22) ** 2)
        R = size * lobes * notch * (1 + .035 * math.sin(a * 23 + ph))
        r = R * u
        vd = min(abs((a - k + math.pi) % TAU - math.pi) for k in (0, 1.05, -1.05, 2.1, -2.1))
        near = math.exp(-(vd * r / size * 26) ** 2) * (1 - .6 * u)
        side = max(0, math.cos(u * 30 - vd * 9)) ** 8 * (1 - smooth(.3, .6, vd))
        z = size * (.16 * u ** 2 - .05 * near + .055 * u * math.sin(a * 5 + ph) + .03 * u * math.sin(a * 11 + ph) - .22 * smooth(.6, 1, u) * .5)
        c = mix(mix(dark, light, .25 + .45 * u + .2 * math.sin(a * 3 + ph)), vein, min(1, .85 * near + .22 * side))
        return (r * math.cos(a), r * math.sin(a), z), c
    m.grid(fn, 14 if detail else 6, na, wrap=True)
    return m


# --------------------------------------------------------------------------- marigold, maize
def marigold(seed=0, body="#FF8A00", tip="#FFB81F", petals=150):
    rnd = random.Random(seed)
    m = Mesh()
    petals = few(petals)
    for k in range(petals):
        t = (k + .5) / petals
        th = math.acos(1 - t * 1.28)  # from the crown to just under the rim
        a = k * 2.39996
        d = Vector((math.sin(th) * math.cos(a), math.sin(th) * math.sin(a), math.cos(th)))
        side = Vector((-math.sin(a), math.cos(a), 0))
        up = d.cross(side).normalized()
        L, w = .0105 + .013 * t, (.0042 + .0050 * t) * FEW ** -.45
        ph = rnd.uniform(0, TAU)

        def fn(u, v, d=d, side=side, up=up, L=L, w=w, ph=ph, t=t):
            s = v * 2 - 1
            p = d * (.0115 + L * u) + side * s * w * (.4 + .6 * smooth(0, .6, u)) * (1 - .30 * smooth(.75, 1, u)) - d * (.0032 * s * s * smooth(.6, 1, u)) - up * (.005 * u * u + .0026 * u * math.sin(s * 6 + ph) + .0015 * s * s)
            return p * 1.0 + Vector((0, 0, .004 * u)), mix(mix(col("#C94F00"), col(body), smooth(0, .55, u)), col(tip), smooth(.55, 1, u) * .8)
        m.grid(fn, 5, 6)
    m.ball((0, 0, .008), .0085, col("#D96A00"), 12)
    m.tube([(0, 0, -.016), (0, 0, -.008), (0, 0, 0)], .005, .012, col("#4E8F35"), col("#79B548"), 10)
    return m


def marigold_leaf(L=.08):
    m = Mesh()
    pts = bezier((0, 0, 0), (L * .5, 0, L * .35), (L, 0, L * .1), 10)
    m.tube(pts, .0012, .0006, col("#4E8F35"), seg=4)
    for i in range(1, 11):
        for sd in ((-1, 1) if i < 10 else (0,)):
            p, l = pts[i], L * .30 * math.sin(math.pi * (i + 1) / 13)
            d = Vector((.75, sd * .8, .1)).normalized() if sd else Vector((1, 0, 0))
            w = d.cross(Vector((0, 0, 1))).normalized() * l * .17
            m.grid(lambda u, v, p=p, d=d, w=w, l=l: (p + d * l * u + w * (v * 2 - 1) * math.sin(math.pi * min(.97, u * .9 + .08)), mix(col("#2F7A35"), col("#6DB548"), u)), 4, 2)
    return m


def maize(seed=0, h=2.1):
    """One maize plant: jointed stalk, arching strap leaves, a branched tassel on top and a cob with silks at the side."""
    rnd = random.Random(seed)
    green, tas = Mesh(), Mesh()
    green.tube([(0.006 * math.sin(i), 0, h * i / 10) for i in range(11)], .017, .007, col("#6DA83E"), col("#A9CC5E"), 10)
    for i in range(1, 9):
        green.ball((0, 0, h * i / 10), .0185 - .001 * i, col("#8DBB4E"), 8, (1, 1, .35))
    yaw0 = rnd.uniform(0, TAU)
    for i in range(9):
        a = yaw0 + math.pi * i + rnd.uniform(-.35, .35)
        z, L = h * (.14 + .088 * i), rnd.uniform(.62, .84) * (1 - .035 * abs(i - 4))
        d, sd = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        rise, ph = rnd.uniform(.26, .4), rnd.uniform(0, TAU)

        def fn(u, v, d=d, sd=sd, L=L, z=z, rise=rise, ph=ph):
            s = v * 2 - 1
            w = .062 * (1 - u) ** .5 * smooth(-.25, .22, u)
            p = d * (L * (u - .12 * u * u)) + Vector((0, 0, z + rise * math.sin(u * 2.75) - .34 * u ** 2.4))
            p += sd * s * w + Vector((0, 0, abs(s) * w * .42 + .012 * s * s * math.sin(u * 24 + ph)))
            return p, mix(mix(col("#3C8A34"), col("#6DB548"), .3 + .5 * u), col("#D6EBA0"), .8 * math.exp(-(s * 6) ** 2))
        green.grid(fn, 22, 6)
    top = Vector((0.006 * math.sin(10), 0, h))
    tips = []
    for k in range(13):
        a, out = k * 2.39996, 0 if k == 0 else rnd.uniform(.12, .20)
        end = top + Vector((math.cos(a) * out, math.sin(a) * out, rnd.uniform(.30, .38) - out * .8))
        pts = bezier(top + Vector((0, 0, .004 * k)), top + Vector((math.cos(a) * out * .35, math.sin(a) * out * .35, .17)), end, 12)
        tas.tube(pts, .0024, .0009, col("#B9B456"), col("#D9B24A"), 5)
        for q in range(few(26)):
            t = .22 + .76 * q / few(26)
            p = pts[int(t * 12)].lerp(pts[min(12, int(t * 12) + 1)], t * 12 % 1)
            b = q * 2.4
            tas.ball(p + Vector((math.cos(b), math.sin(b), 0)) * .005, .0066 * FEW ** -.4, col("#E8C45A"), 5, (.6, .6, 1.5), col("#B98A2E"))
        tips.append(end)
    ca = yaw0 + math.pi * .5
    cd = Vector((math.cos(ca) * .42, math.sin(ca) * .42, .9)).normalized()
    c0 = Vector((math.cos(ca) * .012, math.sin(ca) * .012, h * .47))
    q = turn(cd)

    def cob(u, v):
        r = .036 * math.sin(math.pi * min(.985, .12 + .84 * u)) ** .7
        a = TAU * v
        return c0 + (q @ Vector((r * math.cos(a), r * math.sin(a), .23 * u))), mix(mix(col("#5FA33A"), col("#C3DD86"), u), col("#E2F0B4"), .35 * max(0, math.cos(a * 7)) ** 4)
    green.grid(cob, 14, 28, wrap=True)
    silk, tip = Mesh(), c0 + cd * .222
    for k in range(few(46)):
        a = k * 2.4
        o = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(.015, .055)
        silk.tube(bezier(tip, tip + cd * rnd.uniform(.05, .08) + o * .4, tip + o + cd * .03 - Vector((0, 0, rnd.uniform(.0, .075))), 8), .0011 * FEW ** -.6, .0008 * FEW ** -.6, col("#E9F0A8"), col("#F7D98A"), 4)
    return green, tas, silk, {"tassel": top + Vector((0, 0, .16)), "silk": tip + cd * .03, "cob": c0 + cd * .1, "dir": cd}


# --------------------------------------------------------------------------- visitors (built here; stand-ins until models are approved)
def wing_mat(name, tint, alpha):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = col(tint)
    b.inputs["Alpha"].default_value = alpha
    b.inputs["Roughness"].default_value = .25
    return m


def bee(c, name="Bee", pollen=True, flap=35, seed=2):
    """Indian honeybee (Apis cerana), 11 mm, head towards +X. Striped, hairy, pollen on its hairs and back legs."""
    rnd = random.Random(seed)
    root = xs.empty(name, (0, 0, 0), c, size=.004)
    mm = .001
    b = Mesh()

    def abdomen(u, v):
        t, a = math.pi * u, TAU * v
        r = 2.15 * math.sin(t) ** .72 * (1 - .22 * u)
        band = math.sin(u * TAU * 3.1 + .6)
        c0 = mix(col("#F0A02C"), col("#2A1608"), smooth(-.05, .3, band) * smooth(.12, .2, u))
        c0 = mix(c0, col("#F8E2B0"), .75 * smooth(.86, .99, -band) * smooth(.2, .3, u))
        return (((-1.7 - 6.2 * u) * mm), r * math.cos(a) * mm, (r * math.sin(a) * .92 - .9 * u * u) * mm), c0
    b.grid(abdomen, 40, 28, wrap=True)
    b.ball((0, 0, .15 * mm), 2.05 * mm, col("#5A3716"), 20, (1.05, 1, .95))
    b.ball((2.85 * mm, 0, -.25 * mm), 1.45 * mm, col("#2B1A0E"), 18, (.72, 1.12, 1.1))
    for s in (-1, 1):
        b.ball((3.05 * mm, s * 1.15 * mm, -.05 * mm), .82 * mm, col("#120C0A"), 14, (.75, .55, 1.25))
        b.tube([Vector(p) * mm for p in ((3.7, s * .4, .3), (4.3, s * .75, .95), (5.5, s * 1.5, .75))], .13 * mm, .11 * mm, col("#22140A"), seg=6)
        for i, (x, fx, fy, fz) in enumerate(((1.1, 2.6, 2.7, -3.1), (0, -.1, 3.5, -3.4), (-1.0, -3.4, 3.1, -3.2))):
            pts = [Vector(p) * mm for p in ((x, s * 1.3, -1.1), ((x + fx) * .5, s * fy * .85, -.7), (fx * .9, s * fy * .95, fz * .62), (fx, s * fy, fz))]
            b.tube(pts, .27 * mm, .13 * mm, col("#3A2210"), col("#22140A"), 6)
            if i == 2 and pollen:
                b.ball(pts[2].lerp(pts[1], .15), .95 * mm, col("#FFC21A"), 12, (1.25, .65, .95), col("#F59A00"))
    b.obj(name + "_Body", c, painted(.45, 0, "Bee"), root)
    h, dust = Mesh(), Mesh()
    for _ in range(few(1500)):
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.25, 1))).normalized()
        where = rnd.random()
        ctr, r = (Vector((0, 0, .15)), 2.0) if where < .72 else (Vector((2.75, 0, -.2)), 1.2) if where < .84 else (Vector((-2.0, 0, .05)), 1.75)
        p = (ctr + d * r) * mm
        e = p + (d + Vector((-.45, rnd.gauss(0, .2), rnd.gauss(0, .2)))) * rnd.uniform(.4, .85) * mm
        w = d.cross(Vector((.3, .5, .8))).normalized() * .035 * FEW ** -.5 * mm
        k = len(h.v)
        h.v += [p - w, p + w, e]
        h.c += [col("#C98A35"), col("#C98A35"), col("#FFE0A0")]
        h.f.append((k, k + 1, k + 2))
        if pollen and rnd.random() < .16 / FEW ** .6 and d.z < .55:
            dust.ball(e, rnd.uniform(.13, .22) * mm, col("#FFC21A"), 6)
    h.obj(name + "_Hair", c, painted(.8, .2, "Hair"), root)
    if dust.v:
        dust.obj(name + "_Pollen", c, painted(.85, 0, "Pollen"), root)
    wm = wing_mat("BeeWing", "#E9F2FA", .38)
    for s in (-1, 1):
        for L, w, sweep, x in ((8.6, 2.7, -28, .5), (6.0, 1.9, -50, -.7)):
            m = Mesh()

            def wing(u, v, L=L, w=w):
                return (L * u * mm, (v - .28) * w * math.sin(math.pi * (.1 + .895 * u)) ** .65 * mm, .15 * mm * math.sin(u * 3)), col("#FFFFFF")
            m.grid(wing, 14, 6)
            o = m.obj(name + "_Wing", c, wm, root)
            o.matrix_local = Matrix.Translation(Vector((x, s * 1.1, 1.75)) * mm) @ Matrix.Rotation(s * math.radians(90 - sweep), 4, "Z") @ Matrix.Rotation(-math.radians(flap), 4, "Y") @ Matrix.Diagonal((1, -s, 1, 1))
    return root


def butterfly(c, name="Butterfly", open_deg=38):
    """Plain tiger (Danaus chrysippus), 7.5 cm across: tawny orange wings, black tips with white spots. Head towards +X."""
    root = xs.empty(name, (0, 0, 0), c, size=.02)
    org, blk, wht = col("#EE7A1A"), col("#17110F"), col("#FFFFFF")
    # outlines from the hinge, x forward, y outward (metres)
    fore = [(0, 0), (.009, .008), (.020, .024), (.027, .038), (.026, .043), (.019, .044), (.010, .037), (.003, .029), (-.004, .021), (-.005, .008)]
    hind = [(0, 0), (-.003, .014), (-.003, .026), (-.010, .031), (-.020, .029), (-.028, .021), (-.030, .012), (-.024, .004), (-.012, .000)]
    f_spots = [(.0205, .0385, .0017), (.0175, .0355, .0022), (.0150, .0315, .0026), (.0158, .0275, .0021), (.0165, .0240, .0015), (.0238, .0385, .0010), (.0135, .0385, .0008), (.0095, .0345, .0008), (.0225, .0405, .0009)]
    h_spots = [(-.0075, .0295, .0007), (-.0125, .0298, .0007), (-.0175, .0278, .0007), (-.0218, .0248, .0007), (-.0252, .0205, .0007), (-.0275, .0155, .0007), (-.0265, .0095, .0007)]
    h_dots = [(-.0095, .014, .0013), (-.0130, .0165, .0010), (-.0105, .0185, .0010)]

    def catmull(pts, n):
        out = []
        k = len(pts)
        for i in range(k):
            p0, p1, p2, p3 = (Vector(pts[(i + j) % k]) for j in (-1, 0, 1, 2))
            for q in range(n):
                t = q / n
                out.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        return out
    wm = painted(.6, .3, "Wing")
    for s in (-1, 1):
        for tag, outline, spots, zoff in (("Fore", fore, f_spots, .0004), ("Hind", hind, h_spots, 0)):
            ring = catmull(outline, 12)
            ctr = sum(ring, Vector((0, 0))) / len(ring)
            n = len(ring)

            def fn(u, v, ring=ring, ctr=ctr, n=n, tag=tag, spots=spots, zoff=zoff):
                e = ring[int(round(v * n)) % n]
                p = ctr.lerp(e, u ** .8)
                edge = (e - p).length
                if tag == "Fore":
                    k = smooth(-.0012, .0012, (p.y + p.x * .55) - .0368)
                    k = max(k, smooth(.0022, .0010, edge) if p.y > .006 else 0, smooth(.0165, .019, p.x + .0) * smooth(.012, .02, p.y) * .0)
                    lead = smooth(.0026, .0012, edge) if e.x > .0 and e.y < .038 else 0
                    k = max(k, lead)
                else:
                    k = smooth(.0026, .0014, edge) if p.y > .004 else 0
                    for x, y, r in h_dots:
                        k = max(k, smooth(r * 1.25, r * .8, (p - Vector((x, y))).length))
                cc = mix(mix(org, col("#FFA23C"), .5 * smooth(.004, .02, p.length)), blk, k)
                for x, y, r in spots:
                    cc = mix(cc, wht, smooth(r * 1.2, r * .8, (p - Vector((x, y))).length))
                return (p.x, p.y, zoff + .0012 * math.sin(p.y * 90)), cc
            m = Mesh().grid(fn, 46, n, wrap=True)
            o = m.obj(f"{name}_{tag}", c, wm, root)
            o.matrix_local = Matrix.Translation((.003 if tag == "Fore" else 0, s * .0012, .0018)) @ Matrix.Rotation(s * math.radians(open_deg), 4, "X") @ Matrix.Diagonal((1, s, 1, 1))
    b = Mesh()
    b.ball((-.010, 0, -.0005), .0100, blk, 14, (1, .16, .18), col("#2B1D16"))
    b.ball((.003, 0, .0006), .0048, blk, 14, (1, .5, .55))
    b.ball((.0092, 0, .0008), .0020, blk, 12)
    rnd = random.Random(4)
    for _ in range(26):
        b.ball((rnd.uniform(-.001, .0100), rnd.uniform(-.0024, .0024), rnd.uniform(-.0016, .0026)), .00038, wht, 5)
    for s in (-1, 1):
        b.tube(bezier((.0105, s * .0008, .002), (.017, s * .004, .007), (.024, s * .0085, .0088), 8), .00022, .00018, blk, seg=5)
        b.ball((.024, s * .0085, .0088), .0006, blk, 6)
        for x, fx in ((.0055, .0095), (.0025, .001), (-.0005, -.007)):
            b.tube([(x, s * .0015, -.0015), ((x + fx) / 2, s * .0062, -.0015), (fx, s * .0072, -.0085)], .00032, .0002, blk, seg=5)
            b.ball((fx, s * .0072, -.0085), .0006, col("#FFC21A"), 6)
    b.tube(bezier((.0108, 0, .0002), (.0165, 0, -.0002), (.0155, 0, -.0088), 10), .0003, .0002, blk, seg=5)
    b.obj(name + "_Body", c, painted(.6, 0, "Part"), root)
    return root


def sunbird(c, name="Sunbird"):
    """Male purple sunbird (Cinnyris asiaticus), 10 cm, perched: glossy blue-black, long curved beak. Beak towards +X."""
    root = xs.empty(name, (0, 0, 0), c, size=.02)
    blue, vio, blk, teal = col("#1340C8"), col("#6A2AD0"), col("#0A0D1C"), col("#12A5C8")
    gl = painted(.24, 0, "Gloss")
    next(n for n in gl.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Metallic"].default_value = .55
    b = Mesh()
    path = [((-.030, 0, -.022), .0055), ((-.020, 0, -.012), .0115), ((-.006, 0, .000), .0155), ((.007, 0, .013), .0150), ((.016, 0, .025), .0112), ((.022, 0, .034), .0098), ((.027, 0, .0395), .0092), ((.033, 0, .0415), .0060), ((.0365, 0, .0415), .0022)]
    pts = [Vector(p) for p, _ in path]
    rr = [r for _, r in path]
    n = 40

    def cr(vals, t):
        i = min(len(vals) - 2, int(t))
        f = t - i
        g = [vals[max(0, min(len(vals) - 1, i + j))] for j in (-1, 0, 1, 2)]
        return .5 * (2 * g[1] + (g[2] - g[0]) * f + (2 * g[0] - 5 * g[1] + 4 * g[2] - g[3]) * f * f + (3 * g[1] - g[0] - 3 * g[2] + g[3]) * f ** 3)

    def body(u, v):
        t, a = u * (len(pts) - 1), TAU * v
        p, r = cr(pts, t), max(.0008, cr(rr, t))
        d = (cr(pts, min(len(pts) - 1.001, t + .1)) - cr(pts, max(0, t - .1))).normalized()
        w = d.cross(Vector((0, 1, 0))).normalized()
        scale = 1 + .022 * math.sin(u * 150) * math.cos(a * 11 + (int(u * 24) % 2) * 1.57) * (1 - smooth(.8, .95, u))
        cc = mix(blue, vio, .5 + .5 * math.cos(a + .6))
        cc = mix(cc, teal, .65 * smooth(.45, .8, u) * (.5 + .5 * math.sin(a * 11 + u * 90)))
        cc = mix(cc, blk, smooth(.3, .05, u))
        return p + (Vector((0, 1, 0)) * math.cos(a) * .92 + w * math.sin(a)) * r * scale, cc
    b.grid(body, n * 3, 44, wrap=True)
    b.obj(name + "_Body", c, gl, root)
    k = Mesh()
    k.tube(bezier((.034, 0, .0425), (.049, 0, .0445), (.0595, 0, .0345), 14), .0019, .00035, col("#1A1A1E"), seg=8)
    for s in (-1, 1):
        k.ball((.0285, s * .0083, .0425), .0021, col("#050505"), 12)
        k.ball((.0293, s * .0099, .0434), .0005, col("#FFFFFF"), 6)
        k.tube([(-.004, s * .005, -.012), (.002, s * .0055, -.022), (.001, s * .0055, -.031)], .0012, .0009, col("#1A1512"), seg=6)
        for a in (-.5, 0, .5):
            k.tube([(.001, s * .0055, -.031), (.007, s * .0055 + a * .006, -.0312), (.0105, s * .0055 + a * .008, -.0345)], .0008, .0005, col("#1A1512"), seg=5)
    k.obj(name + "_Beak", c, painted(.35, 0, "Part2"), root)
    f = Mesh()
    for s in (-1, 1):  # folded wing: overlapping long feathers over a shoulder patch
        for i in range(9):
            t = i / 8
            a0 = Vector((.010 - .010 * t, s * (.0135 - .001 * t), .017 - .012 * t))
            e = Vector((-.040 + .012 * t, s * (.0085 + .002 * t), -.0155 - .010 * t + .006 * math.sin(t * 3)))

            def feather(u, v, a0=a0, e=e, s=s):
                q = v * 2 - 1
                p = a0.lerp(e, u) + Vector((0, s * .0032 * math.sin(math.pi * u), 0))
                w = Vector((.35, 0, .94)) * .0046 * (1 - .8 * u ** 3) * smooth(-.15, .25, u)
                return p + w * q + Vector((0, s * (.0008 - .001 * q * q), 0)), mix(col("#2B211D"), mix(blue, col("#5A463C"), .55), .3 + .5 * abs(q))
            f.grid(feather, 10, 4)
    for i in range(7):  # short square tail
        q = (i - 3) / 3
        a0, e = Vector((-.026, q * .003, -.018)), Vector((-.060 + .003 * abs(q), q * .0095, -.047))
        f.grid(lambda u, v, a0=a0, e=e: (a0.lerp(e, u) + Vector((0, (v * 2 - 1) * .0033 * (1 - .25 * u ** 6), .0006 * abs(v * 2 - 1))), mix(blk, blue, .4 * u)), 8, 3)
    f.obj(name + "_Feathers", c, painted(.42, 0, "Feather"), root)
    p = Mesh()
    rnd = random.Random(5)
    for _ in range(90):
        a, u = rnd.uniform(0, TAU), rnd.uniform(.80, .93)
        q, _c = body(u, a / TAU)
        p.ball(q, rnd.uniform(.0003, .00055), col("#FFC21A"), 5)
    for _ in range(50):
        q, _c = body(rnd.uniform(.5, .74), rnd.uniform(.62, .88))
        p.ball(q, rnd.uniform(.0003, .0005), col("#FFC21A"), 5)
    p.obj(name + "_Pollen", c, painted(.85, 0, "Pollen"), root)
    return root
