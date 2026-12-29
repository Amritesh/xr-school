"""Activity stills for the hill lake: every stop as start, action and result (see build_light_world.py --steps).

Rays are traced, not placed by eye: the lake, hand mirror, cooker and raindrop all use the law of reflection (and
Snell's law in the drop), also in the "not yet" pictures, so a wrong setting misses for the right reason.
"""
import math
import random

import bpy
import xrs_style as xs
from mathutils import Matrix, Vector

UP = Vector((0, 0, 1))
FRAMES = []  # dict(id, cam, col, hide, bow)


def build(g):
    C, M, SUN, GROUND = g["C"], g["M"], g["SUN"], g["GROUND"]
    rod, mesh, aim, beam, height = g["rod"], g["mesh"], g["aim"], g["beam"], g["height"]
    glove, cuff = xs.flat("#FFF3DC", "Glove", .7), xs.mat("fabric", "#1F6FD0", label="Sleeve")
    leafm, petal = M["leaf"], xs.mat("plastic", "#FFC300", label="Gold")
    bamboo = xs.flat("#D9B45A", "Bamboo", .6)

    def frame(fid, cam, pixi=None, hide=(), bow=True):
        """cam: (position, target, lens). pixi: (side, lift, depth, face, pose), as in CAMS."""
        c = xs.collection("Step_" + fid, g["ROOT"])
        C["Highlight"] = c
        pos, tgt, lens = Vector(cam[0]), Vector(cam[1]), cam[2]
        d = bpy.data.cameras.new("Step_" + fid)
        d.lens, d.clip_start, d.clip_end = lens, .01, 900
        o = bpy.data.objects.new("CamStep_" + fid, d)
        C["Rig"].objects.link(o)
        fwd = (tgt - pos).normalized()
        o.location, o.rotation_euler = pos, fwd.to_track_quat("-Z", "Y").to_euler()
        right = fwd.cross(UP).normalized()
        up = right.cross(fwd)
        half = 18 / lens

        def view(side, lift, depth):
            """A point by its place in the picture: side and lift run -1..1, depth in metres."""
            return pos + fwd * depth + right * side * half * depth + up * lift * half * .5625 * depth

        if pixi and (not g["ONLY"] or fid in g["ONLY"]):
            side, lift, depth, expr, pose = pixi
            xs.build_pixi(c, view(side, lift, depth), face_towards=pos, expr=expr, pose=pose, name="PixiStep_" + fid)
        FRAMES.append(dict(id=fid, cam=o, col=c, hide=tuple(hide), bow=bow, pos=pos))
        return c, view, (fwd, right, up)

    def oriented(o, m3, loc):
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion, o.location = m3.to_quaternion(), loc
        return o

    def hand(c, p, axis, wrist, s=1.0):
        """The child's gloved hand closed round a bar at p. axis: the bar's direction; wrist: towards the arm."""
        p, z = Vector(p), Vector(axis).normalized()
        x = Vector(wrist)
        x = (x - z * x.dot(z)).normalized()
        y = z.cross(x)

        def at(a, r, h):
            return p + (x * math.cos(a) * r + y * math.sin(a) * r + z * h) * s

        for i in range(4):
            xs.tube("Hand_Finger", [at(math.radians(a), .034, -.036 + i * .024) for a in (35, 90, 150, 205, 250)], .0125 * s, c, glove)
            xs.sphere("Hand_Tip", .0125 * s, at(math.radians(250), .034, -.036 + i * .024), c, glove, sub=0, seg=16)
        xs.tube("Hand_Thumb", [at(math.radians(a), .036, .03) for a in (-30, -80, -130, -165)], .0145 * s, c, glove)
        xs.sphere("Hand_ThumbTip", .0145 * s, at(math.radians(-165), .036, .03), c, glove, sub=0, seg=16)
        oriented(xs.sphere("Hand_Palm", 1, (0, 0, 0), c, glove, scale=(.03 * s, .034 * s, .052 * s)), Matrix((x, y, z)).transposed(), p + x * .046 * s)
        rod("Hand_Wrist", p + x * .06 * s, p + x * .13 * s, .029 * s, c, glove)
        rod("Hand_Cuff", p + x * .115 * s, p + x * .145 * s, .042 * s, c, M["white"])
        rod("Hand_Sleeve", p + x * .14 * s, p + x * .7 * s, .038 * s, c, cuff)

    def marker(name, tip, scale, f):
        g["arrow"](name, Vector(tip), scale, f["pos"])

    # ------------------------------------------------------------------ 1 grove: block the light, then bend it
    gc = Vector((-11.9, -1.0, 2.65))
    gd = Vector((math.cos(math.radians(127)), math.sin(math.radians(127)), -.09))
    gcam = (gc, gc + gd * 5, 21)
    P = gc + Vector((gd.x, gd.y, 0)) * 1.45 + Vector((.05, .03, -.22))  # where the near beam crosses the child's reach
    FL = Vector((-14.35, .75, GROUND + .95))  # the flower's head
    ends = [Vector((x, y, GROUND + .03)) for x, y in ((-17.4, 3.9), (-19.6, 6.4), (-16.2, 6.6), (-14.0, 6.9))]
    hide = ("Umbrella",)

    def sunbeam(c, a, b, spot=True):
        rod("StepBeam", a, b, .055, c, M["sunbeam"], 24).visible_shadow = False
        rod("StepBeamCore", a, b, .016, c, M["beam"], 12).visible_shadow = False
        if spot:
            d = xs.cyl("StepSpot", .13, .006, a, c, M["spot"], bev=0)
            d.scale = (1, 1 / math.sin(g["ALT"]), 1)

    def umbrella(c, apex, axis, hand_at=None):
        prof = [(r * .62, h * .62) for r, h in [(0, .3), (.2, .285), (.42, .22), (.6, .12), (.7, 0), (.69, 0), (.59, .105), (.41, .2), (.2, .265), (0, .28)]]
        o = xs.lathe("StepUmbrella", prof, c, M["cloth_red"], seg=8)
        aim(o, (0, 0, 1), axis)
        o.location = apex - Vector(axis) * .186
        end = apex - Vector(axis) * .72
        rod("StepUmbrella_Stick", apex, end, .009, c, M["steel"])
        rod("StepUmbrella_Grip", end + Vector(axis) * .1, end, .017, c, M["wood"])
        return end

    def fill(c):
        """The grove is in deep shade: a soft light from behind the child keeps the flower and hands readable."""
        d = bpy.data.lights.new("Step_Fill", "AREA")
        d.energy, d.size, d.color = 55, 2.5, (1, .96, .88)
        o = bpy.data.objects.new("Step_Fill", d)
        c.objects.link(o)
        o.location = gc + Vector((.5, -.6, .8))
        aim(o, (0, 0, -1), FL - o.location)

    def flower(c, opened, face):
        fill(c)
        foot = Vector((FL.x, FL.y, height(FL.x, FL.y)))
        head = FL if opened else FL + Vector((0, 0, -.12)) + face * .1
        xs.tube("Flower_Stem", [foot, foot.lerp(FL, .55), FL - face * .06 - Vector((0, 0, .05)) if opened else FL + Vector((0, 0, .06)), head - face * .03 if opened else head], .02, c, leafm)
        n = (face if opened else (face + Vector((0, 0, -1.5))).normalized())
        a = n.cross(UP).normalized()
        b = a.cross(n)
        for s in (-1, 1):
            q = foot.lerp(FL, .45)
            oriented(xs.sphere("Flower_Leaf", 1, (0, 0, 0), c, leafm, scale=(.2, .09, .015)),
                     Matrix((a * s, n, UP)).transposed(), q + a * s * .18)
        if not opened:
            xs.sphere("Flower_Bud", .09, head, c, leafm)
        for i in range(16):
            t = math.tau * i / 16
            rad = a * math.cos(t) + b * math.sin(t)
            d = rad if opened else (rad * .3 + n).normalized()
            w = n if opened else rad
            m3 = Matrix((d, w.cross(d).normalized(), w)).transposed()
            oriented(xs.sphere("Flower_Petal", 1, (0, 0, 0), c, petal, scale=(.12, .045, .012), sub=0, seg=20), m3,
                     head + (d * .2 if opened else d * .13 + rad * .05))
        if opened:
            o = xs.sphere("Flower_Eye", .13, head, c, M["bark"], scale=(1, 1, .35))
            aim(o, (0, 0, 1), n)

    face = (P - FL).normalized()
    ground_end = P - SUN * ((P.z - GROUND - .03) / SUN.z)

    c, v, _ = frame("1a", gcam, (.62, .2, 1.8, "curious", "point"), hide)
    for e in ends:
        sunbeam(c, e, e + SUN * 14)
    sunbeam(c, ground_end, ground_end + SUN * 14)
    flower(c, False, face)
    lying = Vector((-13.15, .55, GROUND + .32))
    umbrella(c, lying, Vector((.45, -.72, .52)).normalized())
    marker("Arrow_1a", lying + Vector((0, 0, .42)), 1.6, FRAMES[-1])

    c, v, ax = frame("1b", gcam, (.62, .2, 1.8, "surprised", "rest"), hide)
    for e in ends:
        sunbeam(c, e, e + SUN * 14)
    sunbeam(c, P + SUN * .01, P + SUN * 14, spot=False)
    flower(c, False, face)
    end = umbrella(c, P, SUN)
    hand(c, end + SUN * .05, SUN, gc + Vector((.25, -.1, -.75)) - end, 1.0)

    c, v, ax = frame("1c", gcam, (.62, .2, 1.8, "proud", "wave"), hide)
    for e in ends:
        sunbeam(c, e, e + SUN * 14)
    n = (SUN + (FL - P).normalized()).normalized()
    assert abs(SUN.angle(n) - (FL - P).angle(n)) < 1e-4
    sunbeam(c, P + SUN * .005, P + SUN * 14, spot=False)
    sunbeam(c, P, FL + face * .06, spot=False)
    aim(xs.cyl("Step_HandMirror", .15, .008, P - n * .004, c, M["mirror"], bev=0), (0, 0, 1), n)
    aim(xs.torus("Step_HandMirror_Rim", .155, .014, P - n * .006, c, M["orange"]), (0, 0, 1), n)
    aim(xs.cyl("Step_HandMirror_Back", .15, .01, P - n * .014, c, M["orange"], bev=0), (0, 0, 1), n)
    down = (-UP + n * n.z).normalized()
    rod("Step_HandMirror_Handle", P + down * .16, P + down * .34, .015, c, M["orange"])
    hand(c, P + down * .27, down, gc + Vector((.25, -.1, -.75)) - P, 1.0)
    flower(c, True, face)

    # ------------------------------------------------------------------ 2 lake: find the bounce point
    EYE = g["EYE"]
    top = Vector((-4.3, 16.6, 3.0))
    lcam = g["CAMS"]["CAM_Lake"][:3]
    right_t = top.z / (top.z + EYE.z)

    def fishing(fid, t, rays):
        c, v, ax = frame(fid, lcam)
        xs.build_pixi(c, EYE + Vector((.12, 0, 0)), face_towards=(-3, 13, 1.6), expr={"2a": "curious", "2b": "careful", "2c": "proud"}[fid],
                      pose="wave" if fid == "2c" else "rest", name="PixiStep_" + fid)
        hit = Vector((top.x + (EYE.x - top.x) * t, top.y + (EYE.y - top.y) * t, .01))
        for q in (0.25, .5):
            xs.torus("Step_Ripple", q, .01, hit, c, M["line"])
        xs.sphere("Step_Float", .11, hit + Vector((0, 0, .03)), c, M["orange"])
        xs.sphere("Step_FloatTop", .085, hit + Vector((0, 0, .1)), c, M["white"])
        tip, grip = hit + Vector((-.35, -.5, 2.0)), v(.52, -.62, .85)
        mid = grip.lerp(tip, .55) + Vector((0, 0, .28))
        xs.tube("Step_Rod", [grip - (mid - grip).normalized() * .12, grip, mid, tip], .012, c, bamboo)
        xs.tube("Step_Line", [tip, tip.lerp(hit, .5) + Vector((0, 0, -.1)), hit + Vector((0, 0, .15))], .004, c, M["line"])
        hand(c, grip, mid - grip, ax[1] * .5 - ax[2] * .7 - ax[0] * .4, .85)
        if rays:
            along = (EYE - top).to_2d().normalized()
            L1 = (hit - top).to_2d().length
            slope = top.z / L1
            a_in = math.atan(slope)
            L2 = (EYE - hit).to_2d().length + (0 if abs(t - right_t) < 1e-6 else .5)
            out = hit + Vector((along.x * L2, along.y * L2, slope * L2))
            if abs(t - right_t) < 1e-6:
                assert (out - EYE).length < .05, (out, EYE)
            beam("StepRay", [top, hit, out], c, .018, .06)
            for q in range(7):
                rod("Step_Normal", hit + Vector((0, 0, .2 + q * .3)), hit + Vector((0, 0, .36 + q * .3)), .014, c, M["line"])
            for sgn in (-1, 1):
                pts = [hit + Vector((sgn * along.x * math.sin(a), sgn * along.y * math.sin(a), math.cos(a))) * 1.1
                       for a in [i / 14 * (math.pi / 2 - a_in) for i in range(15)]]
                xs.tube("Step_Angle", pts, .014, c, M["beam"]).visible_shadow = False
        else:
            marker("Arrow_" + fid, hit + Vector((0, 0, .5)), 2.6, FRAMES[-1])

    fishing("2a", .36, False)
    fishing("2b", .47, True)
    fishing("2c", right_t, True)

    # ------------------------------------------------------------------ 3 bend: turn the road mirror
    g["rock"]("Bend_Rock3", (18.9, -7.4, GROUND + .3), (2.6, 2.5, 4.1), C["Bend"], 8)
    busroot = bpy.data.objects["Bus"]
    busroot.location = (26.6, -2.7, GROUND + .09)
    RM = g["ROADMIRROR"].copy()
    bpos = Vector((11.2, -11.2, GROUND + 1.45))  # on the grass verge, never on the road
    bcam = (bpos, RM + Vector((1.1, 0, -.75)), 52)
    n0 = ((bpos - RM).normalized() + (Vector((22.9, -2.9, GROUND + 1.5)) - RM).normalized()).normalized()
    for fid, off, px in (("3a", -38, (.66, .1, 1.7, "curious", "point")), ("3b", -17, (.66, .1, 1.7, "careful", "point")),
                         ("3c", 0, (.66, .1, 1.7, "surprised", "wave"))):
        c, v, ax = frame(fid, bcam, px, ("Bend_Mirror",))
        n = Matrix.Rotation(math.radians(off), 3, "Z") @ n0
        g["cap_mirror"]("Step_RoadMirror", c, RM, n, 4.2, .8, M["mirror"])
        aim(xs.torus("Step_RoadMirror_Rim", .82, .06, RM - n * .11, c, M["orange"]), (0, 0, 1), n)
        aim(xs.cyl("Step_RoadMirror_Back", .8, .05, RM - n * .17, c, M["orange"], bev=.01), (0, 0, 1), n)
        w = v(-.42, -.62, .95)  # the turning wheel beside the child
        rod("Step_WheelPost", Vector((w.x, w.y, GROUND)), w, .03, c, M["ink"])
        xs.torus("Step_Wheel", .15, .016, w, c, M["orange"])
        xs.cyl("Step_WheelHub", .035, .04, w, c, M["ink"], bev=.005)
        d = bpy.data.lights.new("Step_BusFill", "AREA")  # the rock shades the road here; keep the bus readable
        d.energy, d.size = 900, 4
        o = bpy.data.objects.new("Step_BusFill", d)
        c.objects.link(o)
        o.location = (17.5, 1.5, GROUND + 5)
        aim(o, (0, 0, -1), Vector((23, -2.8, GROUND + 1.5)) - o.location)
        turn = math.radians(off * 2.4 - 60)
        for k in range(3):
            a = turn + math.tau * k / 3
            rod("Step_Spoke", w, w + Vector((math.cos(a), math.sin(a), 0)) * .15, .009, c, M["orange"])
        if fid == "3a":
            marker("Arrow_3a", w + Vector((0, 0, .05)), .42, FRAMES[-1])
        else:
            q = w + (ax[1] * .6 - ax[0]).normalized() * .15
            hand(c, q, (q - w).cross(UP), ax[1] * .2 - ax[0] * .7 - UP * .5, .95)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    seen = 0
    for x in (-1, 0, 1):
        for z in (.7, 1.6, 2.8):  # is the bus really hidden from the child?
            q = busroot.matrix_world @ Vector((x, 3.9, z))
            ok, *_r, ob, _m = bpy.context.scene.ray_cast(dg, bpos, (q - bpos).normalized(), distance=(q - bpos).length - .05)
            seen += not (ok and "Rock" in ob.name)
    print("bus points the child can see directly:", seen, "of 9", flush=True)

    # ------------------------------------------------------------------ 4 ambulance: tilt the scooter mirror
    c, v, _ = frame("4a", ((14.9, -20.9, GROUND + 1.45), (13.75, -24.1, GROUND + 1.12), 34), (.62, .1, 1.7, "curious", "point"), ())
    marker("Arrow_4a", (13.7, -24.02, GROUND + 1.42), 1.6, FRAMES[-1])
    x, y, z = g["SCOOT"]
    ctr = Vector((x + .4, y + .62, z + 1.34))
    eye, word = Vector(g["CAMS"]["CAM_Ambulance"][0]), Vector((13.7, -24.05, GROUND + 1.2))
    n0 = ((eye - ctr).normalized() + (word - ctr).normalized()).normalized()
    side = n0.cross(UP).normalized()
    for fid, tilt, face_ in (("4b", 17, "careful"), ("4c", 0, "proud")):
        c, v, ax = frame(fid, (eye, g["CAMS"]["CAM_Ambulance"][1], 30), (-.76, .3, 1.4, face_, "point" if tilt else "wave"),
                         ("Scoot_Mirror", "Arrow_Amb"))
        for s in (-1, 1):
            cc = ctr if s > 0 else ctr - Vector((.8, 0, 0))
            m0 = ((eye - cc).normalized() + (word - cc).normalized()).normalized()
            n = Matrix.Rotation(math.radians(tilt), 3, side) @ m0
            h = n.cross(UP).normalized()
            R = Matrix((-h, UP - n * n.z, n)).transposed()
            R.col[1] = R.col[1].normalized()
            for nm, sz, off, m in (("Step_MirrorBack", (.3, .19, .03), -.018, M["teal"]), ("Step_ScootMirror", (.27, .16, .004), .001, M["mirror"])):
                o = xs.box(nm, sz, (0, 0, 0), c, m, bev=.012 if off < 0 else 0)
                oriented(o, R, cc + n * off)
            if s > 0 and tilt:
                hand(c, cc - h * -.165 if (h.dot(ax[1]) > 0) else cc - h * .165, UP, ax[1] * .8 - UP * .6 - ax[0] * .5, .8)

    # ------------------------------------------------------------------ 5 cooker: turn the dish to the sun
    D, f, a = g["DISH"], .62, .78
    pot = D + SUN * f
    kpos = Vector((-2.35, -3.75, GROUND + 1.42))
    kcam = (kpos, (-4.5, -2.75, GROUND + 1.12), 21)
    hinge = SUN.cross(UP).normalized()
    for fid, tilt, px in (("5a", 38, (-.72, .2, 1.6, "curious", "point")), ("5b", 13, (-.72, .2, 1.6, "careful", "point")),
                          ("5c", 0, (-.72, .2, 1.6, "proud", "wave"))):
        c, v, ax = frame(fid, kcam, px, ("Cooker_", "Kettle_"))
        A = Matrix.Rotation(math.radians(tilt), 3, hinge) @ SUN
        if A.z < SUN.z - 1e-6:
            A = Matrix.Rotation(math.radians(-tilt), 3, hinge) @ SUN
        R = Matrix((hinge, A.cross(hinge).normalized(), A)).transposed()

        def w(x, y, zz):
            return D + R @ Vector((x, y, zz))

        o = xs.lathe("StepDish", [(a * i / 32, (a * i / 32) ** 2 / (4 * f)) for i in range(33)], c, M["mirror"], seg=96)
        oriented(o, R, D)
        t = o.modifiers.new("Thick", "SOLIDIFY")
        t.thickness, t.offset = .012, 1
        oriented(xs.torus("StepDish_Rim", a, .02, (0, 0, 0), c, M["ink"]), R, w(0, 0, a * a / (4 * f)))
        for k, yy in enumerate((-.66, -.4, .4, .66)):
            hit = w(0, yy, yy * yy / (4 * f) + .004)
            nn = (R @ Vector((0, -yy / (2 * f), 1))).normalized()
            out = (2 * SUN.dot(nn) * nn - SUN).normalized()
            if tilt:
                last = hit + out * 1.25
            else:
                assert (hit + out * (pot - hit).length - pot).length < .02
                last = pot - out * .1
            beam(f"StepSun{k}", [hit + SUN * 2.3, hit, last], c, .008, .026)
        base = pot + Vector((0, 0, -.1))
        g["kettle"](c, base, 1.05)
        xs.torus("Step_Ring", .1, .009, base, c, M["ink"])
        for s in (-1, 1):
            ex = D.x + s * .95
            rod("Step_Leg", (ex, pot.y, GROUND), (ex, pot.y, base.z), .018, c, M["ink"])
            rod("Step_Arm", (ex, pot.y, base.z), (pot.x + s * .1, pot.y, base.z), .013, c, M["ink"])
            rod("Step_Foot", (ex, pot.y - .4, GROUND + .02), (ex, D.y + .55, GROUND + .02), .018, c, M["ink"])
            rod("Step_Stay", (ex, D.y + .5, GROUND + .02), (D.x + s * .6, D.y + .12, D.z + .1), .016, c, M["ink"])
        ring = [w(a * math.cos(q), a * math.sin(q), a * a / (4 * f)) for q in [math.tau * i / 48 for i in range(48)]]
        i = min(range(48), key=lambda j: (ring[j] - kpos).length)
        if fid == "5a":
            marker("Arrow_5a", ring[i] + Vector((0, 0, .06)), 1.4, FRAMES[-1])
        elif fid == "5b":
            hand(c, ring[i], ring[(i + 1) % 48] - ring[i - 1], kpos + Vector((.1, 0, -.6)) - ring[i], 1.1)
        else:
            sp = base + Vector((0, -.22, .2))
            for j in range(9):
                r = .02 + j * .012
                xs.sphere("Step_Steam", r, sp + Vector((.03 * math.sin(j * 1.7), -.02 * j - .02 * math.cos(j * 2.1), .055 * j)), c,
                          xs.beam_halo("#FFFFFF", 1.0, "Steam"), sub=0, seg=20).visible_shadow = False

    # ------------------------------------------------------------------ 6 dewdrop: roll a drop to the tip, look in
    DROP = g["DROP"]
    dpos = DROP + Vector((.1, -.5, .42))
    dcam = (dpos, DROP + Vector((-.06, .07, .02)), 30)
    for fid, lift, t, px in (("6a", -26, .2, (.66, .15, 1.1, "curious", "point")), ("6b", -6, .055, (.66, .15, 1.1, "surprised", "point"))):
        c, v, ax = frame(fid, dcam, px, ("Dewdrop", "Leaf_Hero", "Leaf_Bead"))
        place = g["taro_leaf"](c, DROP, 1.0, .34, "StepLeaf")
        leaf = next(o for o in c.objects if o.name.startswith("StepLeaf") and "Stem" not in o.name)
        joint = place @ Vector((0, .34 * .72, .34 * .04))
        axis = (place.to_3x3() @ Vector((1, 0, 0))).normalized()
        T = Matrix.Translation(joint) @ Matrix.Rotation(math.radians(lift), 4, axis) @ Matrix.Translation(-joint)
        leaf.matrix_world = T
        for u, tt, r in ((0, t, .015), (.045, .16, .006), (-.05, .19, .008), (.03, .26, .006)):
            q = T @ place @ Vector((u, tt, .34 * .05 * math.sin(tt / .34 * 2.6) + r * .7))
            o = xs.sphere("Step_Drop", r, q, c, M["drop"], scale=(1, 1, .85), sub=1)
            if r > .01:
                big = q
        if fid == "6a":
            marker("Arrow_6a", big + Vector((0, 0, .03)), .42, FRAMES[-1])
        else:
            q = min((T @ place @ Vector((e, .2, .012)) for e in (.125, -.125)), key=lambda e: (e - dpos).length)
            hand(c, q, (T @ place).to_3x3() @ Vector((0, 1, 0)), ax[1] * -.5 - ax[2] * .8 - ax[0] * .7, .55)
    p6, t6, l6, _ = g["CAMS"]["CAM_Dewdrop"]
    c, v, ax = frame("6c", (p6, t6, l6), None, ())
    dd = FRAMES[-1]["cam"].data
    dd.dof.use_dof, dd.dof.focus_distance, dd.dof.aperture_fstop = True, .115, 22

    # ------------------------------------------------------------------ 7 rainbow: make one yourself
    for x, y, s in ((-7, -27, 1.1), (4, -33, 1.2), (12, -40, 1), (-16, -34, 1.2), (-2, -44, 1.3), (22, -38, 1.1)):
        g["broad"](g["KIT"], C["Land"], x, y, s)
    rpos = Vector((2.0, 7.0, GROUND + 1.45))
    mist = xs.glow("#EAF6FF", .95, "Mist")

    def drops(c, pts, r):
        verts, faces = [], []
        for p in pts:
            k, s = len(verts), r * random.uniform(.6, 1.4)
            verts += [p + Vector(d) * s for d in ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1.3), (0, 0, -1.3))]
            faces += [(k + i, k + (i + 1) % 4, k + 4) for i in range(4)] + [(k + (i + 1) % 4, k + i, k + 5) for i in range(4)]
        mesh("Step_Mist", verts, faces, c, mist).visible_shadow = False

    def sprayer(c, grip, aim_at, ax):
        """A plant sprayer held upright, its nozzle towards aim_at."""
        d = (Vector(aim_at) - grip).normalized()
        flat = Vector((d.x, d.y, 0)).normalized()
        xs.lathe("Step_Bottle", [(0, 0), (.055, 0), (.06, .02), (.06, .11), (.03, .15), (.022, .16), (0, .16)], c,
                 xs.mat("plastic", "#2FB6C8", label="Bottle"), loc=grip - Vector((0, 0, .21)))
        rod("Step_BottleNeck", grip - Vector((0, 0, .055)), grip + Vector((0, 0, .07)), .02, c, M["white"])
        rod("Step_BottleHead", grip + Vector((0, 0, .075)) - flat * .035, grip + Vector((0, 0, .075)) + flat * .075, .02, c, M["orange"])
        nozzle = grip + Vector((0, 0, .075)) + flat * .09
        hand(c, grip, UP, ax[1] * .35 - ax[0] * .9 - ax[2] * .5, 1.0)
        return nozzle

    # a: facing the sun: a mist, no colours
    c, v, ax = frame("7a", (rpos, rpos + Vector((SUN.x, SUN.y, .13)) * 5, 21), (-.66, -.1, 1.7, "curious", "point"), (), bow=False)
    noz = sprayer(c, v(.36, -.55, .75), v(0, .1, 2), ax)
    drops(c, [noz.lerp(v(random.gauss(0, .22), random.gauss(.12, .28), random.uniform(1.4, 2.2)), random.random() ** .6) for _ in range(1500)], .0035)
    xs.sphere("Step_Sun", 11, rpos + SUN * 420, c, xs.glow("#FFF6D8", 6.0, "SunDisc"), sub=1).visible_shadow = False

    # b: sun behind: the colours appear, at 40.6 to 42.4 degrees round the point opposite the sun
    c, v, ax = frame("7b", (rpos, rpos + Vector((.1, 1, .07)) * 5, 21), (-.68, -.25, 1.8, "surprised", "point"), ("Rain",), bow=False)
    axis = -SUN
    u = axis.cross(UP).normalized()
    vv = u.cross(axis).normalized()

    def on_cone(ang, a_, d):
        th = math.radians(ang)
        return rpos + (axis * math.cos(th) + (u * math.cos(a_) + vv * math.sin(a_)) * math.sin(th)) * d

    noz = sprayer(c, v(.5, -.6, .75), v(.1, .1, 2), ax)
    cloud = [on_cone(random.gauss(40.5, 5), math.radians(random.gauss(80, 17)), random.uniform(1.3, 2.3)) for _ in range(5200)]
    drops(c, cloud + [noz.lerp(random.choice(cloud), random.random()) for _ in range(1600)], .003)
    g["rainbow"](rpos)  # makes sure the shared bow material exists
    stops = [(40.3, xs.SPECTRUM[0], 0)] + [(40.6 + 1.8 * i / 6, q, 1) for i, q in enumerate(xs.SPECTRUM)] + [(42.8, xs.SPECTRUM[-1], 0)]
    seg, verts, cols, faces = 60, [], [], []
    for ang, col, al in stops:
        for i in range(seg + 1):
            t = i / seg
            verts.append(on_cone(ang, math.radians(44 + 74 * t), 1.8))
            k = xs.rgba(col)
            cols.append((k[0], k[1], k[2], al * 1.5 * math.sin(math.pi * t) ** .7))
    for j in range(len(stops) - 1):
        for i in range(seg):
            k = j * (seg + 1) + i
            faces.append((k, k + 1, k + seg + 2, k + seg + 1))
    o = mesh("Step_Bow", verts, faces, c, bpy.data.materials["XRS_Rainbow"], cols)
    o.visible_shadow = o.visible_diffuse = False

    # c: one drop, big enough to look into: refract, reflect at the back, refract out (spread shown about 3x)
    c, v, ax = frame("7c", (rpos, rpos + Vector((.1, 1, .07)) * 5, 21), (.68, -.2, 1.8, "proud", "wave"), ())
    fwd, right, up = ax
    ctr_, Rr = v(.12, .05, 2.5), .62

    def world(p):
        return ctr_ + right * p.x + up * p.y

    def refract(d, n, eta):
        k = -n.dot(d)
        return (d * eta + n * (eta * k - math.sqrt(1 - eta * eta * (1 - k * k)))).normalized()

    ang = math.radians(-26)
    d0 = Vector((math.cos(ang), math.sin(ang)))
    perp = Vector((-d0.y, d0.x))
    p0 = perp * .86 * Rr - d0 * Rr * math.sqrt(1 - .86 ** 2)
    beam("Step_White", [world(p0 - d0 * 1.6), world(p0)], c, .02, .06)
    outs = []
    for i, col in enumerate(xs.SPECTRUM):
        nidx = 1.331 + .039 * (6 - i) / 6
        d1 = refract(d0, p0.normalized(), 1 / nidx)
        p1 = p0 - d1 * 2 * p0.dot(d1)
        nb = p1.normalized()
        d2 = (d1 - nb * 2 * d1.dot(nb)).normalized()
        p2 = p1 - d2 * 2 * p1.dot(d2)
        d3 = refract(d2, -p2.normalized(), nidx)
        outs.append(math.degrees((-d0).angle(d3)))
        m = xs.glow(col, 1.5, f"Ray{i}")
        for a_, b_, r in ((p0, p1, .013), (p1, p2, .013), (p2, p2 + d3 * 1.25, .012)):
            rod("Step_Colour", world(a_), world(b_), r, c, m).visible_shadow = False
    print("drop: violet and red leave at", round(outs[0], 1), round(outs[-1], 1), "degrees from the sun line", flush=True)
    m = bpy.data.materials.new("XRS_DropShell")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, mix, lw = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeLayerWeight")
    tr, em, pw = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeMath")
    tr.inputs[0].default_value = xs.rgba("#D3E8F8")
    em.inputs[0].default_value = xs.rgba("#DFF4FF")
    pw.operation, pw.inputs[1].default_value = "POWER", 3.0
    nt.links.new(lw.outputs["Facing"], pw.inputs[0])
    nt.links.new(pw.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    xs.sphere("Step_BigDrop", Rr, ctr_, c, m, sub=2).visible_shadow = False
    return FRAMES


def render(g, only, out):
    import os
    sc = bpy.context.scene
    own = {o.name for f in FRAMES for o in f["col"].all_objects}
    rays = tuple(n for names in g["RAYS"].values() for n in names)
    pixis = {o.name for _c, pc in g["RIGS"].values() for o in pc.objects}
    parts = set(o.name for o in g["C"]["Rig"].objects if o.type != "LIGHT")
    os.makedirs(os.path.join(out, "steps"), exist_ok=True)
    for f in FRAMES:
        if only and f["id"] not in only:
            continue
        g["rainbow"](f["pos"])
        for o in bpy.data.objects:
            if o.name in own or o.name in parts:
                continue
            o.hide_render = (o.name in pixis or o.name.startswith(rays + f["hide"])
                             or (o.name.startswith("Rainbow") and not f["bow"]))
        for other in FRAMES:
            other["col"].hide_render = other is not f
        sc.camera = f["cam"]
        sc.render.filepath = os.path.join(out, "steps", f["id"] + ".png")
        bpy.ops.render.render(write_still=True)
        print("rendered", f["id"], flush=True)
