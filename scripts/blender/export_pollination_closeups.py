"""Close-up copies of what the child looks at in the kitchen garden: simple shapes whose fine detail is in one shared picture.

Used by build_pollination_garden.py --kit --closeups, never run by itself. Everything stands exactly where the simple garden
has it, so the app can swap one for the other. Writes <out>/close-ups.glb, and <out>/close-ups-paint.glb for
scripts/make-pollination-closeups.mjs, which paints the picture.

COLOR_0 is a tint. Its alpha says how the surface takes light: below .5 it is solid and alpha * 2 is the roughness; from .5
on it is thin, and (alpha - .5) * 2 is how much light comes through.
"""
import math
import os
import random
from collections import defaultdict

import bpy
import export_pollination_kit as kit
import pollination_plants as P
import xrs_style as xs
from mathutils import Matrix, Vector

Z, TAU = Vector((0, 0, 1)), math.tau
# The shared picture: left, top, width, height, as shares of it. The same numbers are in scripts/make-pollination-closeups.mjs.
ATLAS = {"soil": (0, 0, .5, .5), "leaf": (0, .5, .5, .5), "pumpkin": (.5, 0, .25, .5), "petal": (.75, 0, .25, .5), "red": (.5, .5, .25, .5), "brick": (.75, .5, .25, .125), "white": (.75, .75, .25, .25)}
EDGE = 5 / 2048  # kept free inside each part, so that small copies of the picture do not mix the parts
NOW = {"detail": None, "map": True}


def spot(part, u=.5, v=.5):
    x, y, w, h = ATLAS[part]
    return x + EDGE + (w - 2 * EDGE) * u, y + EDGE + (h - 2 * EDGE) * v


def prepare():
    """Every surface remembers where its points are on the picture, and gets its own share of pieces."""
    M = P.Mesh
    init, plain, coarse, ball, tube, data = M.__init__, M._grid, M.grid, M.ball, M.tube, M.data

    def new(self):
        init(self)
        self.uv = {}

    def grid(self, fn, nu, nv, wrap=False):
        d = NOW["detail"]
        if fn.__name__ == "soil":
            nu, nv = round(nu * 1.4), round(nv * 1.4)
        elif d is None:
            return coarse(self, fn, nu, nv, wrap)
        else:
            nu, nv = min(nu, max(3, round(nu * d))), min(nv, max(5 if wrap else 2, round(nv * d)))
        k = len(self.v)
        plain(self, fn, nu, nv, False)  # a closed round has its seam twice, so the picture can end there
        if NOW["map"]:
            for i in range(nu + 1):
                for j in range(nv + 1):
                    self.uv[k + i * (nv + 1) + j] = (i / nu, j / nv)
        return self

    def dot(self, *a, **k):
        was, NOW["map"] = NOW["map"], False
        ball(self, *a, **k)
        NOW["map"] = was
        return self

    def rod(self, *a, **k):
        was, P.COARSE = P.COARSE, .5
        tube(self, *a, **k)
        P.COARSE = was
        return self

    def keep(self, name, material, flat=False):
        me = data(self, name, material, flat)
        at = me.attributes.new("Spot", "FLOAT_VECTOR", "POINT")
        at.data.foreach_set("vector", [x for i in range(len(self.v)) for x in (*self.uv.get(i, (-1, -1)), 0)])
        return me
    M.__init__, M.grid, M.ball, M.tube, M.data = new, grid, dot, rod, keep
    for name, d in (("pumpkin", .76), ("pumpkin_leaf", .38), ("pumpkin_flower", .42), ("hibiscus", .62)):
        def fine(*a, _f=getattr(P, name), _d=d, **k):
            was, NOW["detail"] = NOW["detail"], NOW.get("own", _d)
            out = _f(*a, **k)
            NOW["detail"] = was
            return out
        setattr(P, name, fine)


class Sheet:
    def __init__(self):
        self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []

    def add(self, points, normals, uvs, colours, faces):
        k = len(self.v)
        self.v += points
        self.n += normals
        self.uv += uvs
        self.c += colours
        self.f += [tuple(i + k for i in f) for f in faces]

    def take(self, o, g, tint=(1, 1, 1), paint=False, own=False):
        me, mw = o.data, Matrix() if own else o.matrix_world.copy()
        name = o.name.removeprefix("Source_")
        n3 = mw.to_3x3().inverted_safe().transposed()
        up = (g.SUN + Z * .6).normalized()
        over = set()
        for faces, closed, inside_out in kit.pieces_of(o.data.name, me):
            if inside_out if closed else sum((n3 @ me.polygons[i].normal).dot(up) * me.polygons[i].area for i in faces) < 0:
                over.update(faces)
        key = [tuple(round(x, 5) for x in v.co) for v in me.vertices]
        total, faces = defaultdict(Vector), []
        for p in me.polygons:
            face = tuple(p.vertices)[::-1] if p.index in over else tuple(p.vertices)
            faces.append(face)
            for i in face:
                total[key[i]] += p.normal * (-p.area if p.index in over else p.area)
        plain, _thin = kit.paint_of(me.materials[0] if me.materials else None)
        layer = me.color_attributes.get("Col")
        where = me.attributes.get("Spot")
        petals, skin, leaf, soil = "_Petals" in name, "_Skin" in name, name.startswith(("PumpkinLeaf", "Leafy")) and "Stalk" not in name, "_Soil" in name
        points, normals, uvs, colours = [], [], [], []
        for i, v in enumerate(me.vertices):
            c = Vector(layer.data[i].color[:3]) if layer else plain
            u, w = where.data[i].vector[:2] if where else (-1, -1)
            part, alpha = "white", .30
            if leaf:
                part, u, w, alpha = "leaf", v.co.x / .42 + .5, -v.co.y / .42 + .5, .98
            elif petals and u >= 0:
                part, alpha = ("red", .78) if name.startswith("Big") else ("petal", .92)
            elif skin and u >= 0 and not name.startswith("Young"):
                part, alpha = "pumpkin", .19
            elif soil:
                part, u, w, alpha = "soil", (u if u >= 0 else 0), 1 - w, .5 * .98
            elif skin:
                alpha = .42
            elif "Anthers" in name or "Pollen" in name:
                alpha = .42
            elif "Stalk" in name or "Vine" in name or "Green" in name:
                alpha = .70
            if part != "white" and not paint:
                c = Vector(tint)
            points.append(mw @ v.co)
            normals.append((n3 @ total[key[i]]).normalized() if total[key[i]].length > 0 else Z.copy())
            uvs.append(spot(part, u, w) if part != "white" else spot("white"))
            colours.append((*c, alpha))
        self.add(points, normals, uvs, colours, faces)

    def brick(self, mw, tint):
        """Twelve triangles. The normals lean out at the corners, which looks like a rounded edge."""
        half = Vector((.1125, .0525, .0425))
        for axis in range(3):
            a, b = [(1, 2), (0, 2), (0, 1)][axis]
            for s in (-1, 1):
                points, normals, uvs = [], [], []
                for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    q = Vector((0, 0, 0))
                    q[axis], q[a], q[b] = s, x, y
                    n = Vector((0, 0, 0))
                    n[axis], n[a], n[b] = s, x * .28, y * .28
                    points.append(mw @ Vector((q.x * half.x, q.y * half.y, q.z * half.z)))
                    normals.append((mw.to_3x3() @ n).normalized())
                    uvs.append(spot("brick", (x + 1) / 2, (1 - y) / 2))
                out = (points[1] - points[0]).cross(points[2] - points[0]).dot(normals[0]) > 0
                self.add(points, normals, uvs, [(*tint, .45)] * 4, [(0, 1, 2, 3) if out else (3, 2, 1, 0)])

    def tuft(self, at, turn, size, rnd):
        for i in range(6):
            a, lean, h, w = turn + i * 2.4, rnd.uniform(.02, .08), rnd.uniform(.07, .16) * size, .0046
            d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            low, mid, top = at + d * .02, at + d * (.02 + lean * .3) + Z * h * .55, at + d * (.02 + lean) + Z * h
            dry = .35 if rnd.random() > .86 else 0
            tone = [Vector((.040 + .30 * dry, .105 + .10 * dry, .012)) * k for k in (1.0, 1.7, 2.7)]
            n = (Z + d * .35).normalized()
            self.add([low - s * w, low + s * w, mid + s * w * .8, mid - s * w * .8, top], [n] * 5, [spot("white")] * 5, [(*tone[0], .72)] * 2 + [(*tone[1], .72)] * 2 + [(*tone[2], .72)], [(0, 1, 2, 3), (3, 2, 4)])

    def object(self, name, c, material):
        if name in bpy.data.objects:
            bpy.data.objects[name].name = "Source_" + name
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        a = me.color_attributes.new("Tint", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", [x for q in self.c for x in q])
        me.color_attributes.active_color = a
        uv = me.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", [x for loop in me.loops for x in (self.uv[loop.vertex_index][0], 1 - self.uv[loop.vertex_index][1])])
        me.materials.append(material)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.normals_split_custom_set_from_vertices([tuple(n) for n in self.n])
        o = bpy.data.objects.new(name, me)
        assert o.name == name, o.name
        c.objects.link(o)
        print("EXPORT", name, sum(len(f) - 2 for f in self.f), "points", len(self.v), flush=True)
        return o


def export(g):
    C = g.C
    g.ROOT.children.link(C["Plants"])
    N, out = xs.collection("CloseUps"), xs.collection("CloseUpsOut")
    bpy.context.view_layer.update()
    material = bpy.data.materials.new("CloseUp")
    made, rnd = [], random.Random(41)
    shade = lambda: (rnd.uniform(.78, 1), rnd.uniform(.86, 1), rnd.uniform(.6, 1))
    clay = lambda: (rnd.uniform(.66, 1),) * 3
    w, d = g.BED
    for name, ctr in (("Close_Open", g.OPEN), ("Close_Net", g.NET)):
        s = Sheet()
        near = lambda p: abs(p.x - ctr.x) < w / 2 + .3 and abs(p.y - ctr.y) < d / 2 + .3
        for o in list(C["Plants"].all_objects):
            if o.type != "MESH" or "Hibiscus" in o.name or "Bush" in o.name or "Mari" in o.name:
                continue
            middle = o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8)
            if not near(middle):
                continue
            if o.name.startswith("Brick"):
                s.brick(o.matrix_world, clay())
            elif o.name.startswith(("PumpkinLeaf", "LeafStalk", "Vine", "Male", "Female", "FlowerStalk", "Pumpkin", "NetBed", "OpenBed")):
                s.take(o, g, shade() if o.name.startswith("PumpkinLeaf") else (1, 1, 1))
        for _ in range(520):
            x, y = ctr.x + rnd.uniform(-1, 1) * (w / 2 + .62), ctr.y + rnd.uniform(-1, 1) * (d / 2 + .75)
            if (abs(x - ctr.x) < w / 2 + .08 and abs(y - ctr.y) < d / 2 + .08) or not g.grassy(x, y):
                continue
            s.tuft(Vector((x, y, 0)), rnd.uniform(0, TAU), rnd.uniform(.5, 1.1), rnd)
        made.append(s.object(name, out, material))
    s = Sheet()
    for o in C["Rig"].all_objects:
        if o.type == "MESH" and o.name.startswith(("Female", "FlowerStalk")):
            s.take(o, g)
    made.append(s.object("Close_NetFlowers", out, material))

    # ---- what the app moves, about the same middles as in the simple garden
    def children(root, *tags):
        bpy.context.view_layer.update()
        return [o for o in root.children_recursive if o.type == "MESH" and any(t in o.name for t in tags)]

    def mover(name, objs):
        bpy.context.view_layer.update()
        s = Sheet()
        for o in objs:
            s.take(o, g)
        made.append(s.object(name, out, material))
    P.FEW, NOW["own"] = .6, .8  # as many anthers as in the simple flower, so that they stand in the same places
    red, _p = P.hibiscus(N, "Big", cut=True, detail=1.4, seed=3)
    g.place(red, g.BIG, (.10, .10, 1), 5.0)
    mover("Big_Petals", children(red, "_Petals"))
    mover("Big_Anthers", children(red, "_Anthers", "_Column"))
    mover("Big_Stigma", children(red, "_Stigma"))
    P.FEW = .5
    T = Vector((g.TABLE.x - .12, g.TABLE.y - .02, .82))
    NOW["own"] = 1
    r, _p = P.pumpkin_flower(N, "Cut", True, True, seed=2)
    g.place(r, T + Z * .42, (0, -.04, 1), 4.6)
    mover("Cut_Petals", children(r, "_Petals"))
    mover("Cut_Stigma", children(r, "_Stigma"))
    P.FEW = .25
    NOW["own"] = .6
    small, _p = P.pumpkin_flower(N, "Small", True, seed=5)
    mover("FemaleFlower", children(small, "_"))
    del NOW["own"]
    NOW["own"] = .8  # these are shown very large
    leaf = P.pumpkin_leaf(.165, 1, 2).obj("Leafy", N, g.M["leaf"])
    g.place(leaf, (0, -.10, .24), (0, -.45, 1), 1.12, -1.57)
    stalk = P.Mesh().tube(P.bezier((0, 0, 0), (0, -.02, .16), (0, -.10, .24), 6), .0058, .004, kit.col("#6DAE3E"), kit.col("#9CCB58"), 6).obj("LeafyStalk", N, g.M["leaf"])
    mover("Leaf", [leaf, stalk])
    del NOW["own"]
    fruit = P.pumpkin(N, "Fruit", .2, 1.0)
    mover("Pumpkin", fruit.children)
    mover("YoungPumpkin", P.pumpkin(N, "Young", .072, .55).children)

    # ---- one of each, in its own size and colours, for painting the picture
    paint = []
    for name, o in (("Paint_Pumpkin", children(fruit, "_Skin")[0]), ("Paint_Petal", children(small, "_Petals")[0]), ("Paint_Red", children(red, "_Petals")[0])):
        s = Sheet()
        s.take(o, g, paint=True, own=True)
        s.f = [f for f in s.f if all(s.uv[i] != spot("white") for i in f)]
        paint.append(s.object(name, out, material))
    os.makedirs(g.OUT, exist_ok=True)
    for file, objects in (("close-ups.glb", made), ("close-ups-paint.glb", paint)):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objects:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(g.OUT, file), export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=True, export_apply=False,
                                  export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_materials="EXPORT", export_cameras=False, export_lights=False)
    print("KIT DONE close-ups", flush=True)
