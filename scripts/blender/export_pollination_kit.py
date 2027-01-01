"""Headset-ready copy of the kitchen garden: few, simple shapes, with the morning light baked in by Cycles.

Used by build_pollination_garden.py --kit, never run by itself. It writes <out>/pollination-garden.glb and
<out>/gardenAnchors.json (every place the lesson needs, in the app's own directions: metres, y up, north is -z).
Garden_* and Ground are drawn unlit, because their light is in the colours. Everything else is plain paint that the app
moves, lights up or hides, so it is lit there.
"""
import json
import math
import os

import bpy
import numpy as np
import pollination_plants as P
import xrs_style as xs
from mathutils import Matrix, Vector

col, mix, smooth, TAU = P.col, P.mix, P.smooth, math.tau
Z = Vector((0, 0, 1))
OWN = {"wood": "#B07A42", "soil": "#5A3A22", "Bamboo": "#D8B45C"}  # procedural surfaces, as one plain colour


def simplify_shapes():
    """Fewer sides and no bevels; the full versions stay for the pictures."""
    box, cyl, sphere, torus, lathe, tube = xs.box, xs.cyl, xs.sphere, xs.torus, xs.lathe, xs.tube
    xs.box = lambda *a, **k: box(*a, **{**k, "bev": 0})
    xs.cyl = lambda *a, **k: cyl(*a, **{**k, "bev": 0, "seg": min(k.get("seg", 12), 16 if k.get("seg", 48) > 24 else 7)})
    xs.sphere = lambda *a, **k: sphere(*a, **{**k, "sub": 0, "seg": min(k.get("seg", 12), 12)})
    xs.torus = lambda *a, **k: torus(*a, **{**k, "seg": 24, "minor": 6})
    xs.lathe = lambda *a, **k: lathe(*a, **{**k, "seg": min(k.get("seg", 14), 14)})

    def thin(*a, **k):
        o = tube(*a, **{**k, "resolution": 2})
        o.data.bevel_resolution = 1
        return o
    xs.tube = thin


def marigold_leaf(L=.08):
    """One feathery leaf as a saw-edged strip."""
    m = P.Mesh()
    n = 7
    for sd in (-1, 1):
        for i in range(n):
            x0, x1 = L * i / n, L * (i + 1) / n
            w = L * .30 * math.sin(math.pi * (i + 1.2) / (n + 1.4))
            k = len(m.v)
            m.v += [Vector((x0, 0, .3 * x0)), Vector((x1, 0, .3 * x0)), Vector((x1 + w * .5, sd * w, .3 * x0 + .1 * w))]
            m.c += [col("#2F7A35"), col("#3F8F3A"), col("#6DB548")]
            m.f.append((k, k + 1, k + 2) if sd > 0 else (k + 1, k, k + 2))
    return m


# --------------------------------------------------------------------------- reading what Blender holds
def paint_of(m):
    """(colour or None for vertex paint, lets light through)"""
    if m is None:
        return Vector((.5, .5, .5)), False
    if m.name.startswith("PP_"):
        return None, float(m.name.split("_")[-1].split(".")[0] + "." + (m.name.split("_")[-1].split(".") + ["0"])[1]) > 0
    for k, c in OWN.items():
        if k.lower() in m.name.lower():
            return Vector(col(c)[:3]), False
    for n in m.node_tree.nodes if m.node_tree else []:
        if n.type == "BSDF_PRINCIPLED":
            return Vector(n.inputs["Base Color"].default_value[:3]), False
        if n.type == "EMISSION":
            return Vector(n.inputs["Color"].default_value[:3]), False
    return Vector((.5, .5, .5)), False


_PIECES = {}


def pieces_of(name, me):
    """The connected pieces of a shape: their faces, and for a closed one whether it is drawn inside out."""
    if name in _PIECES and _PIECES[name][0] == len(me.polygons):
        return _PIECES[name][1]
    # Imported models have a separate corner for every flat face. Corners in the same place are one corner here.
    where = {}
    corner = [where.setdefault(tuple(round(x, 4) for x in v.co), v.index) for v in me.vertices] if bpy.data.meshes[name].get("imported") else range(len(me.vertices))
    boss = list(range(len(me.vertices)))

    def top(i):
        while boss[i] != i:
            boss[i] = boss[boss[i]]
            i = boss[i]
        return i
    for p in me.polygons:
        a = top(corner[p.vertices[0]])
        for v in p.vertices[1:]:
            boss[top(corner[v])] = a
    groups, edges = {}, {}
    for p in me.polygons:
        k = top(corner[p.vertices[0]])
        groups.setdefault(k, []).append(p.index)
        for e in ((min(a, b), max(a, b)) for a, b in ((corner[a], corner[b]) for a, b in p.edge_keys)):
            edges.setdefault(k, {}).setdefault(e, 0)
            edges[k][e] += 1
    out = []
    for k, faces in groups.items():
        closed = all(n % 2 == 0 for n in edges[k].values())
        # A stalk or a small fruit with open ends has faces on all sides: together they look nowhere. A leaf or a petal does not.
        total = sum(me.polygons[i].area for i in faces)
        closed = closed or sum((me.polygons[i].normal * me.polygons[i].area for i in faces), Vector()).length < .15 * total
        volume = 0
        if closed:
            middle = sum((me.polygons[i].center * me.polygons[i].area for i in faces), Vector()) / max(total, 1e-12)
            for i in faces:
                q = [me.vertices[v].co - middle for v in me.polygons[i].vertices]
                volume += sum(q[0].dot(q[j].cross(q[j + 1])) for j in range(1, len(q) - 1))
        out.append((faces, closed, volume < 0))
    _PIECES[name] = (len(me.polygons), out)
    return out


class Sheet:
    """Vertices, faces and colours of many objects, ready to be one mesh. Flat faces keep their own corners."""

    def __init__(self):
        self.v, self.c, self.f, self.leafy, self.smooth, self.spray = [], [], [], [], [], []
        self.triangles_now = 0

    def take(self, o, dg, sun=None, frame=None):
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        if not me or not me.polygons:
            ev.to_mesh_clear()
            return
        mw = (frame.inverted() if frame else Matrix()) @ o.matrix_world
        n3 = mw.to_3x3().inverted_safe().transposed()
        flip = mw.determinant() < 0
        looks = [paint_of(m) for m in me.materials] or [(Vector((.5, .5, .5)), False)]
        layer = me.color_attributes.get("Col") or me.color_attributes.active_color
        colours = {}
        if layer:
            for i, d in enumerate(layer.data) if layer.domain == "POINT" else []:
                colours[i] = d.color[:3]
            if layer.domain == "CORNER":
                for p in me.polygons:
                    for li, vi in zip(p.loop_indices, p.vertices):
                        colours[vi] = layer.data[li].color[:3]
        pts = [mw @ v.co for v in me.vertices]
        shared = {}
        up = (sun + Z * .6).normalized() if sun else None
        # Light is baked on the front only: closed shapes must face outwards, and leaves, petals and soil the light.
        over = set()
        if up:
            for faces, closed, inside_out in pieces_of(o.data.name, me):
                if inside_out if closed else sum((n3 @ me.polygons[i].normal).dot(up) * me.polygons[i].area for i in faces) < 0:
                    over.update(faces)
        for p in me.polygons:
            plain, thin = looks[min(p.material_index, len(looks) - 1)]
            ids = list(p.vertices)
            turned = flip ^ (p.index in over)
            face = []
            for i in ids:
                key = (i, p.material_index)
                if p.use_smooth and key in shared:
                    face.append(shared[key])
                    continue
                c = Vector(colours.get(i, (.5, .5, .5))) if plain is None or (layer and layer.name != "Col") else plain
                self.v.append(pts[i])
                self.c.append(c)
                if p.use_smooth:
                    shared[key] = len(self.v) - 1
                face.append(len(self.v) - 1)
            if len(set(face)) > 2:
                self.f.append(face[::-1] if turned else face)
                self.triangles_now += len(face) - 2
                self.leafy.append(thin)
                self.smooth.append(p.use_smooth)
                self.spray.append(o.name.startswith("Spray_"))
        ev.to_mesh_clear()

    def mesh(self, name, mats=(), layer="Col"):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        a = me.color_attributes.new(layer, "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", [x for c in self.c for x in (c[0], c[1], c[2], 1)])
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set("use_smooth", self.smooth)
        if len(mats) > 1:
            me.polygons.foreach_set("material_index", [int(x) for x in self.leafy])
        me.update()
        return me

    def cut(self, longest, near):
        """Big flat faces close to the child are cut up, so that a shadow on a wall has points to be drawn with."""
        todo = [i for i, f in enumerate(self.f) if not self.smooth[i] and near(self.v[f[0]])]
        for i in todo:
            f = self.f[i]
            work, out = [(f[0], f[j], f[j + 1]) for j in range(1, len(f) - 1)], []
            while work:
                tri = work.pop()
                size, k = max(((self.v[tri[j]] - self.v[tri[(j + 1) % 3]]).length, j) for j in range(3))
                if size <= longest:
                    out.append(list(tri))
                    continue
                a, b, c = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
                self.v.append((self.v[a] + self.v[b]) / 2)
                self.c.append((Vector(self.c[a][:3]) + Vector(self.c[b][:3])) / 2)
                m = len(self.v) - 1
                work += [(a, m, c), (m, b, c)]
            self.f[i] = out[0]
            for one in out[1:]:
                self.f.append(one)
                self.leafy.append(self.leafy[i])
                self.smooth.append(False)
                self.spray.append(self.spray[i])

    def fill_dark(self, lit):
        """Points buried inside something else get no light at all. They take the light of the points beside them."""
        own = np.array([tuple(c)[:3] for c in self.c], np.float32)
        dark = lit.sum(1) < .02 * own.sum(1)
        where = {}
        key = [where.setdefault((round(v.x, 3), round(v.y, 3), round(v.z, 3), round(c[0], 2), round(c[1], 2)), len(where)) for v, c in zip(self.v, self.c)]
        light = np.where(own > .004, lit / np.maximum(own, .004), 0)
        total, count = np.zeros((len(where), 3)), np.zeros(len(where))
        for i in np.nonzero(~dark)[0]:
            total[key[i]] += light[i]
            count[key[i]] += 1
        faces = [[key[i] for i in f] for f in self.f if any(dark[i] for i in f)]
        for _ in range(8):
            more, extra = {}, {}
            for f in faces:
                good = [k for k in f if count[k]]
                for k in f:
                    if not count[k] and good:
                        more[k] = more.get(k, 0) + sum(total[g] / count[g] for g in good) / len(good)
                        extra[k] = extra.get(k, 0) + 1
            for k, v in more.items():
                total[k], count[k] = v, extra[k]
        out = lit.copy()
        for i in np.nonzero(dark)[0]:
            if count[key[i]]:
                out[i] = own[i] * (total[key[i]] / count[key[i]])
        print("EXPORT filled", int(dark.sum()), "of", len(dark), flush=True)
        return out

    @property
    def triangles(self):
        return sum(len(f) - 2 for f in self.f)


def app(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def as_seen(colours, path):
    """The same view settings as the approved pictures, given back as linear colours for the app."""
    n = len(colours)
    w = 2048
    h = (n + w - 1) // w
    px = np.zeros((h * w, 4), np.float32)
    px[:n, :3], px[:, 3] = colours, 1
    im = bpy.data.images.new("Seen", w, h, float_buffer=True)
    im.colorspace_settings.name = "Linear Rec.709"
    im.pixels.foreach_set(px.ravel())
    s = bpy.context.scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "16"
    im.save_render(path)
    back = bpy.data.images.load(path)
    back.colorspace_settings.name = "Non-Color"
    out = np.empty(w * h * 4, np.float32)
    back.pixels.foreach_get(out)
    c = out.reshape(-1, 4)[:n, :3]
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


# --------------------------------------------------------------------------- things only the app needs
def papaya(g, c, at):
    m = P.Mesh()
    m.tube([(0, 0, 0), (.02, 0, 1.0), (0, .02, 2.05)], .075, .05, col("#8E8A6A"), col("#9CA66A"), 8)
    for k in range(9):
        a = k * 2.4
        d = Vector((math.cos(a), math.sin(a), 0))
        tip = Vector((0, 0, 2.03)) + d * .62 + Z * (.30 - .05 * (k % 3))
        m.tube([(0, 0, 2.03), Vector((0, 0, 2.2)) + d * .3, tip], .012, .008, col("#A9C766"), seg=5)
        side = d.cross(Z)
        for j in range(7):
            b = (j - 3) * .42
            e = (d * math.cos(b) + side * math.sin(b)).normalized() * (.36 - .03 * abs(j - 3)) - Z * .12
            s = e.cross(Z).normalized() * .06
            i = len(m.v)
            m.v += [tip, tip + e * .55 + s, tip + e, tip + e * .55 - s]
            m.c += [col("#4F9A3A"), col("#3C8A34"), col("#7CC24A"), col("#3C8A34")]
            m.f.append((i, i + 1, i + 2, i + 3))
    for k in range(7):  # female flowers sit close to the trunk
        a = k * 2.4
        m.ball((math.cos(a) * .10, math.sin(a) * .10, 1.86 - .05 * (k % 3)), .036, col("#F4EFC4"), 7, (1, 1, 1.5), col("#D8DB8A"))
    g.place(m.obj("Papaya", c, P.painted(.7, .1, "Papaya"), flat=False), at)


def grass_flower(g, c, at):
    m = P.Mesh()
    for k in range(9):
        a, h = k * 2.4, .45 + .06 * (k % 4)
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-d.y, d.x, 0)) * .010
        i = len(m.v)
        m.v += [-s, s, d * .10 + Z * h * .7 + s, d * .10 + Z * h * .7 - s, d * .28 + Z * h]
        m.c += [col("#3C8A34")] * 2 + [col("#6DB548")] * 2 + [col("#A6DB5E")]
        m.f += [(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 4)]
    for x, y, h in ((0, 0, .98), (.05, .02, .84), (-.05, .02, .88)):
        m.tube([(x * .3, y * .3, 0), (x, y, h * .6), (x * 1.6, y, h)], .005, .003, col("#6DA83E"), seg=5)
        for q in range(26):
            t = q / 26
            a, r = q * 2.4, .055 * math.sin(math.pi * (.12 + .82 * t))
            p = Vector((x * 1.6, y, h - .24 + .27 * t))
            m.tube([p, p + Vector((math.cos(a) * r, math.sin(a) * r, .035))], .0022, .0016, col("#8DBB4E"), seg=3)
            m.ball(p + Vector((math.cos(a) * r, math.sin(a) * r, .037)), .0075, col("#B8CF7A"), 5, (.7, .7, 1.7), col("#8FA85A"))
    g.place(m.obj("GrassFlower", c, P.painted(.7, .1, "Grass")), at)


def red_stem(c):
    """Stop 4, last part: strong red tubes, made for a bird."""
    m = P.Mesh()
    m.tube([(0, 0, -.16), (0, .004, .06), (.004, 0, .30)], .006, .004, col("#6D8F3E"), col("#5FA83A"), 7)
    for k in range(9):
        a, z = k * 2.4, .10 + .022 * k
        d = Vector((math.cos(a), math.sin(a), .25)).normalized()
        b = Vector((0, 0, z))
        m.tube([b + d * .006, b + d * .045, b + d * .078], .0085, .0125, col("#B80F22"), col("#F0352C"), 9)
        for j in range(5):
            q = TAU * j / 5
            s = d.cross(Z).normalized()
            w = d.cross(s)
            m.ball(b + d * .083 + (s * math.cos(q) + w * math.sin(q)) * .012, .0068, col("#FF4A3A"), 6)
        m.tube([b + d * .06, b + d * .105], .0016, .0012, col("#FFD84A"), seg=4)
    return m.obj("RedStem_", c, P.painted(.5, 0, "Part"))


def yellow_stem(c):
    """Stop 4, last part: mustard, small and sweet, made for bees."""
    m = P.Mesh()
    m.tube([(0, 0, -.16), (0, .004, .06), (.004, 0, .27)], .005, .003, col("#6DA83E"), col("#8CC048"), 7)
    for k in range(22):
        a, t = k * 2.4, k / 22
        d = Vector((math.cos(a), math.sin(a), .55)).normalized()
        b, r = Vector((.003, 0, .14 + .13 * t)), .058 - .040 * t
        e = b + d * r
        m.tube([b, e], .0014, .0011, col("#8CC048"), seg=3)
        s = d.cross(Z).normalized()
        w = d.cross(s)
        for j in range(4):
            q = TAU * j / 4 + a
            m.ball(e + (s * math.cos(q) + w * math.sin(q)) * .0085 + d * .003, .0072, col("#FFD21F"), 6, (1, 1, .6), col("#FFB80A"))
        m.ball(e + d * .004, .0035, col("#B8C23A"), 5)
    return m.obj("YellowStem_", c, P.painted(.5, 0, "Part"))


# --------------------------------------------------------------------------- the export
def export(g):
    scene, C = bpy.context.scene, g.C
    here = g.C["Props"]
    A = {}

    def finer(coarse, few):
        P.COARSE, P.FEW = coarse, few

    finer(.5, .6)
    papaya(g, here, (-5.6, 10.6, 0))
    A["papaya"] = Vector((-5.6, 10.6, 1.9))
    grass_flower(g, here, (4.72, 7.30, 0))
    A["grass"] = Vector((4.74, 7.30, .88))
    # a marigold in a pot between the two bushes, for the third trip
    q = Vector((-3.50, 7.14, 0))
    xs.cyl("Stool", .13, .64, q + Z * .32, here, g.M["wood"])
    g.pot(here, q + Z * .64, .8)
    P.Mesh().tube([q + Z * .76, q + Vector((.005, 0, .84)), q + Vector((0, -.01, .93))], .005, .004, col("#4E8F35"), seg=6).obj("PotStem", here, g.M["leaf"])
    finer(.4, .5)
    g.inst("PotMarigold", P.marigold(3, "#FF8A00", "#FFB81F").data("PotMarigold", P.painted(.7, .15, "MariPetal")), here, q + Vector((0, -.012, .945)), (-.05, -.4, 1), 1.5)
    A["potMarigold"] = q + Vector((0, -.03, .985))
    finer(.5, .5)
    T = Vector((g.TABLE.x - .12, g.TABLE.y - .02, .82))
    xs.cyl("Stand", .15, .03, T + Z * .015, here, g.M["wood"])
    pots = {}
    for sx, name in ((-.68, "potWithout"), (.50, "potWith")):
        q = Vector((g.TABLE.x + sx, g.TABLE.y - .10, .82))
        g.pot(here, q)
        xs.cyl("PotSoil", .078, .01, q + Z * .142, here, xs.mat("soil"))
        P.Mesh().tube(P.bezier(q + Z * .14, q + Vector((0, 0, .24)), q + Vector((0, -.03, .30)), 5), .006, .0055, col("#7DB53C"), seg=6).obj("PotStem", here, g.M["leaf"])
        g.inst("PotLeaf", g.LEAVES[1], here, q + Vector((-.05 if sx < 0 else .07, .05, .26)), (-.3 if sx < 0 else .4, -.4, .8), .62, 1.2)
        A[name] = pots[name] = q + Vector((0, -.03, .30))
    W = Vector((g.TABLE.x + .80, g.TABLE.y - .22, 1.03))
    A["wheel"] = W
    g.rod("DayWheel_Post", (W.x, W.y + .02, .82), (W.x, W.y + .02, 1.0), .014, here, g.M["steel"])

    for name in ("Land", "Plants"):
        g.ROOT.children.link(C[name])
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    still, ground, spent = Sheet(), None, {}
    for k in ("Land", "Far", "Plants", "Props"):
        for o in list(C[k].all_objects):
            if o.type not in ("MESH", "CURVE"):
                continue
            if o.name == "Ground_Near":
                ground = o
                continue
            was = still.triangles_now
            still.take(o, dg, g.SUN)
            kind = o.name.rstrip("0123456789.")
            spent[kind] = spent.get(kind, 0) + still.triangles_now - was
    print("EXPORT cost", sorted(spent.items(), key=lambda x: -x[1])[:22], flush=True)
    still.cut(.75, lambda p: -8 < p.x < 9.5 and p.y < 19 and p.z < 6)
    print("STILL triangles", still.triangles, "vertices", len(still.v), flush=True)
    if "--count" in g.ARGS:
        return

    # ------------------------------------------------ light, baked by Cycles
    def surface(name, glow):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        b.inputs["Roughness"].default_value = .9
        b.inputs["Specular IOR Level"].default_value = 0
        a = nt.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Col"
        nt.links.new(a.outputs[0], b.inputs["Base Color"])
        if glow:
            t, x = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
            x.inputs[0].default_value = glow
            nt.links.new(a.outputs[0], t.inputs["Color"])
            nt.links.new(b.outputs[0], x.inputs[1])
            nt.links.new(t.outputs[0], x.inputs[2])
            nt.links.new(x.outputs[0], out.inputs[0])
        return m
    me = still.mesh("Garden", [surface("Solid", 0), surface("Thin", .22)])
    lit = me.color_attributes.new("Lit", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = lit
    garden = bpy.data.objects.new("Garden", me)
    scene.collection.objects.link(garden)
    gm = ground.data.copy()
    if gm.polygons[0].normal.z < 0:
        gm.flip_normals()
    gm.materials.clear()
    gm.materials.append(surface("Earth", 0))
    earth = bpy.data.objects.new("Ground", gm)
    scene.collection.objects.link(earth)
    uv = gm.uv_layers.new(name="UVMap")
    for loop in gm.loops:
        p = gm.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((p.x + 9) / 19, (p.y + 5) / 19)
    size = 2048
    image = bpy.data.images.new("GroundLight", size, size, float_buffer=True)
    nt = gm.materials[0].node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.nodes.active = tex
    g.ROOT.hide_render = True
    for o in list(g.ROOT.all_objects):
        if o.type != "LIGHT":
            o.hide_render = True
    g.ROOT.hide_render = False
    xs.render_settings(samples=192, exposure=.06)
    bk = scene.render.bake
    for k in ("direct", "indirect", "color", "diffuse", "transmission"):
        setattr(bk, "use_pass_" + k, True)
    bk.use_pass_glossy, bk.use_pass_emit, bk.margin = False, False, 4
    for o in scene.objects:
        if o.type == "LIGHT":
            print("EXPORT light", o.name, o.hide_render, o.visible_get(), o.data.energy, flush=True)
    if "--stop" in g.ARGS:  # to look into the light by hand
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(g.OUT, "bake.blend"))
        return
    for o, target in ((garden, "VERTEX_COLORS"), (earth, "IMAGE_TEXTURES")):
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bk.target = target
        scene.cycles.samples = 192 if o is garden else 96
        bpy.ops.object.bake(type="COMBINED")
        print("BAKED", o.name, flush=True)

    os.makedirs(g.OUT, exist_ok=True)
    raw = np.empty(len(me.vertices) * 4, np.float32)
    me.color_attributes["Lit"].data.foreach_get("color", raw)
    seen = as_seen(still.fill_dark(raw.reshape(-1, 4)[:, :3].copy()), os.path.join(g.OUT, "seen.png"))
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.quality, s.color_depth = "JPEG", "RGB", 90, "8"
    jpg = os.path.join(g.OUT, "ground.jpg")
    image.save_render(jpg)

    # ------------------------------------------------ pieces the camera can leave out
    baked = bpy.data.materials.new("Baked")
    baked.use_nodes = True
    vc = baked.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    baked.node_tree.links.new(vc.outputs[0], next(n for n in baked.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    made = []

    def piece(name, sheet):
        if name in bpy.data.objects:  # the pieces it was made from may carry its name
            bpy.data.objects[name].name = "Source_" + name
        o = bpy.data.objects.new(name, sheet.mesh(name, [baked]))
        assert o.name == name, o.name
        o.data.color_attributes.active_color = o.data.color_attributes["Col"]
        scene.collection.objects.link(o)
        made.append(o)
        print("EXPORT", name, sheet.triangles, flush=True)

    def region(p):
        if (p - Vector((.5, 5, 0))).length > 12.5 or p.y > 12.6:
            return "Garden_Far"
        for name, bed in (("Open", g.OPEN), ("Net", g.NET)):  # the app shows finer copies of these two beds when the child is near
            if abs(p.x - bed.x) < g.BED[0] / 2 + .21 and abs(p.y - bed.y) < g.BED[1] / 2 + .24 and .012 < p.z < .95:
                return "Garden_Bed" + name
        return "Garden_" + ("West" if p.x < -.2 else "Middle" if p.x < 3.7 else "East")
    parts = {}
    for f, sm, spray in zip(still.f, still.smooth, still.spray):
        if spray:  # these leaves give their shade to the picture; the app draws finer ones (lib/pollen/foliage.ts)
            continue
        ctr = sum((still.v[i] for i in f), Vector()) / len(f)
        s, where = parts.setdefault(region(ctr), (Sheet(), {}))
        face = []
        for i in f:
            if i not in where:
                where[i] = len(s.v)
                s.v.append(still.v[i])
                s.c.append(seen[i])
            face.append(where[i])
        s.f.append(face)
        s.smooth.append(sm)
    for name, (s, _w) in sorted(parts.items()):
        piece(name, s)

    # ------------------------------------------------ what the app moves, each about its own middle
    N = xs.collection("Movers")

    def mover(name, objs, frame=None):
        bpy.context.view_layer.update()
        d, s = bpy.context.evaluated_depsgraph_get(), Sheet()
        for o in objs:
            s.take(o, d, None, frame)
        piece(name, s)

    def tagged(root, *tags):
        bpy.context.view_layer.update()
        return [o for o in root.children_recursive if o.type in ("MESH", "CURVE") and any(t in o.name for t in tags)]

    finer(.55, .6)  # five times life size, close to the eye
    r, parts2 = P.hibiscus(N, "Big", cut=True, detail=1.4, seed=3)
    g.place(r, g.BIG, (.10, .10, 1), 5.0)
    bpy.context.view_layer.update()
    for k, v in parts2.items():
        A["big_" + k] = r.matrix_world @ v
    b = g.BIG
    extra = [xs.cyl("BigPlinth", .24, .2, (b.x, b.y, .10), N, g.M["wood"], seg=48)]
    g.pot(N, (b.x, b.y, .20), 1.9)
    extra += [o for o in N.objects if o.name.startswith("Pot")]
    # The stalk from the pot runs into the very end of the flower's own, so that no break shows.
    ends = [o.matrix_world @ v.co for o in tagged(r, "_Cup") for v in o.data.vertices]
    low = min(p.z for p in ends)
    end = [p for p in ends if p.z < low + .012]
    end = sum(end, Vector()) / len(end)
    print("EXPORT big stalk meets", [round(x, 3) for x in end], "pot", [round(x, 3) for x in b])
    extra.append(P.Mesh().tube(P.bezier((b.x, b.y, .44), (end.x, end.y, (.44 + end.z) / 2), end + Z * .02, 6), .015, .0135, col("#3F8F2E"), seg=10).obj("BigStalk", N, g.M["leaf"]))
    mover("Big_Petals", tagged(r, "_Petals"))
    mover("Big_Anthers", tagged(r, "_Anthers", "_Column"))
    mover("Big_Stigma", tagged(r, "_Stigma"))
    mover("Big_Ovary", tagged(r, "_Ovary", "_Ovules"))
    mover("Big_Stand", tagged(r, "_Cup") + extra)

    finer(.6, .5)
    r, parts2 = P.pumpkin_flower(N, "Cut", True, True, seed=2)
    g.place(r, T + Z * .42, (0, -.04, 1), 4.6)
    bpy.context.view_layer.update()
    G = {k: r.matrix_world @ v for k, v in parts2.items()}
    A.update(cut_stigma=G["stigma"], cut_ovary=G["ovary"])
    goal = G["ovule110"]
    tip = G["stigma"] + Vector((.045, -.045, -.005))
    sx_, top_, ov_ = G["stigma"].x, G["stigma"].z, G["ovary"].z
    tube = [tip + Vector((-.006, -.012, -.012)), Vector((sx_ + .022, T.y - .052, top_ - .045)), Vector((sx_ + .008, T.y - .040, top_ - .085)), Vector((sx_ + .003, T.y - .036, top_ - .125)),
            Vector((sx_ + .004, T.y - .020, ov_ + .080)), Vector((sx_ + .006, T.y - .016, ov_ + .055)), goal + Vector((-.010, -.010, .022)), goal + Vector((0, -.010, .006))]
    mover("Cut_Petals", tagged(r, "_Petals"))
    mover("Cut_Stigma", tagged(r, "_Stigma"))
    mover("Cut_Ovary", tagged(r, "_Ovary"))
    mover("Cut_Ovules", tagged(r, "_Ovules"))
    mover("Cut_Green", tagged(r, "_Green"))

    mover("NetFlowers", [o for o in C["Rig"].all_objects if o.type == "MESH" and o.name.startswith(("Female", "FlowerStalk"))])
    finer(.42, .3)
    lf = P.pumpkin_leaf(.165, 1, 2).obj("Leafy", N, g.M["leaf"])
    g.place(lf, (0, -.10, .24), (0, -.45, 1), 1.12, -1.57)
    stalk = P.Mesh().tube(P.bezier((0, 0, 0), (0, -.02, .16), (0, -.10, .24), 6), .0058, .004, col("#6DAE3E"), col("#9CCB58"), 6).obj("LeafyStalk", N, g.M["leaf"])
    mover("Leaf", [lf, stalk])
    mover("Pumpkin", P.pumpkin(N, "Fruit", .2, 1.0).children)
    mover("YoungPumpkin", P.pumpkin(N, "Young", .072, .55).children)
    r, _p = P.pumpkin_flower(N, "Small", True, seed=5)
    mover("FemaleFlower", tagged(r, "_"))
    w = P.Mesh()
    w.ball((0, 0, 0), .017, col("#D9B23A"), 16, (1, 1, 1.15), col("#B07A22"))
    for k in range(5):
        a = TAU * k / 5
        w.grid(lambda u, v, a=a: ((math.cos(a) * (.008 + .010 * u) + .007 * (v - .5) * math.sin(a), math.sin(a) * (.008 + .010 * u), -.014 - .045 * u + .004 * math.sin(v * 9 + a)), mix(col("#C98A1E"), col("#8A5A1E"), u)), 6, 4)
    mover("DryFlower", [w.obj("Dry", N, P.painted(.9, .1, "Dry"))])

    finer(1, 1)
    n0 = set(N.objects)
    g.brush(N, (0, 0, 0), (0, 0, 1))
    hair = [o for o in N.objects if o not in n0 and o.type == "MESH"]
    mover("Brush", [o for o in hair if "Pollen" not in o.name])
    finer(.6, .6)
    n0 = set(N.objects)
    g.brush(N, (0, 0, 0), (0, 0, 1))
    mover("Brush_Pollen", [o for o in N.objects if o not in n0 and "Pollen" in o.name])

    dial = [xs.cyl("Dial", .13, .022, (0, 0, 0), N, g.M["blue"], rot=(90, 0, 0), seg=48), xs.torus("DialRim", .13, .010, (0, 0, 0), N, g.M["white"], rot=(90, 0, 0))]
    for k in range(8):
        a = TAU * k / 8
        dial.append(xs.sphere("DialKnob", .016 if k == 2 else .012, (math.cos(a) * .10, -.014, math.sin(a) * .10), N, g.M["arrow"] if k == 2 else g.M["white"], sub=0, seg=8))
    mover("DayWheel", dial)
    mover("RedStem", [red_stem(N)])
    mover("YellowStem", [yellow_stem(N)])

    finer(.5, .3)
    r = P.bee(N, flap=0)
    mover("Bee_Body", tagged(r, "_Body", "_Hair"))
    mover("Bee_Pollen", tagged(r, "_Pollen"))
    wings = tagged(r, "_Wing")
    hinge = {s: Matrix.Translation((0, s * .0011, .00175)) for s in (-1, 1)}
    for s, side in ((1, "Left"), (-1, "Right")):
        mover("Bee_Wing" + side, [o for o in wings if o.matrix_world.translation.y * s > 0], hinge[s])
    finer(.62, .6)
    r = P.butterfly(N, open_deg=0)
    mover("Butterfly_Body", tagged(r, "_Body"))
    for s, side in ((1, "Left"), (-1, "Right")):
        mover("Butterfly_Wing" + side, [o for o in tagged(r, "_Fore", "_Hind") if o.matrix_world.translation.y * s > 0], Matrix.Translation((0, s * .0012, .0018)))
    finer(.5, .7)
    r = P.sunbird(N)
    mover("Sunbird", tagged(r, "_Body", "_Beak", "_Feathers"))
    mover("Sunbird_Pollen", tagged(r, "_Pollen"))

    # ------------------------------------------------ places
    A.update(net=g.NET, open=g.OPEN, bee=g.MALE["centre"], male=g.MALE["centre"], female=g.PAIR["centre"], femaleBelow=g.PAIR["ovary"], maleBelow=g.MALE["stem"],
             butterfly=g.BFLY, redA=g.RB[0]["stigma"], redB=g.RB[2]["stigma"], pink=g.PB[0]["stigma"], bird=g.RB[2]["at"], big=g.BIG, table=T)
    for i, f in enumerate(g.FEM):
        A[f"dab{i + 1}"] = f["centre"]
        A[f"dab{i + 1}Below"] = f["ovary"]
    for i in (1, 2, 3, 4):
        for k in ("tassel", "silk", "cob"):
            A[f"{k}{i}"] = g.CORN[i][k]
    A["stalk"] = Vector((g.CORN[1]["tassel"].x, g.CORN[1]["tassel"].y, 1.25))
    A["sock"] = Vector((g.MAIZE.x - 1.62, g.MAIZE.y - 1.15, 2.28))
    for i, (x, y, r_) in enumerate(g.PUMP):
        A[f"pumpkin{i + 1}"] = Vector((x, y, .1 + r_ * .7))
    # how each visitor stands on its flower, as in the approved pictures
    fz = P.turn((.10, -.72, .69)).to_3x3() @ Z
    d = Vector((-.82, .12, .18))
    d = (d - fz * d.dot(fz)).normalized()
    stand = {"bee": (g.MALE["centre"] + fz * .0152 + Vector((.006, 0, 0)), Matrix((d, fz.cross(d), fz)).transposed(), 1.55)}
    f = Vector((-.50, .62, .16)).normalized()
    y = Z.cross(f).normalized()
    stand["butterfly"] = (g.BFLY + Vector((.006, 0, .043)), Matrix((f, y, f.cross(y))).transposed(), 1.0)
    ax = g.SB_AX.normalized()
    target = g.RB[2]["at"] + ax * .020 + Vector((.016, -.012, -.020))
    bx = Vector((-.95, .28, .06)).normalized()
    by = Z.cross(bx).normalized()
    rot = Matrix((bx, by, bx.cross(by))).transposed()
    stand["bird"] = (target - rot @ Vector((.0595, 0, .0345)), rot, 1.0)
    turn = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))  # Blender's directions to the app's
    out = {"places": {k: app(v) for k, v in sorted(A.items())},
           "trees": [[[*app(o.matrix_world @ Vector(p)), round(r * s, 3)] for p, r in blobs] for o, blobs, s in g.TREES],
           "bushes": [{"at": app(c), "wide": wide, "high": high} for c, wide, high in ((g.RED, .82, 1.62), (g.PINK, .78, 1.42))], "tube": [app(p) for p in tube],
           "lifted": {"tip": app(tip), "ovule": app(goal + Vector((0, -.012, 0)))}, "visitors": {}}
    for k, (p, m, s) in stand.items():
        q = (turn @ m @ turn.transposed()).to_quaternion()
        out["visitors"][k] = {"at": app(p), "turn": [round(v, 5) for v in (q.x, q.y, q.z, q.w)], "size": s}
    with open(os.path.join(g.OUT, "gardenAnchors.json"), "w", newline="\n") as file:
        json.dump(out, file, indent=1)
        file.write("\n")

    # ------------------------------------------------ the ground keeps its light in a picture
    tm = bpy.data.materials.new("GroundPicture")
    tm.use_nodes = True
    node = tm.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(jpg)
    tm.node_tree.links.new(node.outputs[0], next(n for n in tm.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    P.COARSE = 1
    m = P.Mesh()
    m.grid(lambda u, v: ((-9 + 19 * u, -5 + 19 * v, g.height(-9 + 19 * u, -5 + 19 * v)), (1, 1, 1, 1)), 44, 44)
    bpy.data.objects.remove(earth)
    gm = m.data("Ground", tm)
    gm.color_attributes.remove(gm.color_attributes[0])
    uv = gm.uv_layers.new(name="UVMap")
    for loop in gm.loops:
        p = gm.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((p.x + 9) / 19, (p.y + 5) / 19)
    earth = bpy.data.objects.new("Ground", gm)
    scene.collection.objects.link(earth)
    made.append(earth)
    print("EXPORT Ground", sum(len(p.vertices) - 2 for p in gm.polygons), flush=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in made:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(g.OUT, "pollination-garden.glb"), export_format="GLB", use_selection=True, export_yup=True,
                              export_normals=False, export_texcoords=True, export_apply=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_active_vertex_color_when_no_material=True, export_materials="EXPORT", export_image_format="JPEG", export_cameras=False, export_lights=False)
    print("KIT DONE", flush=True)
