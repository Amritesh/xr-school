"""Headset-ready copy of the pond for "What Floats, What Sinks?": few shapes, with the morning light painted in by Cycles.

Used by build_float_pond.py --kit, never run by itself. It writes into <out>:
  pond-kit.glb     Near (platform, steps, tables, sand), Ground, Green (lotus, reeds, grass, boat) and the things with a real surface
  near.png         the light on Near          ground.png   the ground from straight above
  things.png       plain colours of the things, things-bumps.png their bumps
  far.png          everything from 18 metres on, as a strip all round (from 9 degrees below the horizon to 42 above)
Near, Ground, Green and far.png hold their own light, so the app draws them unlit. The things are lit by the app.
"""
import math
import os
import random

import bpy
import numpy as np
import pollination_plants as P
import xrs_style as xs
from export_pollination_kit import Sheet, as_seen
from mathutils import Matrix, Vector

FAR = (0, 2, 1.5)          # the middle of the surround picture, at a child's eyes
RADIUS = 18.5              # where the ground stops and the picture begins
LOW, HIGH = -9, 42         # degrees
Z = Vector((0, 0, 1))


def image(name, w, h, data=False, fill=(0, 0, 0, 0)):
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.name = "Non-Color" if data else "Linear Rec.709"
    im.generated_color = fill
    return im


def aim_bake(objs, im):
    """Every material of these objects writes into this picture."""
    for m in {s.material for o in objs for s in o.material_slots if s.material}:
        nt = m.node_tree
        n = nt.nodes.get("BakeTarget") or nt.nodes.new("ShaderNodeTexImage")
        n.name, n.image = "BakeTarget", im
        nt.nodes.active = n


def only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def save(im, path, seen):
    """`seen`: with the same view settings as the approved pictures."""
    s = bpy.context.scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "8"
    if seen:
        im.save_render(path)
    else:
        im.filepath_raw, im.file_format = path, "PNG"
        im.save()


def solid(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m


# --------------------------------------------------------------------------- flat sheets that carry the light of the stones
def sheets(g):
    """(corner, along, up, pixels for each metre): a flat face of something that stands still."""
    stones = [o for o in g.C["Props"].objects if o.name.startswith("Stone")]
    top = [o for o in stones if o.location.z > -.2]
    end = max(o.location.y + o.dimensions.y / 2 for o in top)
    V = Vector
    out = [(V((-4.8, -1.3, 0)), V((9.6, 0, 0)), V((0, end + 1.3, 0)), 205), (V((-4.8, -4.4, 0)), V((9.6, 0, 0)), V((0, 3.1, 0)), 80)]
    for i in range(7):
        y, z = end + i * .36, -.16 * (i + 1)
        out += [(V((-4.8, y, z)), V((9.6, 0, 0)), V((0, .36, 0)), 130), (V((4.8, y, z)), V((-9.6, 0, 0)), V((0, 0, .16)), 50)]

    def box(c, s, dpm, sides=1.0):
        x, y, z = (Vector(c) - Vector(s) / 2)
        w, d, h = s
        out.extend([(V((x, y, z + h)), V((w, 0, 0)), V((0, d, 0)), dpm), (V((x, y, z)), V((w, 0, 0)), V((0, 0, h)), dpm * sides), (V((x + w, y + d, z)), V((-w, 0, 0)), V((0, 0, h)), dpm * .4),
                    (V((x + w, y, z)), V((0, d, 0)), V((0, 0, h)), dpm * sides), (V((x, y + d, z)), V((0, -d, 0)), V((0, 0, h)), dpm * sides)])
    for cx, cy, w, d, dpm in ((.18, 1.62, 2.9, .84, 640), (g.BAL.x, g.BAL.y, 1.5, .84, 520)):
        box((cx, cy, g.TOP - .045), (w, d, .09), dpm, .8)
        for s in (-1, 1):
            box((cx + s * (w / 2 - .26), cy, (g.TOP - .09) / 2), (.26, d - .16, g.TOP - .09), 210)
    for s in (-1, 1):
        box((s * 5.0, 3.75, -.22), (.42, 2.9, .60), 120)
        box((s * 5.0, 3.75, .13), (.52, 3.0, .10), 170)
    out.append((V((g.TANK.x - (g.TW - .032) / 2, g.TANK.y - (g.TD - .032) / 2, g.FLOOR)), V((g.TW - .032, 0, 0)), V((0, g.TD - .032, 0)), 640))
    out.append((V((g.TANK.x - (g.TW - .032) / 2, g.TANK.y - (g.TD - .032) / 2, g.TOP + .012)), V((g.TW - .032, 0, 0)), V((0, 0, g.FLOOR - g.TOP - .012)), 500))
    return out, end


def photograph(g, faces, spot, W, H):
    """One straight picture of each face, all put on one sheet. Much faster than baking, and without noise."""
    sc = bpy.context.scene
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.cycles.samples, sc.cycles.use_adaptive_sampling, sc.cycles.adaptive_threshold = 128, True, .02
    s = sc.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGBA", "8"
    cam = camera("Face", "ORTHO", clip_start=.001, clip_end=.14)
    sheet = np.zeros((H, W, 4), np.float32)
    sheet[:] = (.16, .13, .10, 1)
    for i, (c, a, b, _d) in enumerate(faces):
        px, py, w, h = spot[i]
        x, y = a.normalized(), b.normalized()
        n = x.cross(y)
        cam.matrix_world = Matrix.Translation(c + a / 2 + b / 2 + n * .04) @ Matrix((x, y, n)).transposed().to_4x4()
        cam.data.ortho_scale = max(a.length, b.length * w / h)
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
        sc.render.filepath = os.path.join(g.OUT, "face.png")
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath, check_existing=False)
        im.colorspace_settings.name = "Non-Color"
        one = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(one)
        bpy.data.images.remove(im)
        one = one.reshape(h, w, 4)
        k = one[:, :, 3:]
        one[:, :, :3] = one[:, :, :3] * k + np.array((.16, .13, .10)) * (1 - k)
        # The edge goes on a little, so that no dark line shows from far away.
        x0, y0, e = int(px), int(py), 4
        sheet[y0 - e:y0 + h + e, x0 - e:x0 + w + e, :3] = np.pad(one[:, :, :3], ((e, e), (e, e), (0, 0)), mode="edge")
    sc.render.film_transparent = False
    im = bpy.data.images.new("NearSheet", W, H)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(sheet.ravel())
    save(im, os.path.join(g.OUT, "near.png"), False)


def near(g, shoot, W=4096, H=2048):
    faces, end = sheets(g)
    gap = 8
    order = sorted(range(len(faces)), key=lambda i: -faces[i][2].length * faces[i][3])
    x = y = row = 0
    spot = {}
    for i in order:
        _c, a, b, dpm = faces[i]
        w, h = max(6, round(a.length * dpm)), max(6, round(b.length * dpm))
        if x + w + gap > W:
            x, y, row = 0, y + row, 0
        assert y + h + gap <= H, f"the sheet is full at {i} ({w}x{h})"
        spot[i] = (x + gap / 2, y + gap / 2, w, h)
        x, row = x + w + gap, max(row, h + gap)
    print("EXPORT near sheet used", y + row, "of", H, flush=True)
    me = bpy.data.meshes.new("Near")
    v, f, uv = [], [], []
    for i, (c, a, b, _d) in enumerate(faces):
        k = len(v)
        v += [c, c + a, c + a + b, c + b]
        f.append((k, k + 1, k + 2, k + 3))
        px, py, w, h = spot[i]
        uv += [(px / W, py / H), ((px + w) / W, py / H), ((px + w) / W, (py + h) / H), (px / W, (py + h) / H)]
    me.from_pydata([tuple(p) for p in v], [], f)
    layer = me.uv_layers.new(name="UVMap")
    for loop, q in zip(layer.data, uv):
        loop.uv = q
    o = bpy.data.objects.new("Near", me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(solid("Near"))
    o.hide_render = True
    if shoot:
        photograph(g, faces, spot, W, H)
    print("BAKED near", flush=True)
    return o, end


# --------------------------------------------------------------------------- the ground, from straight above
def ground(g, end):
    def high(x, y):
        h = g.height(x, y)
        if abs(x) < 5.25 and y < end - .35:
            return -.03
        if abs(x) < 5.08 and y < 5.6:  # well under the steps: this sheet is coarse, and would come up through them
            return min(h, -.62 - .48 * max(0, y - end))
        if abs(x) < 5.25 and y < end + .1:
            return -.03
        return h
    m = P.Mesh()
    P.COARSE = 1
    rings, round_ = 44, 120

    def at(u, v):
        r, a = RADIUS * u ** .8, math.tau * v
        x, y = FAR[0] + r * math.cos(a), FAR[1] + r * math.sin(a)
        return (x, y, high(x, y)), (1, 1, 1, 1)
    m.grid(at, rings, round_, wrap=True)
    o = m.obj("GroundLight", g.ROOT, solid("Ground"))
    me = o.data
    while me.color_attributes:
        me.color_attributes.remove(me.color_attributes[0])
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    layer = me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        p = me.vertices[loop.vertex_index].co
        layer.data[loop.index].uv = ((p.x - FAR[0]) / (2 * RADIUS) * .99 + .5, (p.y - FAR[1]) / (2 * RADIUS) * .99 + .5)
    if sum(p.normal.z for p in me.polygons) < 0:
        me.flip_normals()
    o.hide_render = True
    return o


def camera(name, kind, **k):
    d = bpy.data.cameras.new(name)
    d.type, d.clip_end = kind, 900
    for a, b in k.items():
        setattr(d, a, b)
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def picture(path, w, h, samples):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.cycles.samples = samples
    s = sc.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "8"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("RENDERED", os.path.basename(path), flush=True)


# --------------------------------------------------------------------------- things with a real surface
SHEET = 2048


def cells(o, rects):
    """Six faces of a box, each on its own part of the sheet."""
    me = o.data
    layer = me.uv_layers.active or me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        x, y, w, h = rects[p.index % len(rects)]
        n = p.normal
        a = Vector((0, 1, 0)) if abs(n.x) > .5 else Vector((1, 0, 0))
        b = n.cross(a)
        co = [me.vertices[me.loops[i].vertex_index].co for i in p.loop_indices]
        s, t = [c.dot(a) for c in co], [c.dot(b) for c in co]
        for i, c0, c1 in zip(p.loop_indices, s, t):
            layer.data[i].uv = ((x + 4 + (w - 8) * (c0 - min(s)) / (max(s) - min(s))) / SHEET, (y + 4 + (h - 8) * (c1 - min(t)) / (max(t) - min(t))) / SHEET)


def grid_uv(o, nu, nv, rect):
    """P.Mesh.grid with wrap shares its seam, so the seam gets its own corners here."""
    x, y, w, h = rect
    me = o.data
    layer = me.uv_layers.active or me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        got = []
        for i in p.loop_indices:
            k = me.loops[i].vertex_index
            got.append([i, k // nv, k % nv])
        if max(c for _i, _a, c in got) - min(c for _i, _a, c in got) > nv / 2:
            for q in got:
                q[2] += nv if q[2] < nv / 2 else 0
        for i, a, c in got:
            layer.data[i].uv = ((x + 4 + (w - 8) * c / nv) / SHEET, (y + 4 + (h - 8) * a / nu) / SHEET)


def things(g, shoot):
    c = xs.collection("Kit", g.ROOT)
    pairs = []
    P.COARSE = 1
    far_off = Vector((0, 0, 60))  # nothing else is near, and no colour spills over

    def plain(name, size, loc):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.object
        o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        xs.link(o, c)
        o.name, o.location = name, loc
        o.data.materials.append(solid(name))
        return o
    w0 = [(1024 + 256 * (i % 4), 256 * (i // 4), 256, 256) for i in range(6)]
    w1 = [(1024 + 256 * (i % 4), 512 + 256 * (i // 4), 256, 256) for i in range(6)]
    b0 = [(0, 1536, 512, 256), (512, 1536, 512, 256), (0, 1792, 512, 128), (512, 1792, 512, 128), (0, 1920, 512, 128), (512, 1920, 512, 128)]
    size = g.BLOCK
    for i, (name, mat, rects) in enumerate((("WoodBlock", "wood", w0), ("IronBlock", "iron", w1))):
        at = far_off + Vector((i, 0, 0))
        hi = g.block(c, at, mat)
        lo = plain(name, (size,) * 3, at)
        cells(lo, rects)
        pairs.append((lo, [hi], .01))
    at = far_off + Vector((2, 0, 0))
    hi, lo = g.brick(c, at, 0), plain("Brick", (.23, .11, .075), at)
    me = lo.data
    # The two largest faces get the largest places.
    for p, r in zip(sorted(me.polygons, key=lambda p: -p.area), b0):
        p.select = True
    ranks = {p.index: k for k, p in enumerate(sorted(me.polygons, key=lambda p: -p.area))}
    cells(lo, [b0[ranks[i]] for i in range(6)])
    pairs.append((lo, [hi], .01))

    at = far_off + Vector((3, 0, 0))
    root = g.melon(c, at, (-math.radians(62), 0, 0))
    for o in root.children:
        o.name = "MelonSource" + ("_Stalk" if "Stalk" in o.name else "")
    bpy.context.view_layer.update()
    m, R = P.Mesh(), .105

    def skin(u, v):
        t, a = math.pi * u, math.tau * v
        r = R * (1 + .010 * math.cos(9 * a) * math.sin(t))
        return Vector((r * math.sin(t) * math.cos(a), r * math.sin(t) * math.sin(a), 1.10 * r * math.cos(t))), (1, 1, 1, 1)
    m.grid(skin, 26, 45, wrap=True)
    lo = m.obj("Melon", c, solid("Melon"))
    grid_uv(lo, 26, 45, (0, 0, 1024, 768))
    lo.location = at
    pairs.append((lo, [o for o in root.children if "Stalk" not in o.name], .006))

    at = far_off + Vector((6, 0, 0))
    g.log(c, at, 0)
    bpy.context.view_layer.update()
    L, RR = 1.9 * 1.25, .19 * 1.25
    top = [o for o in c.objects if o.name.startswith("Log_Bark")][0]
    ends = [o for o in c.objects if o.name.startswith("Log_End")]
    from mathutils import noise
    m = P.Mesh()

    def bark(u, v):
        x, a = (u - .5) * 1.9, math.tau * v
        r = .19 * (1 + .035 * noise.noise(Vector((x * 1.3, math.cos(a) * 1.4, math.sin(a) * 1.4)))) + .008
        return Vector((x, r * math.cos(a), r * math.sin(a))) * 1.25, (1, 1, 1, 1)
    m.grid(bark, 16, 32, wrap=True)
    lo = m.obj("LogBark", c, solid("LogBark"))
    grid_uv(lo, 16, 32, (0, 768, 1024, 768))
    lo.location = at
    pairs.append((lo, [top], .03))
    for s, rect in ((-1, (1024, 1024, 384, 384)), (1, (1408, 1024, 384, 384))):
        m = P.Mesh()

        def cut(u, v, s=s):
            a = math.tau * v
            r = .19 * (1 + .035 * noise.noise(Vector((s * .95 * 1.3, math.cos(a) * 1.4, math.sin(a) * 1.4)))) + .008
            return Vector((s * .953, r * u * math.cos(a), r * u * math.sin(a))) * 1.25, (1, 1, 1, 1)
        m.grid(cut, 1, 32, wrap=True)
        lo = m.obj("LogEnd" + ("A" if s < 0 else "B"), c, solid("LogEnd"))
        layer = lo.data.uv_layers.active or lo.data.uv_layers.new(name="UVMap")
        for loop in lo.data.loops:
            p = lo.data.vertices[loop.vertex_index].co
            layer.data[loop.index].uv = ((rect[0] + rect[2] * (.5 + p.y * .96 / (2 * RR * 1.1))) / SHEET, (rect[1] + rect[3] * (.5 + p.z * .96 / (2 * RR * 1.1))) / SHEET)
        lo.location = at
        want = [o for o in ends if (sum((v.co.x for v in o.data.vertices)) > 0) == (s > 0)]
        pairs.append((lo, want, .03))

    # A flat piece of clay, for the clay that the app itself presses into shape.
    at = far_off + Vector((9, 0, 0))
    hi = xs.box("ClaySlab", (.5, .5, .02), at, c, g.M["clay"], bev=0)
    bpy.ops.mesh.primitive_plane_add(size=.36, location=at + Z * .01)
    lo = bpy.context.object
    xs.link(lo, c)
    lo.name = "ClayTile"
    lo.data.materials.append(solid("ClayTile"))
    layer = lo.data.uv_layers.active
    for loop in lo.data.loops:
        p = lo.data.vertices[loop.vertex_index].co
        layer.data[loop.index].uv = ((1024 + 512 * (.5 + p.x / .36)) / SHEET, (1536 + 512 * (.5 + p.y / .36)) / SHEET)
    pairs.append((lo, [hi], .01))

    import bmesh
    for high in (h for _o, hs, _e in pairs for h in hs if h.name.startswith("Log_Bark") or h.name.startswith("MelonSource")):
        bm = bmesh.new()
        bm.from_mesh(high.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(high.data)
        bm.free()
    for o, hs, _e in pairs:
        if o.name.startswith("LogEnd"):
            side = -1 if o.name.endswith("A") else 1
            for h in hs:
                if sum(q.normal.x for q in h.data.polygons) * side < 0:
                    h.data.flip_normals()
    for o, _h, _e in pairs:  # always outwards
        bm = bmesh.new()
        bm.from_mesh(o.data)
        if o.name not in ("ClayTile", "LogEndA", "LogEndB"):
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        want = {"LogEndA": -1, "LogEndB": 1}.get(o.name)
        if want and sum(p.normal.x for p in o.data.polygons) * want < 0:
            o.data.flip_normals()
        o.hide_render = True
    for lo, _h, _e in pairs:
        lo["home"] = tuple(lo.location)
    if shoot:
        shoot_things(g, pairs)
    for lo, _h, _e in pairs:
        lo.location = (0, 0, 0)
    return [lo for lo, _h, _e in pairs]


def shoot_things(g, pairs):
    paint, bumps = image("ThingsPaint", SHEET, SHEET), image("ThingsBumps", SHEET, SHEET, True, (.5, .5, 1, 1))
    bk = bpy.context.scene.render.bake
    first = True
    for lo, hi, reach in pairs:
        lo.hide_render = False
        # Metal has no plain colour of its own to give, so for the picture of its paint it is not metal.
        metal = [(n, n.inputs["Metallic"].default_value) for o in hi for s in o.material_slots for n in s.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"]
        for im, kind in ((paint, "DIFFUSE"), (bumps, "NORMAL")):
            aim_bake([lo], im)
            for n, v in metal:
                n.inputs["Metallic"].default_value = 0
            only(*hi, lo)
            bpy.context.scene.cycles.samples = 24
            bk.use_pass_direct = bk.use_pass_indirect = False
            bk.use_pass_color = True
            kw = {"pass_filter": {"COLOR"}} if kind == "DIFFUSE" else {"normal_space": "TANGENT"}
            bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 4, margin=6, use_clear=first, **kw)
        for n, v in metal:
            n.inputs["Metallic"].default_value = v
        first = False
        lo.hide_render = True
        print("BAKED", lo.name, flush=True)
    flat = np.empty(SHEET * SHEET * 4, np.float32)
    paint.pixels.foreach_get(flat)
    px = np.clip(flat.reshape(-1, 4)[:, :3], 0, 1)
    px = np.where(px <= .0031308, px * 12.92, 1.055 * px ** (1 / 2.4) - .055)
    out = bpy.data.images.new("PaintOut", SHEET, SHEET)
    out.colorspace_settings.name = "Non-Color"
    flat.reshape(-1, 4)[:, :3] = px
    flat.reshape(-1, 4)[:, 3] = 1
    out.pixels.foreach_set(flat)
    save(out, os.path.join(g.OUT, "things.png"), False)
    bumps.pixels.foreach_get(flat)
    flat.reshape(-1, 4)[flat.reshape(-1, 4)[:, 3] < .5] = (.5, .5, 1, 1)
    flat.reshape(-1, 4)[:, 3] = 1
    bumps.pixels.foreach_set(flat)
    save(bumps, os.path.join(g.OUT, "things-bumps.png"), False)


# --------------------------------------------------------------------------- plants and the boat: light in their points
def green(g):
    P.COARSE = .42
    before = set(bpy.data.objects)
    g.lotus()
    for a in g.REEDS:
        g.reeds(*a)
    g.boat((-5.0, 9.6, g.WL - .13), .5)
    rnd, m = random.Random(5), P.Mesh()
    n = 0
    while n < 820:
        x, y = rnd.uniform(-16, 16), rnd.uniform(-9, 19.5)
        s = g.shore(x, y)
        if s < 1.07 or math.hypot(x, y - 2) > RADIUS - .6 or (abs(x) < 5.5 and y < 5.7) or rnd.random() < (s - 1.07) * .9:
            continue
        b0 = Vector((x, y, g.height(x, y) - .02))
        size = rnd.uniform(.8, 1.5)
        for _ in range(9):
            a = rnd.uniform(0, math.tau)
            d = Vector((math.cos(a), math.sin(a), 0))
            b = b0 + d * rnd.uniform(0, .07)
            lean, side, h = d * rnd.uniform(.03, .11) * size, Vector((-d.y, d.x, 0)) * .009, rnd.uniform(.09, .21) * size
            k = len(m.v)
            m.v += [b - side, b + side, b + lean * .4 + Z * h * .55 + side * .7, b + lean * .4 + Z * h * .55 - side * .7, b + lean * 1.3 + Z * h]
            m.c += [g.col("#2F7F30")] * 2 + [g.col("#5FA83C")] * 2 + [g.col("#B5E066")]
            m.f += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
        n += 1
    m.obj("Grass", g.C["Props"], g.M["leaf"], flat=False)
    curves = [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]
    for o in curves:
        o.data.resolution_u, o.data.bevel_resolution = 1, 1
    only(*curves)
    bpy.ops.object.convert(target="MESH")
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    s = Sheet()
    made = [o for o in bpy.data.objects if o not in before and o.type in ("MESH", "CURVE")]
    for o in made:
        was = s.triangles_now
        s.take(o, dg, g.SUN)
        if s.triangles_now - was > 1500:
            print("EXPORT cost", o.name, s.triangles_now - was, flush=True)
        o.hide_render = True

    def surface(name, glow):
        mat = solid(name)
        nt = mat.node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        b.inputs["Roughness"].default_value, b.inputs["Specular IOR Level"].default_value = .9, 0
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
        return mat
    me = s.mesh("Green", [surface("Solid", 0), surface("Thin", .22)])
    lit = me.color_attributes.new("Lit", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = lit
    o = bpy.data.objects.new("Green", me)
    bpy.context.scene.collection.objects.link(o)
    bk = bpy.context.scene.render.bake
    bk.use_pass_direct = bk.use_pass_indirect = bk.use_pass_color = True
    only(o)
    bpy.context.scene.cycles.samples = 192
    bk.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="COMBINED", use_selected_to_active=False)
    bk.target = "IMAGE_TEXTURES"
    raw = np.empty(len(me.vertices) * 4, np.float32)
    me.color_attributes["Lit"].data.foreach_get("color", raw)
    seen = as_seen(s.fill_dark(raw.reshape(-1, 4)[:, :3].copy()), os.path.join(g.OUT, "seen.png"))
    s.c = [tuple(c) for c in seen]
    bpy.data.objects.remove(o)
    o = bpy.data.objects.new("Green", s.mesh("GreenLit", [solid("Green")]))
    bpy.context.scene.collection.objects.link(o)
    print("BAKED green", s.triangles, flush=True)
    return o


def marigold(g):
    P.COARSE, P.FEW = .5, .6
    o = P.marigold(2).obj("MarigoldSource", g.C["Props"], g.M["leaf"])
    s = Sheet()
    bpy.context.view_layer.update()
    s.take(o, bpy.context.evaluated_depsgraph_get())
    o.hide_render = True
    made = bpy.data.objects.new("Marigold", s.mesh("Marigold", [solid("Flower")]))
    bpy.context.scene.collection.objects.link(made)
    print("EXPORT marigold", s.triangles, flush=True)
    return made


def export(g):
    sc = bpy.context.scene
    os.makedirs(g.OUT, exist_ok=True)
    xs.render_settings(samples=128, exposure=.06)
    sc.cycles.max_bounces = 6
    bk = sc.render.bake
    bk.use_pass_direct = bk.use_pass_indirect = bk.use_pass_color = bk.use_pass_diffuse = bk.use_pass_transmission = True
    bk.use_pass_glossy = bk.use_pass_emit = False
    clear = [o for o in g.C["Props"].objects if o.name.startswith(("Tank_Front", "Tank_Back", "Tank_Left", "Tank_Right", "Tank_Water")) or (o.type == "MESH" and o.data.materials and o.data.materials[0] == g.M["surface"])]
    for o in clear:
        o.hide_render = True
    # The thin posts and the top edge would draw long lines across the table, which look like a fault.
    for o in g.C["Props"].objects:
        if o.name.startswith("Tank_Post") or (o.name.startswith("Tank_Rim") and max((o.matrix_world @ Vector(c)).z for c in o.bound_box) > g.TOP + .1):
            o.visible_shadow = False
    want = set((g.arg("--parts", "near,ground,far,things,kit")).split(","))
    for c in g.SC.values():
        for o in c.all_objects:
            o.hide_render = True
    pond = bpy.data.objects["PondWater"]
    pond.hide_render = not want & {"far", "kit"}
    made = []
    o, end = near(g, "near" in want)
    made += [o, ground(g, end)]
    if "ground" in want:
        for o in g.C["Props"].objects:
            o.visible_camera = False
        cam = camera("Above", "ORTHO", ortho_scale=2 * RADIUS / .99)
        cam.location = (FAR[0], FAR[1], 1.2)  # under the crowns of the trees
        picture(os.path.join(g.OUT, "ground.png"), 2048, 2048, 96)
    if "far" in want:
        for o in g.C["Props"].objects:
            o.hide_render = True
        cam = camera("Round", "PANO")
        d = cam.data
        d.panorama_type = "EQUIRECTANGULAR"
        d.latitude_min, d.latitude_max = math.radians(LOW), math.radians(HIGH)
        cam.location, cam.rotation_euler = FAR, (math.pi / 2, 0, 0)
        picture(os.path.join(g.OUT, "far.png"), 8192, 1160, 128)
    if want & {"things", "kit"}:
        made += things(g, "things" in want)
    if "kit" in want:
        made.append(marigold(g))
        for o in g.C["Props"].objects:
            if o.name.startswith(("Lotus", "Reeds", "Hull", "Inside", "Rim", "Seat")):
                o.hide_render = True
        pond.hide_render = False
        made.append(green(g))
        bpy.data.objects["GroundLight"].name = "Ground"
        for o in made:
            o.hide_render = False
            o.hide_set(False)
        only(*made)
        bpy.ops.export_scene.gltf(filepath=os.path.join(g.OUT, "pond-kit.glb"), use_selection=True, export_format="GLB", export_yup=True, export_apply=False, export_materials="PLACEHOLDER",
                                  export_normals=True, export_texcoords=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False)
        print("KIT", [(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons)) for o in made], flush=True)
