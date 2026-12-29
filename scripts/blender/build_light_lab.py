"""Builds the Light and Mirrors lab (six stations) on the XR School design language.

Run headless (after scripts/blender/fetch_light_sources.py):
  blender -b --python scripts/blender/build_light_lab.py -- <out_dir> [--render] [--only CAM_Hero,CAM_S1]
      [--samples 96] [--percent 50]

Writes <out_dir>/light_lab.blend and, with --render, <out_dir>/renders/<camera>.png.

Curriculum: CBSE/NCERT Class 7 "Light" (catalogue c7-ch18) with the kaleidoscope from Class 8 "Light" (c8-ch15).
Layout (Blender Z up, metres), in the shared classroom (xrs_lab.py) with the blinds pulled; the learner starts at
(0, -1.8) facing +Y and every station faces that point:
  1 Light goes straight   front left: torch, three cards with holes, a screen (aligned and one card moved)
  2 Reflection            front right: torch on an angle board at a plane mirror; a letter R before a mirror
  3 Curved mirrors        left by the windows: ray box at a concave mirror (beams meet) and a convex one (spread)
  4 Lenses                right: ray box through a convex lens (burning dot) and a concave lens; a magnifier
  5 White light splits    hero bench at the back: slit lamp, glass prism, rainbow on a screen; Newton's disc
  6 Kaleidoscope          front wall: a giant kaleidoscope cut open (three mirrors, beads) and the view inside
Science glow: sci-light "sunbeam white" #FFF4D6 with a pale-gold halo (owner's pick, 2026-12-18). Every beam is
traced through the real mirror, lens and prism surfaces by xrs_optics.py; only the prism's colours use the
SPECTRUM colours.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xrs_style as xs  # noqa: E402
import xrs_lab as lab  # noqa: E402
import xrs_optics as op  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["tmp/light"]
OUT = os.path.abspath(ARGS[0])
RENDER = "--render" in ARGS
LIGHTS_UP = "--lights-up" in ARGS  # check the shared look as the bright chapters get it: no blinds, no dimming
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 96
PERCENT = int(ARGS[ARGS.index("--percent") + 1]) if "--percent" in ARGS else 100  # quick looks: --percent 50
SRC = os.path.abspath(os.path.join("tmp", "light", "sources"))
os.makedirs(OUT, exist_ok=True)
random.seed(17)

bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
SCENE.name = "LightLab"
SCENE.unit_settings.system = "METRIC"
SCENE.render.fps = 24

B, S = xs.BRAND, xs.SCIENCE
xs.FONT_PATH = os.path.join(SRC, "fonts", "Nunito-Black.ttf")
LEARNER = lab.LEARNER
TOP = 0.92  # bench top

# --------------------------------------------------------------------------- collections
ROOT = xs.collection("LIGHT_AND_MIRRORS_LAB")
M = dict(lab.init(SRC, ROOT, theme="chalk_ink"))  # off-white walls, ink-navy kit (owner, 2026-12-22)
M["ink_metal"] = M["purple_metal"]
C_S = {
    1: xs.collection("S1_StraightLines", ROOT),
    2: xs.collection("S2_Reflection", ROOT),
    3: xs.collection("S3_CurvedMirrors", ROOT),
    4: xs.collection("S4_Lenses", ROOT),
    5: xs.collection("S5_WhiteLight", ROOT),
    6: xs.collection("S6_Kaleidoscope", ROOT),
}
C_S1_ALIGNED = xs.collection("S1_State_Aligned", C_S[1])
C_S1_BLOCKED = xs.collection("S1_State_Blocked", C_S[1])
C_S5_STILL = xs.collection("S5_State_DiscStill", C_S[5])
C_S5_SPIN = xs.collection("S5_State_DiscSpin", C_S[5])
C_S6_VIEW = xs.collection("S6_KaleidoscopeView", C_S[6])
C_HIGHLIGHT = xs.collection("07_Highlight_Reference", ROOT)

M.update({
    "steel": xs.mat("brushed_metal", "#9EA4AE", label="Steel"),
    "glass": xs.mat("glass"),
    "yellow_plastic": xs.mat("plastic"),
    "pink_plastic": xs.mat("plastic", B["pink"], label="Pink"),
    "grey_plastic": xs.mat("plastic", "#3A3550", label="Grey"),
    "white_board": xs.mat("plastic", "#FFFFFF", label="Board"),
    "rubber_black": xs.mat("rubber", "#26242E", label="Black"),
    "wood": xs.mat("wood", grain_scale=4.0, label="Block"),
    "print_night": xs.mat("plastic", B["night"], label="PrintNight"),
    "print_white": xs.flat("#F6F1E6", "PrintWhite", 0.6),
    "print_ink": xs.mat("plastic", "#22357A", label="PrintInk"),
    "scorch": xs.flat("#3A2414", "Scorch", 0.9),
    "frosted": xs.mat("plastic", "#FFFFFF", label="Frosted"),
    # science glow: light (sci-light sunbeam white, pale-gold halo)
    "beam": xs.glow(S["light"], 3.0, "LightBeam"),
    "beam_halo": xs.beam_halo(S["light_halo"], 1.3, "LightHalo"),
    "spot": xs.glow(S["light"], 4.0, "LightSpot"),
    "spot_card": xs.glow_card(S["light_halo"], 1.4, "LightSpot"),
    "angle_arc": xs.glow(S["light_halo"], 1.6, "LightAngle"),
    # highlight (design language section 6): unlit marker fill with a night outline
    "marker": xs.glow(B["marker"], 1.0, "Marker"),
    "marker_outline": xs.glow(B["night"], 1.0, "MarkerOutline"),
})
SPECTRUM_PAINT = [xs.mat("plastic", c, label=f"Spectrum{i}") for i, c in enumerate(xs.SPECTRUM)]
SPECTRUM_GLOW = [xs.glow(c, 2.4, f"Spectrum{i}") for i, c in enumerate(xs.SPECTRUM)]
# Newton's disc paints: the seven colours as light tints balanced so that, spun, they average to near white
# (a real disc gives an off-white; fully saturated paints average to a muddy mauve on screen).
DISC_PAINT = [xs.mat("plastic", c, label=f"Disc{i}") for i, c in enumerate(
    ["#B07CFF", "#6F7BFF", "#5CC8FF", "#7CF07C", "#FFF35C", "#FFB85C", "#FF6B6B"])]
# coloured glass beads for the kaleidoscope (the library glass recoloured)
SPECTRUM_GLASS = [xs.mat("glass", c, label=f"Bead{i}") for i, c in enumerate(xs.SPECTRUM)]
SPECTRUM_HALO = [xs.beam_halo(c, 1.0, f"Spectrum{i}") for i, c in enumerate(xs.SPECTRUM)]


# --------------------------------------------------------------------------- geometry helpers
def orient(o, axis_from, axis_to):
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector(axis_from).rotation_difference(Vector(axis_to))
    return o


def orient_basis(o, normal, up=(0, 0, 1)):
    """Turn local Z onto `normal` with local Y as close to `up` as possible (upright spots and bars)."""
    from mathutils import Matrix
    z = Vector(normal).normalized()
    x = Vector(up).cross(z)
    if x.length < 1e-6:
        x = Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Matrix((x, y, z)).transposed().to_quaternion()
    return o


def rod(name, a, b, r, coll, material, seg=12):
    """Straight cylinder from a to b (beam segments, posts)."""
    a, b = Vector(a), Vector(b)
    o = xs.cyl(name, r, (b - a).length, (a + b) / 2, coll, material, seg=seg, bev=0)
    orient(o, (0, 0, 1), b - a)
    o.visible_shadow = False
    return o


def beam(name, pts, coll, core=None, halo=None, r=0.0026, halo_r=0.0085):
    """A light beam along a polyline: unlit core plus see-through halo, joints rounded (no bloom needed)."""
    core, halo = core or M["beam"], halo or M["beam_halo"]
    objs = []
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        if (Vector(b) - Vector(a)).length < 1e-4:
            continue
        objs.append(rod(f"{name}_Core{i}", a, b, r, coll, core, seg=10))
        objs.append(rod(f"{name}_Halo{i}", a, b, halo_r, coll, halo, seg=16))
    for i, p in enumerate(pts[1:-1]):
        j = xs.sphere(f"{name}_Joint{i}", r * 1.05, p, coll, core, sub=0, seg=10)
        j.visible_shadow = False
        objs.append(j)
    for o in objs:
        o.visible_shadow = False
        o["xrs_beam"] = True
    return objs


def spot(name, p, facing, coll, colour_mat=None, r=0.011, lamp=0.25, size=(1.0, 1.0)):
    """The bright patch where a beam lands: unlit disc + soft halo card + a tiny lamp lighting the surface."""
    n = Vector(facing).normalized()
    p = Vector(p) + n * 0.0012
    disc = xs.cyl(name, r, 0.0006, p, coll, colour_mat or M["spot"], seg=24, bev=0)
    disc.scale = (size[0], size[1], 1)
    orient_basis(disc, n)
    bpy.ops.mesh.primitive_plane_add(size=r * 7)
    card = bpy.context.object
    xs._finish(card, name + "_Glow", coll, M["spot_card"], p + n * 0.0004, (0, 0, 0))
    card.scale = (size[0], size[1], 1)
    orient_basis(card, n)
    for o in (disc, card):
        o.visible_shadow = False
    if lamp:
        lab.point_light(name + "_Lamp", p + n * 0.03, (1.0, 0.96, 0.84), lamp, 0.01, coll)
    return disc


def highlight_arrow(name, top, coll):
    """Design language section 6: flat thick arrow (15 cm tall, 3 cm deep), marker fill, night outline, its tip
    3.5 cm above the target and pointing down. Faces the station front (-Y), which faces the learner."""
    tip = Vector(top) + Vector((0, 0, 0.035))
    shape = [(0.0, 0.0), (0.042, 0.06), (0.016, 0.06), (0.016, 0.15), (-0.016, 0.15), (-0.016, 0.06),
             (-0.042, 0.06)]
    fill = lab.slab(name, shape, 0.03, C_HIGHLIGHT, M["marker"], loc=tip + Vector((0, -0.015, 0)), bev=0.003)
    cx, cz = 0.0, 0.075
    outline = [((x - cx) * 1.22 + cx, (z - cz) * 1.16 + cz - 0.004) for x, z in shape]
    out = lab.slab(name + "_Outline", outline, 0.026, C_HIGHLIGHT, M["marker_outline"],
                   loc=tip + Vector((0, -0.011, 0)), bev=0.002)
    for o in (fill, out):
        o.visible_shadow = False
    return fill


def frame_lathe(name, profile, axis, centre, coll, material, seg=64):
    """Lathe around local Z, then turn local Z onto `axis` and move to `centre`."""
    o = xs.lathe(name, profile, coll, material, seg=seg)
    orient(o, (0, 0, 1), axis)
    o.location = centre
    return o


def torch(name, coll, lens, direction, scale=1.25):
    """The Poly Haven plastic torch (CC0), its lens at `lens` and shining along `direction`, on a small cradle.

    The model's lens is at its local (0, -0.112, 0) and it shines along local -Y. Returns the beam origin.
    """
    d = Vector(direction).normalized()
    g, done = lab.kit(name, coll)
    t = lab.import_model("small_plastic_torch", coll, name + "_Model")
    lab.resurface(t, [("glass", M["glass"])])
    t.scale = (scale,) * 3
    r = 0.028 * scale
    t.location = (0, 0.112 * scale, 0)
    hgt = Vector(lens).z - r - TOP
    for k, y in enumerate((0.05, 0.17)):
        xs.box(f"{name}_Cradle{k}", (0.07 * scale, 0.03, r * 0.7), (0, y * scale, -r * 0.75), coll,
               M["ink_metal"], bev=0.004)
    if hgt > 0.004:
        xs.box(f"{name}_Riser", (0.06 * scale, 0.16 * scale, hgt + 0.01), (0, 0.11 * scale, -r - hgt / 2 + 0.004),
               coll, M["dark_metal"], bev=0.004)
    yaw = math.degrees(math.atan2(d.x, -d.y))
    done(lens, yaw)
    return Vector(lens) + d * 0.004


def ray_box(name, coll, front, direction, offsets, height=0.09, slit_h=0.05):
    """An ink-navy ray box: parallel beams leave its front plate through glowing slits. Returns the beam origins."""
    d = Vector(direction).normalized()
    side = Vector((-d.y, d.x, 0))
    g, done = lab.kit(name, coll)
    L, W = 0.18, max(0.12, (max(offsets) - min(offsets)) + 0.07)
    xs.box(name + "_Body", (W, L, height), (0, L / 2 + 0.006, 0), coll, M["ink_metal"], bev=0.01)
    xs.box(name + "_Front", (W - 0.01, 0.008, height - 0.012), (0, 0.004, 0), coll, M["dark_metal"], bev=0.002)
    xs.box(name + "_Vent", (W * 0.6, 0.02, 0.01), (0, L * 0.6, height / 2 + 0.004), coll, M["dark_metal"],
           bev=0.003)
    for k, off in enumerate(offsets):
        xs.box(f"{name}_Slit{k}", (0.006, 0.004, slit_h), (off, -0.001, 0), coll, M["spot"], bev=0)
    hgt = Vector(front).z - height / 2 - TOP
    if hgt > 0.004:
        xs.box(f"{name}_Riser", (W * 0.7, L * 0.7, hgt), (0, L / 2, -height / 2 - hgt / 2), coll, M["dark_metal"],
               bev=0.004)
    yaw = math.degrees(math.atan2(d.x, -d.y))
    done(front, yaw)
    return [Vector(front) + side * off + d * 0.003 for off in offsets]


def stand_post(name, coll, base_xy, top_z, r=0.008):
    """A chrome post on a round ink foot (optics stands)."""
    x, y = base_xy
    xs.cyl(name + "_Foot", 0.045, 0.014, (x, y, TOP + 0.007), coll, M["ink_metal"], bev=0.004)
    xs.cyl(name + "_Post", r, top_z - TOP - 0.014, (x, y, (TOP + 0.014 + top_z) / 2), coll, M["chrome"], bev=0)


def lens_profile(R, a, kind, t_min=0.004, n=24):
    """(radius, z) lathe profile of a lens round local Z: biconvex ('convex') or biconcave ('concave')."""
    sag = R - math.sqrt(R * R - a * a)
    rs = [a * i / n for i in range(n + 1)]
    if kind == "convex":
        half = sag + t_min / 2
        front = [(r, -half + (R - math.sqrt(R * R - r * r))) for r in rs]
    else:
        half = t_min / 2
        front = [(r, -half - (R - math.sqrt(R * R - r * r))) for r in rs]
    back = [(r, -z) for r, z in reversed(front)]
    return front + back, half


def lens_surfaces(centre, axis, R, a, kind, t_min=0.004, ior=1.5, name="Lens"):
    """Two refracting caps matching lens_profile (axis = the way light goes through)."""
    c, ax = Vector(centre), Vector(axis).normalized()
    _, half = lens_profile(R, a, kind, t_min)
    v1, v2 = c - ax * half, c + ax * half
    if kind == "convex":
        return [op.Cap(v1 + ax * R, R, v1, a, "refract", 1, ior, name + "_Front"),
                op.Cap(v2 - ax * R, R, v2, a, "refract", 1, ior, name + "_Back")]
    return [op.Cap(v1 - ax * R, R, v1, a, "refract", -1, ior, name + "_Front"),
            op.Cap(v2 + ax * R, R, v2, a, "refract", -1, ior, name + "_Back")]


def lens_mesh(name, coll, centre, axis, R, a, kind, t_min=0.004):
    prof, _ = lens_profile(R, a, kind, t_min)
    o = frame_lathe(name, prof, axis, centre, coll, M["glass"])
    # normals must point out of the glass: inside-out, Cycles swaps the IOR and a magnifier shrinks things
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    flipped = bm.calc_volume(signed=True) < 0
    if flipped:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    xs.shade_smooth(o)
    return o


def dish_mirror(name, coll, apex, facing, R, a, convex, thick=0.008):
    """Spherical mirror: a chrome shell with apex at `apex`; its mirror face looks along `facing`.

    Concave: the centre of curvature lies in front (along `facing`). Convex: behind. Returns the tracer cap.
    """
    f = Vector(facing).normalized()
    rs = [a * i / 28 for i in range(29)]
    if convex:
        face = [(r, -(R - math.sqrt(R * R - r * r))) for r in rs]   # bulges towards +Z (the facing side)
    else:
        face = [(r, R - math.sqrt(R * R - r * r)) for r in rs]      # hollow towards +Z
    back = [(r, z - thick) for r, z in reversed(face)]
    o = frame_lathe(name, face + back, f, apex, coll, M["chrome"])
    xs.shade_smooth(o)
    rim_z = face[-1][1] - thick / 2
    rim = xs.torus(name + "_Rim", a + 0.004, 0.007, (0, 0, 0), coll, M["ink_metal"], minor=12)
    orient(rim, (0, 0, 1), f)
    rim.location = Vector(apex) + f * rim_z
    centre = Vector(apex) + f * (R if not convex else -R)
    return op.Cap(centre, R, apex, a, "mirror", 1, name=name)


def converge_point(paths):
    """Least-squares point nearest to the last straight legs of several traced paths (where beams meet)."""
    import numpy as np
    A, b = np.zeros((3, 3)), np.zeros(3)
    for pts in paths:
        p, q = pts[-2], pts[-1]
        d = (q - p).normalized()
        P = np.eye(3) - np.outer(d, d)
        A += P
        b += P @ np.array(p)
    x = np.linalg.solve(A, b)
    return Vector(x)


def yaw_of(v):
    return math.degrees(math.atan2(v.y, v.x))


def station_frame(n, loc, face=LEARNER):
    return xs.group(f"S{n}_Root", C_S[n], loc, xs.yaw_towards(loc, face))


def bench_mat(n, w, d, y=0.0):
    """Matte ink mat under a station's optics (2 mm, sits under every foot and card)."""
    return xs.box(f"S{n}_Mat", (w, d, 0.002), (0, y, TOP + 0.001), C_S[n], M["mat"], bev=0)


def finish_station(n, before, loc, face=LEARNER):
    g = station_frame(n, loc, face)
    lab.adopt(g, lab.built_since(before))
    return g


# --------------------------------------------------------------------------- station 1: light goes straight
def station1():
    n, c = 1, C_S[1]
    before = set(bpy.data.objects)
    lab.lab_bench("S1_Bench", c, 1.8)
    bench_mat(1, 1.72, 0.62)
    h = 0.24
    zc = TOP + 0.012 + h / 2            # card centre height (the hole is at the card's centre)
    src = torch("S1_Torch", c, (-0.74, 0.0, zc), (1, 0, 0))
    xs.box("S1_Rail", (1.55, 0.05, 0.012), (0.0, 0.0, TOP + 0.006), c, M["steel"], bev=0.003)
    cards_x = (-0.38, 0.0, 0.38)
    screen_x = 0.74
    # screen
    xs.box("S1_Screen", (0.012, 0.34, 0.3), (screen_x, 0.0, TOP + 0.03 + 0.15), c, M["white_board"], bev=0.004)
    xs.box("S1_Screen_Frame", (0.016, 0.36, 0.32), (screen_x + 0.004, 0.0, TOP + 0.03 + 0.15), c,
           M["ink_metal"], bev=0.006)
    xs.box("S1_Screen_Foot", (0.12, 0.3, 0.03), (screen_x, 0.0, TOP + 0.015), c, M["ink_metal"], bev=0.006)
    screen = op.Rect((screen_x - 0.006, 0, TOP + 0.18), (-1, 0, 0), (0, 1, 0), 0.17, 0.15, "absorb", name="Screen")

    def build_cards(coll, shift):
        surfaces = [screen]
        for i, x in enumerate(cards_x):
            dy = shift if i == 1 else 0.0
            card = xs.box(f"S1_Card{i}_{coll.name[-7:]}", (0.006, 0.2, h), (x, dy, zc), coll, M["ink_metal"],
                          bev=0.0015)
            hole = xs.cyl(f"S1_Card{i}_Cut", 0.013, 0.05, (x, dy, zc), coll, M["print_night"], rot=(0, 90, 0),
                          seg=32, bev=0)
            mod = card.modifiers.new("Hole", "BOOLEAN")
            mod.object, mod.operation = hole, "DIFFERENCE"
            hole.hide_render = hole.hide_viewport = True
            xs.torus(f"S1_Card{i}_HoleRim_{coll.name[-7:]}", 0.015, 0.0022, (x - 0.004, dy, zc), coll, M["chrome"],
                     rot=(0, 90, 0), minor=8)
            xs.box(f"S1_Card{i}_Foot_{coll.name[-7:]}", (0.07, 0.15, 0.024), (x, dy, TOP + 0.012), coll, M["wood"],
                   bev=0.004)
            surfaces.append(op.Rect((x - 0.003, dy, zc), (-1, 0, 0), (0, 1, 0), 0.1, h / 2, "absorb",
                                    holes=[(dy * 0 + 0.0, 0.0, 0.013)], name=f"Card{i}"))
        return surfaces

    for coll, shift in ((C_S1_ALIGNED, 0.0), (C_S1_BLOCKED, 0.045)):
        surfaces = build_cards(coll, shift)
        r = op.trace(src, (1, 0, 0), surfaces)
        tag = coll.name.split("_")[-1]
        beam(f"S1_Beam_{tag}", r["points"], coll)
        spot(f"S1_Spot_{tag}", r["points"][-1], -r["normal"] if r["normal"].dot(Vector((1, 0, 0))) > 0
             else r["normal"], coll, r=0.012, lamp=0.4)
    g = finish_station(n, before, (-2.7, -0.35, 0.0))
    highlight_arrow("S1_Highlight", (0.0, 0.0, zc + h / 2), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


# --------------------------------------------------------------------------- station 2: reflection
def station2():
    n, c = 2, C_S[2]
    before = set(bpy.data.objects)
    lab.lab_bench("S2_Bench", c, 1.8)
    # the angle board: ink with white printed ticks every 10 degrees and a white dashed normal
    bx, my = -0.25, 0.16                      # board centre x, mirror face y
    board_top = TOP + 0.012
    xs.box("S2_AngleBoard", (0.74, 0.42, 0.012), (bx, -0.03, TOP + 0.006), c, M["mat"], bev=0.003)
    P = Vector((bx, my, board_top + 0.032))   # where the beam meets the mirror
    for k in range(-8, 9):
        a = math.radians(k * 10)
        r0, r1 = (0.15, 0.19) if k % 3 == 0 else (0.165, 0.19)
        d = Vector((math.sin(a), -math.cos(a), 0))
        p0 = Vector((bx, my, board_top + 0.0005)) + d * r0
        p1 = Vector((bx, my, board_top + 0.0005)) + d * r1
        t = xs.box(f"S2_Tick{k + 8:02d}", (0.0025, (p1 - p0).length, 0.001), (p0 + p1) / 2, c, M["print_white"],
                   rot=(0, 0, k * 10), bev=0)
    for k in range(9):
        y0 = my - 0.02 - k * 0.04
        xs.box(f"S2_Normal{k}", (0.004, 0.022, 0.001), (bx, y0, board_top + 0.0006), c, M["print_white"], bev=0)
    # the plane mirror standing on the board's back edge, facing the learner
    xs.box("S2_Mirror", (0.44, 0.006, 0.2), (bx, my + 0.003, board_top + 0.1), c, M["chrome"], bev=0.001)
    xs.box("S2_Mirror_Back", (0.46, 0.014, 0.22), (bx, my + 0.012, board_top + 0.1), c, M["ink_metal"], bev=0.004)
    for sx in (-0.17, 0.17):
        xs.box(f"S2_Mirror_Foot{sx:+.2f}", (0.04, 0.08, 0.02), (bx + sx, my + 0.02, board_top + 0.01), c,
               M["ink_metal"], bev=0.004)
    mirror = op.Rect((bx, my, board_top + 0.1), (0, -1, 0), (1, 0, 0), 0.22, 0.1, "mirror", name="PlaneMirror")
    # the torch, 40 degrees from the normal on the left; a white catcher card on the right
    inc = math.radians(40)
    d_in = Vector((math.sin(inc), math.cos(inc), 0))
    lens = P - d_in * 0.34
    src = torch("S2_Torch", c, lens, d_in, scale=0.95)
    d_out = Vector((math.sin(inc), -math.cos(inc), 0))
    catch_c = P + d_out * 0.36
    xs.box("S2_Catcher", (0.16, 0.008, 0.12), catch_c + Vector((0, 0, 0.06 - 0.032 + 0.0)), c, M["white_board"],
           rot=(0, 0, math.degrees(inc)), bev=0.002)
    xs.box("S2_Catcher_Foot", (0.12, 0.05, 0.016), (catch_c.x, catch_c.y, board_top + 0.008), c, M["ink_metal"],
           rot=(0, 0, math.degrees(inc)), bev=0.003)
    catcher = op.Rect(catch_c - d_out * 0.004, -d_out, Vector((math.cos(inc), math.sin(inc), 0)), 0.08, 0.06,
                      "absorb", name="Catcher")
    r = op.trace(src, d_in, [mirror, catcher])
    beam("S2_Beam", r["points"], c)
    spot("S2_Spot", r["points"][-1], -d_out, c, lamp=0.1)
    # equal angles: two glowing arcs either side of the normal
    for side, nm in ((-1, "In"), (1, "Out")):
        pts = []
        for k in range(13):
            a = side * inc * k / 12
            pts.append(Vector((bx, my, P.z)) + Vector((math.sin(a), -math.cos(a), 0)) * 0.11)
        arc = xs.tube(f"S2_AngleArc_{nm}", pts, 0.0022, c, M["angle_arc"], resolution=4)
        arc.visible_shadow = False
    # left-right flip: a thick letter R in front of a second mirror (its reflection reads backwards)
    mx = 0.55
    xs.box("S2_FlipMirror", (0.34, 0.006, 0.3), (mx, 0.22, TOP + 0.17), c, M["chrome"], bev=0.001)
    xs.box("S2_FlipMirror_Back", (0.36, 0.014, 0.32), (mx, 0.229, TOP + 0.17), c, M["ink_metal"], bev=0.004)
    xs.box("S2_FlipMirror_Foot", (0.3, 0.1, 0.02), (mx, 0.21, TOP + 0.01), c, M["ink_metal"], bev=0.004)
    # a card printed R on both faces: the learner reads R on the front, the mirror shows the back as a reversed R
    xs.box("S2_LetterCard", (0.15, 0.005, 0.17), (mx, 0.02, TOP + 0.1), c, M["white_board"], bev=0.002)
    xs.print_label("S2_LetterR_Front", "R", 0.13, (mx, 0.02 - 0.0026, TOP + 0.1), c, M["print_ink"], rot=(90, 0, 0))
    xs.print_label("S2_LetterR_Back", "R", 0.13, (mx, 0.02 + 0.0026, TOP + 0.1), c, M["print_ink"],
                   rot=(90, 0, 180))
    xs.box("S2_LetterCard_Base", (0.12, 0.05, 0.016), (mx, 0.02, TOP + 0.008), c, M["dark_metal"], bev=0.003)
    g = finish_station(n, before, (2.7, -0.35, 0.0))
    highlight_arrow("S2_Highlight", lens + Vector((0, 0, 0.03)), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


def _adopt_highlight(g):
    for o in C_HIGHLIGHT.objects:
        if o.parent is None:
            o.parent = g


# --------------------------------------------------------------------------- station 3: curved mirrors
def station3():
    n, c = 3, C_S[3]
    before = set(bpy.data.objects)
    lab.lab_bench("S3_Bench", c, 1.7)
    bench_mat(3, 1.62, 0.7)
    zc = TOP + 0.13
    R, a = 0.5, 0.1
    tilt = math.radians(30)
    for side, convex in ((-1, False), (1, True)):
        nm = "Convex" if convex else "Concave"
        x0 = -0.78 if not convex else 0.06
        mx = x0 + 0.5
        offsets = (-0.05, 0.0, 0.05)
        origins = ray_box(f"S3_RayBox_{nm}", c, (x0, 0.12, zc), (1, 0, 0), offsets)
        facing = Vector((-math.cos(tilt), -math.sin(tilt), 0))   # mirror looks back at the box, turned to the front
        apex = Vector((mx, 0.12, zc))
        cap = dish_mirror(f"S3_Mirror_{nm}", c, apex, facing, R, a, convex)
        stand_post(f"S3_Stand_{nm}", c, (mx + 0.03, 0.13), zc - a - 0.005)
        xs.box(f"S3_Clamp_{nm}", (0.03, 0.02, 0.03), (mx + 0.02, 0.13, zc - a - 0.012), c, M["ink_metal"], bev=0.004)
        paths = [op.trace(o, (1, 0, 0), [cap])["points"] for o in origins]
        if not convex:
            F = converge_point([[p for p in pts[:-1]] + [pts[-1]] for pts in paths])
            # a small white pin card standing at the focus, catching the meeting point
            d = (paths[1][-1] - paths[1][-2]).normalized()
            pin = op.Rect(F, -d, Vector((-d.y, d.x, 0)), 0.03, 0.04, "absorb", name="FocusCard")
            paths = []
            for o in origins:
                r = op.trace(o, (1, 0, 0), [cap, pin])
                paths.append(r["points"])
            xs.box("S3_FocusCard", (0.06, 0.004, 0.08), F + d * 0.002 + Vector((0, 0, 0.0)), c, M["white_board"],
                   rot=(0, 0, yaw_of(d) + 90 - 90 + 0), bev=0.001)
            fc = bpy.data.objects["S3_FocusCard"]
            orient(fc, (0, 1, 0), d)
            stand_post("S3_FocusStand", c, (F.x, F.y), F.z - 0.04, r=0.004)
            spot("S3_FocusSpot", F, -d, c, r=0.007, lamp=0.4)
        else:
            paths = [pts[:-1] + [pts[-2] + (pts[-1] - pts[-2]).normalized() * 0.42] for pts in paths]
        for k, pts in enumerate(paths):
            if "--debug" in ARGS:
                print("S3", nm, k, [tuple(round(v, 3) for v in p) for p in pts], flush=True)
            beam(f"S3_Beam_{nm}{k}", pts, c)
    # an oversized steel spoon on a stand: both faces are curved mirrors
    # upright, hollow side to the learner (a concave mirror); its back is a convex one
    sp, done = lab.kit("S3_Spoon", c)
    Rs, As = 0.1, 0.06
    rs = [As * i / 24 for i in range(25)]
    face = [(r, Rs - math.sqrt(Rs * Rs - r * r)) for r in rs]
    bowl = xs.lathe("S3_Spoon_Bowl", face + [(r, z - 0.004) for r, z in reversed(face)], c, M["chrome"], seg=64)
    bowl.scale = (0.7, 1.0, 1.0)
    bowl.rotation_euler = (math.radians(90), 0, 0)
    xs.box("S3_Spoon_Handle", (0.02, 0.006, 0.17), (0, 0.012, -As - 0.08), c, M["chrome"], bev=0.002)
    xs.cyl("S3_Spoon_Foot", 0.05, 0.016, (0, 0.012, -As - 0.165), c, M["ink_metal"], bev=0.004)
    done((-0.08, -0.24, TOP + 0.173 + As), 15)
    g = finish_station(n, before, (-4.6, -2.8, 0.0))
    highlight_arrow("S3_Highlight", (-0.28, 0.12, zc + 0.11), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


# --------------------------------------------------------------------------- station 4: lenses
def station4():
    n, c = 4, C_S[4]
    before = set(bpy.data.objects)
    lab.lab_bench("S4_Bench", c, 1.7)
    bench_mat(4, 1.62, 0.7)
    zc = TOP + 0.13
    R, a = 0.22, 0.08
    turn = math.radians(28)                     # screens turned towards the learner so the spots face them
    sn = Vector((-math.cos(turn), -math.sin(turn), 0))
    for kind, x0 in (("convex", -0.8), ("concave", 0.05)):
        nm = kind.capitalize()
        lx = x0 + 0.3
        origins = ray_box(f"S4_RayBox_{nm}", c, (x0, 0.08, zc), (1, 0, 0), (-0.04, 0.0, 0.04))
        lens_mesh(f"S4_Lens_{nm}", c, (lx, 0.08, zc), (1, 0, 0), R, a, kind)
        ring = xs.torus(f"S4_LensRing_{nm}", a + 0.004, 0.006, (lx, 0.08, zc), c, M["ink_metal"], rot=(0, 90, 0),
                        minor=12)
        stand_post(f"S4_LensStand_{nm}", c, (lx, 0.08), zc - a - 0.008)
        surfaces = lens_surfaces((lx, 0.08, zc), (1, 0, 0), R, a, kind)
        if kind == "convex":
            sx = converge_point([op.trace(o, (1, 0, 0), surfaces)["points"][:-1] +
                                 [op.trace(o, (1, 0, 0), surfaces)["points"][-1]] for o in origins]).x
            sw, sh = 0.13, 0.17
        else:
            sx, sw, sh = lx + 0.3, 0.26, 0.22
        sc = Vector((sx, 0.08, zc))
        screen = op.Rect(sc, sn, Vector((-sn.y, sn.x, 0)), sw / 2, sh / 2, "absorb", name="Screen")
        o = xs.box(f"S4_Screen_{nm}", (0.01, sw, sh), sc - sn * 0.005, c, M["white_board"], bev=0.003)
        orient(o, (1, 0, 0), -sn)
        o = xs.box(f"S4_ScreenFoot_{nm}", (0.08, 0.16, zc - sh / 2 - TOP), (sc - sn * 0.005).to_2d().to_3d() +
                   Vector((0, 0, (TOP + zc - sh / 2) / 2)), c, M["ink_metal"], bev=0.004)
        orient(o, (1, 0, 0), -sn)
        for k, o in enumerate(origins):
            r = op.trace(o, (1, 0, 0), surfaces + [screen])
            beam(f"S4_Beam_{nm}{k}", r["points"], c)
            if r["end"] == "absorb" and kind == "concave":
                spot(f"S4_Spot_{nm}{k}", r["points"][-1], sn, c, r=0.008, lamp=0.12)
        if kind == "convex":
            F = r["points"][-1]
            o = xs.cyl("S4_Scorch", 0.016, 0.0006, F + sn * 0.0008, c, M["scorch"], bev=0)
            orient(o, (0, 0, 1), sn)
            spot("S4_BurnSpot", F, sn, c, r=0.006, lamp=0.5)
    # a magnifying glass over a printed card: a convex lens makes things look bigger
    mg, done = lab.kit("S4_Magnifier", c)
    lens_mesh("S4_Magnifier_Lens", c, (0, 0, 0), (0, 0, 1), 0.225, 0.05, "convex")
    xs.torus("S4_Magnifier_Rim", 0.054, 0.006, (0, 0, 0), c, M["ink_metal"], minor=12)
    xs.cyl("S4_Magnifier_Handle", 0.011, 0.13, (0.12, 0, 0), c, M["yellow_plastic"], rot=(0, 90, 0), bev=0.004)
    mx_, my_ = -0.05, -0.24
    done((mx_, my_, TOP + 0.08), 0)
    mg.rotation_euler = (math.radians(42), 0, 0)   # tilted to face the learner, about 1.8 times bigger
    xs.box("S4_PrintCard", (0.22, 0.2, 0.003), (mx_, my_ + 0.05, TOP + 0.0025), c, M["white_board"], bev=0.001)
    for k, ch in enumerate("Aa"):
        xs.print_label(f"S4_Print{k}", ch, 0.028, (mx_ - 0.007 + k * 0.024, my_ + 0.07, TOP + 0.0045), c, M["print_ink"])
    stand_post("S4_MagnifierStand", c, (mx_ + 0.115, my_), TOP + 0.075, r=0.005)
    g = finish_station(n, before, (4.5, -2.6, 0.0))
    highlight_arrow("S4_Highlight", (-0.5, 0.08, zc + a + 0.01), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


# --------------------------------------------------------------------------- station 5: white light splits
def prism_vertices(centre, side, phi, z0, z1):
    rc = side / math.sqrt(3)
    tri = [Vector((centre[0] + rc * math.cos(phi + k * math.tau / 3), centre[1] + rc * math.sin(phi + k * math.tau / 3)))
           for k in range(3)]
    return tri


def prism_surfaces(tri, z0, z1, ior=1.5):
    inside = Vector(((tri[0].x + tri[1].x + tri[2].x) / 3, (tri[0].y + tri[1].y + tri[2].y) / 3, (z0 + z1) / 2))
    faces = []
    for k in range(3):
        a, b = tri[k], tri[(k + 1) % 3]
        faces.append(op.Poly([(a.x, a.y, z0), (b.x, b.y, z0), (b.x, b.y, z1), (a.x, a.y, z1)], inside, "refract", ior,
                             name=f"PrismFace{k}"))
    return faces


def station5():
    n, c = 5, C_S[5]
    before = set(bpy.data.objects)
    lab.lab_bench("S5_Bench", c, 2.4)
    bench_mat(5, 2.3, 0.7)
    zc = TOP + 0.12
    side, pc = 0.13, Vector((-0.32, 0.02))
    z0, z1 = TOP + 0.04, TOP + 0.2
    src0 = Vector((-0.95, 0.2, zc))       # from back left, so the colours fan out towards the right
    # pick the prism turn giving least deviation for the middle colour (the classic prism set-up)
    best = None
    d_in = (Vector((pc.x, pc.y, zc)) - src0).normalized()
    for k in range(120):
        phi = k * math.tau / 360
        tri = prism_vertices(pc, side, phi, z0, z1)
        r = op.trace(src0, d_in, prism_surfaces(tri, z0, z1), max_events=3)
        if r["events"][:2] != ["refract", "refract"] or len(r["points"]) < 4:
            continue
        out = (r["points"][-1] - r["points"][-2]).normalized()
        if out.y < d_in.y:      # bend towards the back (the prism's base at the back), not into the learner
            continue
        dev = op.angle_between(d_in, out)
        if best is None or dev < best[0]:
            best = (dev, phi, out)
    _dev, phi, out_mid = best
    tri = prism_vertices(pc, side, phi, z0, z1)
    surfaces = prism_surfaces(tri, z0, z1)
    # prism mesh: triangle extruded upward, clear glass on a small ink turntable
    bm = bmesh.new()
    base = [bm.verts.new((p.x, p.y, z0)) for p in tri]
    f = bm.faces.new(base)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]:
        v.co.z = z1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("S5_Prism")
    bm.to_mesh(me)
    bm.free()
    prism = bpy.data.objects.new("S5_Prism", me)
    c.objects.link(prism)
    xs.bevel(prism, 0.0015, 2)
    xs.assign(prism, M["glass"])
    xs.cyl("S5_Turntable", 0.1, 0.03, (pc.x, pc.y, TOP + 0.025), c, M["ink_metal"], bev=0.006)
    xs.cyl("S5_Turntable_Base", 0.11, 0.012, (pc.x, pc.y, TOP + 0.006), c, M["dark_metal"], bev=0.003)
    # slit lamp
    origin = ray_box("S5_SlitLamp", c, src0, d_in, (0.0,), slit_h=0.07)[0]
    # screen square to the exit beam, 0.6 m on
    first = op.trace(origin, d_in, surfaces, max_events=3)
    exit_p = first["points"][-2]
    sc_c = exit_p + out_mid * 0.58
    sc_n = -out_mid
    sc_u = Vector((-out_mid.y, out_mid.x, 0))
    screen = op.Rect(sc_c, sc_n, sc_u, 0.2, 0.15, "absorb", name="RainbowScreen")
    sc = xs.box("S5_Screen", (0.42, 0.012, 0.3), sc_c + out_mid * 0.006 + Vector((0, 0, 0.05)), c, M["white_board"],
                bev=0.004)
    orient(sc, (0, -1, 0), sc_n)
    scf = xs.box("S5_Screen_Frame", (0.44, 0.016, 0.32), sc_c + out_mid * 0.012 + Vector((0, 0, 0.05)), c,
                 M["ink_metal"], bev=0.006)
    orient(scf, (0, -1, 0), sc_n)
    xs.box("S5_Screen_Foot", (0.2, 0.12, sc_c.z - 0.1 - TOP), (sc_c.x + out_mid.x * 0.02, sc_c.y + out_mid.y * 0.02,
                                                               (TOP + sc_c.z - 0.1) / 2), c, M["ink_metal"], bev=0.006)
    # the white beam up to the prism, then the seven colours (each its own refraction index)
    entry = first["points"][1]
    beam("S5_Beam_White", [origin, entry], c, r=0.003, halo_r=0.01)
    for k, dn in enumerate(op.DISPERSION):
        r = op.trace(origin, d_in, surfaces + [screen], dn=dn * 1.6)
        pts = r["points"][1:]
        beam(f"S5_Beam_Colour{k}", pts, c, core=SPECTRUM_GLOW[k], halo=SPECTRUM_HALO[k], r=0.0017, halo_r=0.005)
        if r["end"] == "absorb":
            spot(f"S5_Rainbow{k}", pts[-1], sc_n, c, colour_mat=SPECTRUM_GLOW[k], r=0.0045, lamp=0.0,
                 size=(1.4, 9.0))
    # Newton's disc on a hand-cranked stand: still (seven colours) and spinning (they blend towards white)
    dx = 0.72
    xs.box("S5_Disc_Base", (0.2, 0.14, 0.03), (dx, 0.05, TOP + 0.015), c, M["ink_metal"], bev=0.006)
    xs.box("S5_Disc_Post", (0.04, 0.04, 0.2), (dx, 0.08, TOP + 0.13), c, M["ink_metal"], bev=0.006)
    xs.cyl("S5_Disc_Hub", 0.03, 0.05, (dx, 0.04, TOP + 0.24), c, M["dark_metal"], rot=(90, 0, 0), bev=0.004)
    xs.box("S5_Disc_Crank", (0.012, 0.012, 0.09), (dx + 0.0, 0.11, TOP + 0.2), c, M["chrome"], bev=0.003)
    xs.cyl("S5_Disc_CrankKnob", 0.014, 0.04, (dx, 0.13, TOP + 0.155), c, M["yellow_plastic"], rot=(90, 0, 0),
           bev=0.004)
    for coll, spin in ((C_S5_STILL, False), (C_S5_SPIN, True)):
        tag = "Spin" if spin else "Still"
        hub = xs.empty(f"S5_Disc_{tag}", (dx, 0.008, TOP + 0.24), coll)
        for k in range(7):
            a0, a1 = k * math.tau / 7, (k + 1) * math.tau / 7
            pts = [(0.0, 0.0)] + [(0.13 * math.cos(a0 + (a1 - a0) * i / 10), 0.13 * math.sin(a0 + (a1 - a0) * i / 10))
                                  for i in range(11)]
            w = lab.slab(f"S5_Disc_{tag}_Sector{k}", pts, 0.004, coll, DISC_PAINT[k], bev=0)
            w.parent = hub
        rim = xs.torus(f"S5_Disc_{tag}_Rim", 0.131, 0.004, (0, 0.002, 0), coll, M["chrome"], rot=(90, 0, 0), minor=8)
        rim.parent = hub
        if spin:
            hub.rotation_mode = "XYZ"
            hub.keyframe_insert("rotation_euler", frame=0)
            hub.rotation_euler.y = math.tau * 3
            hub.keyframe_insert("rotation_euler", frame=2)
            for fc in hub.animation_data.action.fcurves if hasattr(hub.animation_data.action, "fcurves") else []:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
            hub.rotation_euler.y = 0
            for o in [hub] + list(hub.children):
                o.cycles.motion_steps = 7 if hasattr(o, "cycles") else 1
    # a soft lamp on the disc (the room is dimmed): spun, the colours then blend to a light, near-white grey
    lab.area_light("S5_DiscLamp", (dx - 0.15, -0.55, TOP + 0.55), (dx, 0.0, TOP + 0.24), 9, (1.0, 0.98, 0.95), 0.45,
                   coll=c)
    g = finish_station(n, before, (0.0, 1.45, 0.0))
    highlight_arrow("S5_Highlight", (pc.x, pc.y, z1 + 0.01), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


# --------------------------------------------------------------------------- station 6: kaleidoscope
def tri_mirrors(name, coll, length, side, loc, axis_y=True, thick=0.003):
    """Three mirror strips forming an equilateral triangular tube along local Y, mirror faces inward."""
    objs = []
    rc = side / math.sqrt(3)
    for k in range(3):
        a0 = math.pi / 2 + k * math.tau / 3
        a1 = a0 + math.tau / 3
        p0 = Vector((rc * math.cos(a0), 0, rc * math.sin(a0)))
        p1 = Vector((rc * math.cos(a1), 0, rc * math.sin(a1)))
        mid = (p0 + p1) / 2
        nrm = -mid.normalized()
        o = xs.box(f"{name}{k}", (side, length, thick), Vector(loc) + mid - nrm * thick / 2 + Vector((0, length / 2, 0)),
                   coll, M["chrome"], bev=0)
        o.rotation_mode = "XYZ"
        o.rotation_euler = (0, -math.atan2(p1.z - p0.z, p1.x - p0.x), 0)
        objs.append(o)
    return objs


def beads(name, coll, centre, radius, count, seed, y_spread=0.01, size=(0.006, 0.012)):
    rnd = random.Random(seed)
    out = []
    for k in range(count):
        rr = radius * math.sqrt(rnd.random())
        a = rnd.random() * math.tau
        p = Vector(centre) + Vector((rr * math.cos(a), rnd.uniform(-y_spread, y_spread), rr * math.sin(a)))
        s = rnd.uniform(*size)
        m = SPECTRUM_GLASS[k % 7] if k % 3 else SPECTRUM_PAINT[(k * 5) % 7]
        if k % 4 == 0:
            o = xs.box(f"{name}{k}", (s * 1.6, s * 0.5, s), p, coll, SPECTRUM_PAINT[(k * 3) % 7],
                       rot=(rnd.uniform(0, 90), rnd.uniform(0, 90), rnd.uniform(0, 90)), bev=s * 0.15)
        else:
            o = xs.sphere(f"{name}{k}", s, p, coll, m, sub=0, seg=16)
        out.append(o)
    return out


def station6():
    n, c = 6, C_S[6]
    before = set(bpy.data.objects)
    xs.box("S6_Panel", (2.3, 0.04, 1.4), (0, 0.4, 1.45), c, M["exhibit_panel"], bev=0.02)
    xs.box("S6_PanelRim", (2.4, 0.03, 1.5), (0, 0.425, 1.45), c, M["ink_metal"], bev=0.02)
    top = 0.9
    lab.pedestal("S6_Pedestal_Big", c, (-0.35, 0.0, 0.0), size=(1.1, 0.5, 0.86))
    lab.pedestal("S6_Pedestal_Small", c, (0.6, 0.0, 0.0), size=(0.46, 0.46, 0.86))
    # the giant kaleidoscope, lying along local X, cut open along its front to show the three mirrors and beads
    kz = top + 0.17
    L, Rt = 0.86, 0.085
    kg, done = lab.kit("S6_Kaleidoscope", c)
    tube_prof = [(Rt - 0.006, -L / 2), (Rt, -L / 2), (Rt, L / 2), (Rt - 0.006, L / 2), (Rt - 0.006, -L / 2)]
    xs.lathe("S6_Tube", tube_prof, c, M["ink_metal"], seg=64, angle=math.tau * 0.68, start=math.radians(282.5))
    for z, nm in ((-L / 2, "Eye"), (L / 2, "End")):
        xs.torus(f"S6_Tube_{nm}Ring", Rt, 0.008, (0, 0, z), c, M["yellow_plastic"], minor=12)
    xs.cyl("S6_EyeCap", Rt, 0.012, (0, 0, -L / 2 - 0.006), c, M["dark_metal"], bev=0.003)
    xs.cyl("S6_EyeHole", 0.012, 0.014, (0, 0, -L / 2 - 0.007), c, M["print_night"], bev=0)
    xs.cyl("S6_ObjectCell_Window", Rt - 0.006, 0.004, (0, 0, L / 2 - 0.03), c, M["glass"], bev=0)
    xs.cyl("S6_ObjectCell_Frosted", Rt - 0.004, 0.004, (0, 0, L / 2 + 0.004), c, M["frosted"], bev=0)
    # three mirror strips (along local Z here, faces inward)
    side = 0.11
    rc = side / math.sqrt(3)
    for k in range(3):
        a0 = math.pi / 2 + k * math.tau / 3
        a1 = a0 + math.tau / 3
        p0 = Vector((rc * math.cos(a0), rc * math.sin(a0), 0))
        p1 = Vector((rc * math.cos(a1), rc * math.sin(a1), 0))
        mid = (p0 + p1) / 2
        o = xs.box(f"S6_MirrorStrip{k}", (side, 0.003, L - 0.07), mid + mid.normalized() * 0.0015 + Vector((0, 0, -0.03)),
                   c, M["chrome"], bev=0)
        o.rotation_euler = (0, 0, math.atan2(p1.y - p0.y, p1.x - p0.x))
    for k, b in enumerate(beads("S6_Bead", c, (0, 0, 0), 0.05, 22, 5, y_spread=0.0, size=(0.006, 0.011))):
        b.location = (b.location.x, b.location.z, L / 2 - 0.012 + random.uniform(-0.006, 0.006))
    done((-0.35, 0.0, kz), 0)
    kg.rotation_euler = (0, math.radians(90), math.radians(-8))
    for sx in (-0.25, 0.25):
        xs.box(f"S6_Cradle{sx:+.2f}", (0.05, 0.16, 0.1), (-0.35 + sx, 0.0, top + 0.05), c, M["dark_metal"], bev=0.01)
    # a hand-size kaleidoscope on the small pedestal (the one the learner picks up)
    sg, sdone = lab.kit("S6_SmallScope", c)
    xs.cyl("S6_SmallScope_Tube", 0.03, 0.24, (0, 0, 0), c, M["pink_plastic"], bev=0.004)
    xs.torus("S6_SmallScope_Ring", 0.031, 0.004, (0, 0, 0.12), c, M["yellow_plastic"], minor=8)
    xs.cyl("S6_SmallScope_Cell", 0.032, 0.03, (0, 0, 0.13), c, M["glass"], bev=0.003)
    sdone((0.6, 0.0, top + 0.06), 0)
    sg.rotation_euler = (0, math.radians(80), math.radians(25))
    g = finish_station(n, before, (-1.0, -4.08, 0.0), face=Vector((-1.0, 0.0, 0.0)))
    # the view inside (built after the station, in world space under the floor; only CAM_S6_View sees it):
    # three real mirrors, coloured beads in front of a glowing disc
    vz = -3.0
    Lv, sv = 0.32, 0.06
    rcv = sv / math.sqrt(3)
    for k in range(3):
        a0 = math.pi / 2 + k * math.tau / 3
        a1 = a0 + math.tau / 3
        p0 = Vector((rcv * math.cos(a0), 0, rcv * math.sin(a0)))
        p1 = Vector((rcv * math.cos(a1), 0, rcv * math.sin(a1)))
        mid = (p0 + p1) / 2
        o = xs.box(f"S6_View_Mirror{k}", (sv * 1.05, Lv, 0.002), mid - mid.normalized() * 0.001 + Vector((0, Lv / 2, vz)),
                   C_S6_VIEW, M["chrome"], bev=0)
        o.rotation_euler = (0, -math.atan2(p1.z - p0.z, p1.x - p0.x), 0)
    view_beads = beads("S6_View_Bead", C_S6_VIEW, (0, Lv - 0.01, vz), rcv * 0.95, 70, 9, y_spread=0.004,
                       size=(0.0035, 0.0075))
    # the eyepiece: a dark plate with a round hole, so the view is a circle as in a real kaleidoscope
    eye = xs.lathe("S6_View_Eyepiece", [(rcv * 0.42, 0.0), (0.4, 0.0), (0.4, 0.002), (rcv * 0.42, 0.002), (rcv * 0.42, 0.0)],
                   C_S6_VIEW, M["print_night"], seg=64)
    eye.rotation_euler = (math.radians(-90), 0, 0)
    eye.location = (0, -0.002, vz)
    lamp_disc = xs.cyl("S6_View_Backlight", 0.06, 0.002, (0, Lv + 0.004, vz), C_S6_VIEW, xs.glow("#FFF8EC", 1.6, "Backlight"),
                       rot=(90, 0, 0), bev=0)
    # the view through the eyepiece, shown on a round screen on the panel (the last CAM_S6_View render)
    view_png = os.path.join(OUT, "renders", "CAM_S6_View.png")
    if os.path.exists(view_png):
        g_mat = bpy.data.materials.new("XRS_Screen_KaleidoscopeView")
        g_mat.use_nodes = True
        nt = g_mat.node_tree
        nt.nodes.clear()
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (0.5625, 1, 1)
        mp.inputs["Location"].default_value = (0.21875, 0, 0)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(view_png)
        tex.extension = "CLIP"
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs[0], out.inputs[0])
        scr = xs.cyl("S6_ViewScreen", 0.26, 0.004, (0.0, 0.37, 1.55), c, g_mat, rot=(90, 0, 0), seg=96, bev=0)
        scr.parent = g
        rim = xs.torus("S6_ViewScreen_Rim", 0.27, 0.014, (0.0, 0.365, 1.55), c, M["ink_metal"], rot=(90, 0, 0),
                       minor=12)
        rim.parent = g
    highlight_arrow("S6_Highlight", (0.6, 0.0, top + 0.17), C_HIGHLIGHT)
    _adopt_highlight(g)
    return g


# --------------------------------------------------------------------------- room: blinds and the display board
def blinds():
    """Roller blinds pulled most of the way down: the room dims so the beams read (owner's pick, 2026-12-18)."""
    c = lab.C["env"]
    xL = -lab.W / 2 + 0.06
    for i, yc in enumerate((-2.6, 0.0, 2.6)):
        xs.cyl(f"Blind{i}_Roller", 0.035, 1.96, (xL + 0.05, yc, 2.82), c, M["white_plastic"], rot=(90, 0, 0), bev=0.005)
        xs.box(f"Blind{i}_Cloth", (0.006, 1.9, 1.62), (xL + 0.06, yc, 2.82 - 0.81), c, M["blind"], bev=0.002)
        xs.box(f"Blind{i}_Bar", (0.02, 1.92, 0.025), (xL + 0.06, yc, 2.82 - 1.62), c, M["ink_metal"], bev=0.004)
        xs.cyl(f"Blind{i}_Pull", 0.01, 0.06, (xL + 0.07, yc, 2.82 - 1.62 - 0.05), c, M["yellow_plastic"], bev=0.002)


def display_board():
    """Back-wall display: a mirror, a torch beam in and out, the normal and two equal angle arcs. No words."""
    c = lab.C["env"]
    yf = lab.display_frame()
    zc = 1.95
    y = yf - 0.02
    xs.box("Display_Mirror", (1.6, 0.02, 0.05), (0, y, zc - 0.48), c, M["chrome"], bev=0.004)
    xs.box("Display_MirrorBack", (1.6, 0.025, 0.03), (0, y + 0.004, zc - 0.515), c, M["ink_metal"], bev=0.004)
    P = Vector((0, y - 0.01, zc - 0.45))
    inc = math.radians(38)
    a = P + Vector((-math.sin(inc), 0, math.cos(inc))) * 0.85
    b = P + Vector((math.sin(inc), 0, math.cos(inc))) * 0.85
    beam("Display_Beam", [a, P, b], c, r=0.006, halo_r=0.02)
    for k in range(8):
        z0 = P.z + 0.04 + k * 0.1
        xs.box(f"Display_Normal{k}", (0.012, 0.01, 0.05), (0, y, z0 + 0.025), c, M["print_white"], bev=0)
    for side, nm in ((-1, "In"), (1, "Out")):
        pts = [P + Vector((side * math.sin(inc * k / 12), 0, math.cos(inc * k / 12))) * 0.28 for k in range(13)]
        arc = xs.tube(f"Display_Arc_{nm}", pts, 0.005, c, M["angle_arc"], resolution=4)
        arc.visible_shadow = False


# --------------------------------------------------------------------------- cameras and per-camera states
CAMS = {
    # name: (station or None, position, target, lens); station cameras are in the station's local frame
    "CAM_Hero": (None, (0.25, -3.6, 1.62), (0.0, 1.4, 1.05), 22),
    "CAM_Overview": (None, (4.8, -4.2, 3.0), (-0.6, 0.6, 0.6), 16),
    "CAM_Learner": (None, (0.0, -1.8, 1.45), (0.0, 1.6, 1.1), 24),
    "CAM_S1": (1, (-0.85, -0.95, 1.52), (0.08, 0.02, 1.02), 26),
    "CAM_S1_Blocked": (1, (-0.85, -0.95, 1.52), (0.08, 0.02, 1.02), 26),
    "CAM_S2": (2, (0.1, -0.85, 1.78), (0.08, 0.02, 0.95), 26),
    "CAM_S3": (3, (-0.15, -0.95, 1.78), (-0.15, 0.0, 0.98), 25),
    "CAM_S4": (4, (-0.1, -0.95, 1.78), (-0.1, 0.0, 0.98), 25),
    "CAM_S5": (5, (0.05, -1.05, 1.62), (0.05, 0.08, 1.02), 25),
    "CAM_S5_Spin": (5, (0.6, -0.62, 1.3), (0.72, 0.0, 1.16), 35),
    "CAM_S6": (6, (0.05, -1.45, 1.5), (0.05, 0.1, 1.2), 25),
    "CAM_S6_View": (None, (0.0, -0.03, -3.0), (0.0, 1.0, -3.0), 22),
}
PIXI_POSES = {}


def show_for(cam):
    st = CAMS[cam][0]
    for n, coll in PIXI_POSES.items():
        coll.hide_render = not (n == st or (st is None and n == 0 and cam != "CAM_S6_View"))
    C_S1_BLOCKED.hide_render = cam != "CAM_S1_Blocked"
    C_S1_ALIGNED.hide_render = cam == "CAM_S1_Blocked"
    C_S5_SPIN.hide_render = cam != "CAM_S5_Spin"
    C_S5_STILL.hide_render = cam == "CAM_S5_Spin"
    C_HIGHLIGHT.hide_render = cam in ("CAM_S1_Blocked", "CAM_S5_Spin", "CAM_S6_View")
    SCENE.render.use_motion_blur = cam == "CAM_S5_Spin"
    SCENE.frame_set(1)
    SCENE.cycles.glossy_bounces = 32 if cam == "CAM_S6_View" else 4
    SCENE.cycles.max_bounces = 40 if cam == "CAM_S6_View" else 12


DIM = {"Ceiling_Fill": 16.8, "Window_Light": 14.4, "Sun_Windows": 0.18, "Wall_Wash_Back": 58, "Wall_Wash_Left": 36,
       "Wall_Wash_Right": 42}


def dim_room():
    """This chapter only: blinds down, the room's own light low, the walls washed and a pool of light on each bench."""
    for o in bpy.data.objects:
        for key, energy in DIM.items():
            if o.type == "LIGHT" and o.name.startswith(key):
                o.data.energy = energy
    # a pool of light on each bench: the kit is bright, the room round it falls away
    bpy.context.view_layer.update()
    for n, hgt, power in ((1, 2.4, 7), (2, 2.4, 7), (3, 2.4, 7), (4, 2.4, 7), (5, 2.4, 6), (6, 2.6, 9)):
        m = bpy.data.objects[f"S{n}_Root"].matrix_world
        o = lab.area_light(f"Bench_Pool{n}", m @ Vector((0, -0.35, hgt)), m @ Vector((0, 0.0, TOP)), power,
                           (1.0, 0.97, 0.92), 0.5)
        o.data.spread = math.radians(75)


# --------------------------------------------------------------------------- main
lab.build_room()
if not LIGHTS_UP:
    blinds()
display_board()
lab.set_dressing()
station1()
station2()
station3()
station4()
station5()
station6()
lab.finish_library()

bpy.context.view_layer.update()
PIXI_POSES[0] = lab.hero_pixi()
PIXI_POSES[1] = lab.pixi_pose(1, CAMS, "CAM_S1", 1.0, "curious", "point", side=-0.86, lift=0.7)
PIXI_POSES[2] = lab.pixi_pose(2, CAMS, "CAM_S2", 1.0, "surprised", "wave", side=-0.86, lift=0.75)
PIXI_POSES[3] = lab.pixi_pose(3, CAMS, "CAM_S3", 1.0, "curious", "point", side=-0.86, lift=0.7)
PIXI_POSES[4] = lab.pixi_pose(4, CAMS, "CAM_S4", 1.0, "happy", "wave", side=-0.86, lift=0.7)
PIXI_POSES[5] = lab.pixi_pose(5, CAMS, "CAM_S5", 1.0, "surprised", "wave", side=-0.86, lift=0.75)
PIXI_POSES[6] = lab.pixi_pose(6, CAMS, "CAM_S6", 1.0, "proud", "wave", side=-0.86, lift=0.8)

lab.build_lighting()
if not LIGHTS_UP:
    dim_room()
lab.build_cameras(CAMS)
xs.render_settings(samples=SAMPLES, exposure=-0.85)
SCENE.render.resolution_x, SCENE.render.resolution_y = 1600, 900
SCENE.render.resolution_percentage = PERCENT
SCENE.render.motion_blur_shutter = 1.0
show_for("CAM_Hero")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "light_lab.blend"))

if RENDER:
    os.makedirs(os.path.join(OUT, "renders"), exist_ok=True)
    for name in CAMS:
        if ONLY and name not in ONLY:
            continue
        show_for(name)
        SCENE.camera = bpy.data.objects[name]
        SCENE.render.filepath = os.path.join(OUT, "renders", f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("rendered", name, flush=True)
print("DONE", flush=True)
