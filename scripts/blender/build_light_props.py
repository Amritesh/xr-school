"""The equipment of the Light chapter, all 11 activities and the final mission: one GLB, one shared picture, every prop its own node.

Run by build-light-props.sh:  blender -b --python scripts/blender/build_light_props.py -- <sources_dir> <out_dir>
Follows the owner's reference PDF (light_xr_reference_images_and_prompts_classes_7_8.pdf).

Metres, Blender Z up. Light goes along +X at BEAM above the desk; the child is towards -Y. In the app that is +x, y and +z.
Every prop stands on z = 0 with its origin where the app places it. The app itself draws whatever changes: light, shadows,
clear and frosted sheets, mirror glass, the prism, the clear parts of the eye, pictures and printed names.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xrs_lab as lab  # noqa: E402
import xrs_style as xs  # noqa: E402

SOURCES, OUT = [os.path.abspath(a) for a in sys.argv[sys.argv.index("--") + 1:][:2]]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
lab.SRC = SOURCES
C = xs.collection("Props")
BEAM = 0.16
SIZE = 2048

WOOD = xs.mat("wood", "#E0A05A", "#8A4B22", 5.0, "Light")
WOOD_DARK = xs.mat("wood", "#B06A35", "#6A3515", 5.0, "Dark")
BLACK = xs.flat("#23252E")
GRIP = xs.flat("#15161C")
STEEL = xs.flat("#C4CBD8")
INK = xs.flat("#1E2A4A")
BLUE = xs.flat("#3D57C8")
WHITE = xs.flat("#FBF8F0")
ORANGE = xs.flat("#FF7A1A")
RED = xs.flat("#D8342B")
YELLOW = xs.flat("#FFC300")
CARD = xs.flat("#C99A62")
CREAM = xs.flat("#F3E7C9")
LENS = xs.flat("#5B6478")

made = {}


def prop(name, parts):
    """Joins the parts into one mesh whose origin is the world origin."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = o.data.name = name
    made[name] = o
    return o


def along_x(o):
    o.rotation_euler = (0, math.pi / 2, 0)
    return o


def drill(o, r, z, depth=0.2):
    cutter = xs.cyl("Cut", r, depth, (0, 0, z), C, None, rot=(0, 90, 0), seg=32, bev=0)
    m = o.modifiers.new("Hole", "BOOLEAN")
    m.object, m.operation, m.solver = cutter, "DIFFERENCE", "EXACT"
    bpy.context.view_layer.objects.active = o
    for mod in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter)
    for p in o.data.polygons:  # one big face with a hole shades badly when smoothed
        p.use_smooth = False
    return o


# ------------------------------------------------------------------ the LED torch on its stand; light leaves at the origin's x
body = [(0, -.215), (.017, -.215), (.0205, -.211), (.0205, -.085), (.024, -.078), (.026, -.06), (.036, -.036), (.0375, -.006),
        (.036, 0), (.031, 0), (.029, -.006), (.012, -.026), (0, -.026)]
parts = [xs.lathe("Body", body, C, BLACK, seg=36), xs.torus("Rim", .0345, .0026, (0, 0, -.001), C, STEEL, seg=36, minor=8),
         xs.lathe("Glass", [(0, -.004), (.031, -.004)], C, LENS, seg=36)]
parts += [xs.torus(f"Ridge{i}", .0207, .0022, (0, 0, -.2 + i * .013), C, GRIP, seg=32, minor=6) for i in range(6)]
for o in parts:
    x, y, z = o.location
    along_x(o)
    o.location = (z, 0, BEAM)
parts += [xs.box("Switch", (.026, .012, .008), (-.098, 0, BEAM + .022), C, ORANGE, bev=.002),
          xs.torus("Clamp", .0225, .0055, (-.1, 0, BEAM), C, GRIP, rot=(0, 90, 0), seg=32, minor=8),
          xs.cyl("Pole", .008, BEAM - .03, (-.1, 0, BEAM / 2 - .005), C, BLACK, seg=20),
          xs.cyl("Foot", .062, .014, (-.1, 0, .007), C, BLACK, seg=40, bev=.004)]
prop("Torch", parts)

# ------------------------------------------------------------------ a card with one hole
panel = drill(xs.box("Panel", (.012, .24, .27), (0, 0, .155), C, WOOD, bev=.002), .022, BEAM)
prop("Card", [panel] + [xs.torus(f"Ring{s}", .0245, .003, (s * .0065, 0, BEAM), C, INK, rot=(0, 90, 0), seg=32, minor=8) for s in (-1, 1)]
     + [xs.box("Foot", (.075, .27, .022), (0, 0, .011), C, WOOD_DARK, bev=.003), xs.box("Tab", (.03, .06, .012), (0, -.155, .006), C, WOOD_DARK, bev=.002)])

# ------------------------------------------------------------------ the white screen: its face is at x = 0
parts = [xs.box("Face", (.008, .36, .3), (.004, 0, .17), C, WHITE, bev=0)]
parts += [xs.box(f"Side{s}", (.02, .018, .336), (.007, s * .189, .17), C, WOOD, bev=.003) for s in (-1, 1)]
parts += [xs.box(f"Bar{z}", (.02, .36, .018), (.007, 0, z), C, WOOD, bev=.003) for z in (.011, .329)]
parts += [xs.box(f"Foot{s}", (.11, .022, .014), (.012, s * .15, .007), C, WOOD_DARK, bev=.003) for s in (-1, 1)]
prop("Screen", parts)

# ------------------------------------------------------------------ the toy horse, painted like a wooden toy, side on to the light
root = lab.import_model("horse_statue_01", C)
bpy.context.view_layer.update()
parts = [o for o in root.children_recursive if o.type == "MESH"]
for o in parts:
    world = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = world
horse = prop("Horse", parts)
bpy.data.objects.remove(root)
cap = horse.modifiers.new("Cap", "DECIMATE")
cap.ratio = min(1, 3000 / sum(len(p.vertices) - 2 for p in horse.data.polygons))
bpy.ops.object.modifier_apply(modifier="Cap")
co = np.array([v.co for v in horse.data.vertices])
low, high = co.min(0), co.max(0)
print("PROPS horse size", (high - low).round(3), flush=True)
if (high - low)[0] > (high - low)[1]:  # its length runs across the light
    for v in horse.data.vertices:
        v.co = (-v.co.y, v.co.x, v.co.z)
    co = np.array([v.co for v in horse.data.vertices])
    low, high = co.min(0), co.max(0)
k = .11 / (high[2] - low[2])
for v in horse.data.vertices:
    v.co = ((v.co.x - (low[0] + high[0]) / 2) * k, (v.co.y - (low[1] + high[1]) / 2) * k, (v.co.z - low[2]) * k)
long = (high[1] - low[1]) * k
horse.data.materials.clear()
for m in (ORANGE, INK, BLUE):
    horse.data.materials.append(m)
for p in horse.data.polygons:
    c = p.center
    p.material_index = 1 if c.z < .009 else 2 if abs(c.y) < long * .11 and c.z > .052 else 0
    p.use_smooth = True
prop("Block", [xs.box("Block", (.085, max(.13, long + .02), .11), (0, 0, .055), C, WOOD, bev=.004)])

# ------------------------------------------------------------------ things that do and do not give out light
shade = [(.016, .02), (.02, .018), (.05, -.04), (.048, -.04), (.018, .015)]
parts = [xs.cyl("Foot", .052, .016, (0, 0, .008), C, BLUE, seg=36, bev=.004), xs.tube("Stem", [(0, .02, .012), (0, .035, .1), (0, .012, .185)], .0055, C, STEEL, resolution=8),
         xs.lathe("Shade", shade, C, BLUE, loc=(0, -.005, .19), rot=(-32, 0, 0), seg=36)]
prop("Lamp", parts)
prop("Bulb", [xs.sphere("Bulb", .021, (0, -.017, .168), C, YELLOW, sub=0, seg=20)])
prop("Book", [xs.box("Pages", (.128, .026, .166), (.003, 0, .087), C, CREAM, bev=.001), xs.box("Spine", (.006, .038, .174), (-.064, 0, .087), C, RED, bev=.002)]
     + [xs.box(f"Cover{s}", (.138, .005, .174), (.002, s * .0165, .087), C, RED, bev=.0015) for s in (-1, 1)]
     + [xs.box("Plate", (.07, .001, .03), (.004, -.0195, .115), C, YELLOW, bev=0)])

# ------------------------------------------------------------------ the sheets and their holder, face on to the light
prop("SheetFoot", [xs.box("Foot", (.05, .26, .018), (0, 0, .009), C, WOOD_DARK, bev=.003)])
prop("SheetWood", [xs.box("Foot", (.05, .26, .018), (0, 0, .009), C, WOOD_DARK, bev=.003), xs.box("Panel", (.014, .25, .27), (0, 0, .15), C, WOOD, bev=.002)])
prop("SheetCard", [xs.box("Foot", (.05, .26, .018), (0, 0, .009), C, WOOD_DARK, bev=.003), xs.box("Panel", (.006, .25, .27), (0, 0, .15), C, CARD, bev=.001)])
prop("Holder", [xs.box("Base", (.1, .33, .016), (0, 0, .008), C, INK, bev=.004)]
     + [xs.box(f"Post{s}", (.03, .014, .09), (0, s * .15, .055), C, INK, bev=.003) for s in (-1, 1)])
parts = [xs.box("Floor", (.38, .2, .01), (0, 0, .005), C, WOOD, bev=.002)]
parts += [xs.box(f"Long{s}", (.38, .012, .032), (0, s * .1, .016), C, WOOD_DARK, bev=.003) for s in (-1, 1)]
parts += [xs.box(f"Short{s}", (.012, .2, .032), (s * .184, 0, .016), C, WOOD_DARK, bev=.003) for s in (-1, 1)]
parts += [xs.box("Plate", (.33, .006, .062), (0, -.125, .03), C, WHITE, rot=(-35, 0, 0), bev=.001)]
prop("Tray", parts)

# ------------------------------------------------------------------ the shoebox camera: front at x = 0, open on the child's side
F, B, S, LO, HI = 0, .42, .14, .02, .30
parts = [xs.box("Bottom", (B - F, 2 * S, .008), ((F + B) / 2, 0, LO), C, BLACK, bev=.001), xs.box("Top", (B - F, 2 * S, .008), ((F + B) / 2, 0, HI), C, BLACK, bev=.001),
         xs.box("Back", (.008, 2 * S, HI - LO), (B, 0, BEAM), C, BLACK, bev=.001), xs.box("Far", (B - F, .008, HI - LO), ((F + B) / 2, S, BEAM), C, BLACK, bev=.001)]
parts += [xs.box(f"FrontSide{s}", (.008, .06, HI - LO), (F, s * .11, BEAM), C, BLACK, bev=.001) for s in (-1, 1)]
parts += [xs.box(f"FrontBar{s}", (.008, .17, .06), (F, 0, BEAM + s * .11), C, BLACK, bev=.001) for s in (-1, 1)]
parts += [xs.box(f"Edge{z}", (B - F + .016, .012, .012), ((F + B) / 2, -S, z), C, WOOD, bev=.002) for z in (LO, HI)]
parts += [xs.box(f"EdgeUp{x}", (.012, .012, HI - LO), (x, -S, BEAM), C, WOOD, bev=.002) for x in (F, B)]
parts += [xs.box(f"Leg{x}", (.03, .26, .018), (x, 0, .009), C, WOOD_DARK, bev=.002) for x in (.05, .37)]
prop("PinholeBox", parts)
plate = drill(xs.box("Plate", (.006, .18, .17), (0, 0, .085), C, BLUE, bev=.001), .006, .085)
prop("PinholePlate", [plate] + [xs.torus(f"Ring{s}", .0125, .0035, (s * .003, 0, .085), C, YELLOW, rot=(0, 90, 0), seg=28, minor=8) for s in (-1, 1)])
prop("PinholeScreen", [xs.box("Paper", (.004, .22, .2), (0, 0, .11), C, WHITE, bev=0)]
     + [xs.box(f"Side{s}", (.012, .012, .22), (0, s * .112, .11), C, WOOD, bev=.002) for s in (-1, 1)]
     + [xs.box(f"Bar{z}", (.012, .224, .012), (0, 0, z), C, WOOD, bev=.002) for z in (.006, .214)])
prop("SidePanel", [xs.box("Panel", (.4, .006, .26), (0, 0, .13), C, BLACK, bev=.001), xs.box("Pull", (.06, .012, .012), (0, -.008, .2), C, WOOD, bev=.002)])
parts = [xs.box("Foot", (.08, .16, .018), (0, 0, .009), C, WOOD_DARK, bev=.003), xs.cyl("Post", .006, .07, (0, 0, .045), C, BLACK, seg=16)]
parts += [xs.box(f"Side{s}", (.014, .01, .19), (0, s * .09, BEAM), C, BLACK, bev=.002) for s in (-1, 1)]
parts += [xs.box(f"Bar{s}", (.014, .19, .01), (0, 0, BEAM + s * .09), C, BLACK, bev=.002) for s in (-1, 1)]
prop("PictureStand", parts)

# ------------------------------------------------------------------ the flat mirror on its turntable, facing the child, and a target
parts = [xs.cyl("Table", .115, .018, (0, .012, .009), C, INK, seg=48, bev=.004), xs.box("Back", (.4, .012, .3), (0, .01, .175), C, STEEL, bev=.002)]
parts += [xs.box(f"Side{s}", (.016, .026, .316), (s * .203, .006, .175), C, WOOD, bev=.003) for s in (-1, 1)]
parts += [xs.box(f"Bar{z}", (.4, .026, .016), (0, .006, z), C, WOOD, bev=.003) for z in (.025, .325)]
prop("Mirror", parts)
parts = [xs.cyl(f"Disc{i}", r, .008 + i * .0016, (0, 0, BEAM), C, m, rot=(90, 0, 0), seg=40, bev=.0006) for i, (r, m) in enumerate([(.042, WHITE), (.031, RED), (.02, WHITE), (.01, INK)])]
parts += [xs.cyl("Pole", .005, BEAM - .04, (0, 0, (BEAM - .04) / 2), C, STEEL, seg=16), xs.cyl("Foot", .036, .012, (0, 0, .006), C, INK, seg=32, bev=.003)]
prop("Target", parts)

# ------------------------------------------------------------------ 6 and 7: a small LED light box on an arm, swinging round a mirror or a slab
# Its lens is at the origin and its arm's pivot .28 further along the light, just behind it.
def ray_box():
    return [xs.box("Case", (.12, .056, .056), (-.062, 0, 0), C, INK, bev=.005), xs.box("Front", (.006, .048, .048), (-.001, 0, 0), C, STEEL, bev=.002),
            xs.box("Window", (.002, .012, .034), (.0025, 0, 0), C, YELLOW, bev=0), xs.box("Switch", (.026, .012, .008), (-.07, 0, .031), C, ORANGE, bev=.002)]


ARM = .28
prop("RayArm", ray_box() + [xs.box("Arm", (ARM + .05, .008, .018), (ARM / 2 - .025, .034, 0), C, STEEL, bev=.002), xs.cyl("Pivot", .014, .014, (ARM, .034, 0), C, YELLOW, rot=(90, 0, 0), seg=24, bev=.002)])
prop("RayBox", ray_box())
prop("Post", [xs.cyl("Pole", .008, .09, (0, 0, .045), C, BLACK, seg=20), xs.cyl("Foot", .05, .012, (0, 0, .006), C, BLACK, seg=36, bev=.004)])
prop("LawBase", [xs.box("Base", (.62, .13, .026), (0, 0, .013), C, WOOD_DARK, bev=.004), xs.box("Glass", (.5, .1, .014), (0, 0, .033), C, STEEL, bev=.001)])
prop("SurfaceStand", [xs.box("Base", (.34, .2, .02), (0, 0, .01), C, INK, bev=.004), xs.box("Top", (.2, .18, .02), (0, 0, .03), C, WOOD_DARK, bev=.003)])
SLAB = .16
prop("SlabMirror", [xs.box("Slab", (SLAB, SLAB, .01), (0, 0, .005), C, WOOD, bev=.001), xs.box("Glass", (SLAB - .016, SLAB - .016, .003), (0, 0, .0105), C, xs.flat("#CFE4F5"), bev=0)])
prop("SlabMetal", [xs.box("Slab", (SLAB, SLAB, .012), (0, 0, .006), C, xs.flat("#9AA3B2"), bev=.003)] + [xs.cyl(f"Rivet{x}{y}", .005, .003, (x * .066, y * .066, .013), C, STEEL, seg=14) for x in (-1, 1) for y in (-1, 1)])
prop("SlabCard", [xs.box("Slab", (SLAB, SLAB, .012), (0, 0, .006), C, WHITE, bev=.001)])
rng = np.random.default_rng(7)
prop("SlabRough", [xs.box("Slab", (SLAB, SLAB, .008), (0, 0, .004), C, WOOD_DARK, bev=.001)]
     + [xs.box(f"Lump{i}{j}", (.021, .021, .012), ((i - 3) * .0215, (j - 3) * .0215, .0065), C, WOOD if (i + j) % 2 else CARD, rot=tuple(rng.uniform(-24, 24, 3)), bev=0) for i in range(7) for j in range(7)])

# ------------------------------------------------------------------ 8: two hinged mirrors (hinge at the origin, faces to the child) and a kaleidoscope
for name, s in (("WingRight", 1), ("WingLeft", -1)):
    prop(name, [xs.box("Back", (.3, .008, .26), (s * .155, .006, .15), C, STEEL, bev=.001), xs.box("Top", (.308, .014, .012), (s * .155, .004, .284), C, WOOD, bev=.002),
                xs.box("Bottom", (.308, .014, .016), (s * .155, .004, .012), C, WOOD, bev=.002), xs.box("End", (.012, .014, .284), (s * .305, .004, .148), C, WOOD, bev=.002),
                xs.cyl("Hinge", .007, .28, (0, .006, .145), C, YELLOW, seg=16)])
prop("Skittle", [xs.lathe("Body", [(0, 0), (.026, 0), (.028, .006), (.022, .03), (.012, .056), (.011, .06), (0, .06)], C, RED, seg=32), xs.sphere("Head", .019, (0, 0, .074), C, YELLOW, sub=0, seg=24),
                 xs.torus("Band", .0215, .004, (0, 0, .03), C, WHITE, seg=32, minor=8)])
TIP = math.radians(28)  # the open end looks up at the child
stripes = [ORANGE, BLUE, YELLOW, xs.flat("#7A2CFF"), RED, xs.flat("#1FA84A")]
parts = [xs.cyl(f"Tube{i}", .125, .062, (0, 0, -.036 - i * .06), C, stripes[i % 6], seg=48, bev=0) for i in range(5)]
parts += [xs.torus("Rim", .122, .011, (0, 0, 0), C, INK, seg=48, minor=10), xs.torus("Turner", .128, .008, (0, 0, -.31), C, INK, seg=48, minor=10)]
for o in parts:  # from standing on end to pointing at the child, tipped up
    d = o.location.z
    o.rotation_euler = (math.pi / 2 - TIP, 0, 0)
    o.location = (0, -.08 - d * math.cos(TIP), .27 + d * math.sin(TIP))
parts += [xs.box(f"Leg{s}", (.03, .1, .1), (s * .09, .06, .05), C, WOOD_DARK, bev=.004) for s in (-1, 1)] + [xs.box("Foot", (.3, .2, .02), (0, .05, .01), C, WOOD_DARK, bev=.004)]
prop("Kaleidoscope", parts)

# ------------------------------------------------------------------ 9: what holds the prism (its middle .24 up), and a rack for seven colours
prop("PrismStand", [xs.cyl("Foot", .07, .014, (0, .075, .007), C, INK, seg=40, bev=.004), xs.cyl("Pole", .007, .24, (0, .075, .125), C, STEEL, seg=16),
                    xs.cyl("Holder", .012, .03, (0, .062, .24), C, YELLOW, rot=(90, 0, 0), seg=24, bev=.002)])
prop("Rack", [xs.box("Base", (1.08, .11, .014), (0, 0, .007), C, WOOD_DARK, bev=.003)] + [xs.box(f"Wall{i}", (.012, .1, .024), ((i - 3.5) * .15, 0, .018), C, WOOD, bev=.002) for i in range(8)])


# ------------------------------------------------------------------ 10: a friendly eye, open on the child's side; light comes in along +x
def shell(name, r_out, r_in, a0, a1, b0, b1, outside, inside, na=28, nb=28):
    """Part of a hollow ball. `a` is degrees round from the front of the eye (-x); `b` is degrees round the x axis from straight up, going away from the child."""
    bm = bmesh.new()
    grid = []
    for r in (r_out, r_in):
        grid.append([[bm.verts.new((-r * math.cos(a), r * math.sin(a) * math.sin(b), r * math.sin(a) * math.cos(b)))
                      for b in np.radians(np.linspace(b0, b1, nb + 1))] for a in np.radians(np.linspace(a0, a1, na + 1))])
    faces = []
    for layer, m in ((0, 0), (1, 1)):
        for i in range(na):
            for j in range(nb):
                q = [grid[layer][i][j], grid[layer][i + 1][j], grid[layer][i + 1][j + 1], grid[layer][i][j + 1]]
                faces.append((q if layer == 0 else q[::-1], m))
    for i in range(na):
        for j in (0, nb):
            faces.append(([grid[0][i][j], grid[1][i][j], grid[1][i + 1][j], grid[0][i + 1][j]], 0))
    for j in range(nb):
        for i in (0, na):
            faces.append(([grid[0][i][j], grid[0][i][j + 1], grid[1][i][j + 1], grid[1][i][j]], 0))
    for q, m in faces:
        f = bm.faces.new(q)
        f.material_index, f.smooth = m, True
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    for m in (outside, inside):
        mesh.materials.append(m)
    C.objects.link(o)
    return o


# The ball's middle is its origin here; the app lifts it. Its stand reaches down to the desk .18 below.
prop("EyeBall", [shell("Ball", .15, .141, 34, 176, 0, 180, WHITE, xs.flat("#FFE2C2")), xs.cyl("Neck", .02, .05, (0, .03, -.155), C, INK, seg=24), xs.cyl("Foot", .095, .014, (0, .03, -.173), C, INK, seg=44, bev=.004)])
prop("Retina", [shell("Lining", .1405, .134, 88, 175, 2, 178, xs.flat("#FF9A4D"), xs.flat("#FF9A4D"), 18, 24)])
prop("Nerve", [xs.tube("Cord", [(0, 0, 0), (.05, 0, -.004), (.11, 0, -.02)], .017, C, xs.flat("#FFD166"), resolution=8), xs.torus("Collar", .019, .006, (.004, 0, 0), C, ORANGE, rot=(0, 90, 0), seg=28, minor=8)])

# ------------------------------------------------------------------ 11: habit cards, a board for raised dots and letter tiles; 12: a small mirror
prop("HabitCard", [xs.box("Panel", (.16, .008, .16), (0, 0, .1), C, WHITE, bev=.002), xs.box("Foot", (.1, .06, .016), (0, 0, .008), C, WOOD_DARK, bev=.003)])
LEAN = 35
prop("BrailleBoard", [xs.box("Face", (1.0, .17, .014), (0, 0, .06), C, CREAM, rot=(LEAN, 0, 0), bev=.003), xs.box("Prop", (.96, .02, .09), (0, .055, .045), C, WOOD_DARK, bev=.003), xs.box("Base", (1.0, .2, .012), (0, 0, .006), C, WOOD_DARK, bev=.003)])
prop("Slot", [xs.box("Slot", (.1, .09, .006), (0, 0, .003), C, INK, bev=.002)])
prop("Tile", [xs.box("Tile", (.074, .064, .018), (0, 0, .022), C, WHITE, rot=(LEAN, 0, 0), bev=.003), xs.box("Under", (.07, .04, .014), (0, .006, .007), C, WOOD, bev=.002)])
prop("SmallMirror", [xs.box("Back", (.15, .008, .2), (0, .006, .16), C, WOOD, bev=.002), xs.box("Glass", (.138, .003, .188), (0, .0005, .16), C, xs.flat("#CFE4F5"), bev=0),
                     xs.cyl("Pole", .007, .06, (0, .006, .04), C, STEEL, seg=16), xs.cyl("Foot", .05, .014, (0, .006, .007), C, INK, seg=40, bev=.004)])

# ------------------------------------------------------------------ one shared picture: paint times soft contact shade
props = list(made.values())
for i, o in enumerate(props):
    o.location.x = i * 3.0  # far apart, so nothing shades its neighbour
    for layer in list(o.data.uv_layers)[1:]:
        o.data.uv_layers.remove(layer)
    bake = o.data.uv_layers.new(name="Bake")
    o.data.uv_layers.active = bake
    bake.active_render = True
bpy.ops.object.select_all(action="DESELECT")
for o in props:
    o.select_set(True)
bpy.context.view_layer.objects.active = props[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.001)
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.0015)
bpy.ops.object.mode_set(mode="OBJECT")

scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.world = bpy.data.worlds.new("W")
scene.world.light_settings.distance = 0.12
b = scene.render.bake
b.margin = 4
pixels = {}
for kind in ("DIFFUSE", "AO"):
    img = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True)
    for m in {s.material for o in props for s in o.material_slots if s.material}:
        node = m.node_tree.nodes.get("BAKE") or m.node_tree.nodes.new("ShaderNodeTexImage")
        node.name, node.image = "BAKE", img
        m.node_tree.nodes.active = node
    if kind == "DIFFUSE":
        b.use_pass_direct = b.use_pass_indirect = False
        b.use_pass_color = True
    bpy.ops.object.bake(type=kind)
    px = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(px)
    pixels[kind] = px.reshape(-1, 4)
shade = .42 + .58 * pixels["AO"][:, :1]
out = np.ones((SIZE * SIZE, 4), np.float32)
lin = np.clip(pixels["DIFFUSE"][:, :3] * shade, 0, 1)
out[:, :3] = np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055)
final = bpy.data.images.new("LightProps", SIZE, SIZE)
final.pixels.foreach_set(out.ravel())
final.filepath_raw = os.path.join(OUT, "light-props.png")
final.file_format = "PNG"
final.save()

done = bpy.data.materials.new("MAT_LightProps")
done.use_nodes = True
tex = done.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(final.filepath_raw)
done.node_tree.links.new(tex.outputs[0], done.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
for o in props:
    o.location.x = 0
    o.data.materials.clear()
    o.data.materials.append(done)
    for p in o.data.polygons:
        p.material_index = 0
    for layer in [x.name for x in o.data.uv_layers if x.name != "Bake"]:
        o.data.uv_layers.remove(o.data.uv_layers[layer])
    for layer in list(o.data.color_attributes):
        o.data.color_attributes.remove(layer)
    o.data.calc_loop_triangles()
    print("PROPS", o.name, len(o.data.loop_triangles), [round(d, 3) for d in o.dimensions], flush=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "light-props.glb"), export_format="GLB", use_selection=True, export_yup=True,
                          export_image_format="WEBP", export_image_quality=88, export_cameras=False, export_lights=False)

# a look at everything together, for the person building this
if "--look" not in sys.argv:
    sys.exit(0)
for i, o in enumerate(props):
    o.location = ((i % 10) * .5 - 2.25, 1.2 - (i // 10) * .65, 0)
    o.rotation_euler.z = -.5
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.8, .85, 1, 1)
lab.C.setdefault("lc", C)
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy, sun.rotation_euler = 3, (.6, -.4, 0)
C.objects.link(sun)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
C.objects.link(cam)
cam.location = (0, -4.2, 2.3)
cam.rotation_euler = (Vector((0, -.7, .05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 30
scene.camera = cam
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 1600, 900, 24
scene.render.filepath = os.path.join(OUT, "props.png")
bpy.ops.render.render(write_still=True)
print("PROPS done", flush=True)
