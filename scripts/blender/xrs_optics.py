"""Geometric optics for the Light and Mirrors lab: rays, mirrors, cards, lenses and prisms.

The Blender kit traces every beam with this module, so the renders show the true paths, and the app's real-time
tracer (apps/web/lib/lightLab*.ts, to come) ports the same surfaces and rules:

- A surface is a bounded flat face (`Rect`, `Poly`) or a spherical cap (`Cap`), of one kind:
  "mirror" (reflects), "absorb" (stops the ray: a card, a screen, the bench) or "refract" (glass, with an IOR).
- `Rect` may have round holes; a ray through a hole passes untouched (cards with holes, slits).
- Refracting surfaces carry an outward normal; entering or leaving is decided by the ray's direction against it.
  Total internal reflection falls out of Snell's law.
- `trace` follows one ray through up to `max_events` events and returns the polyline and how it ended.
- Dispersion: a refracting surface's IOR plus `dn` (per colour) lets a prism split white light.

Only plain vector maths (mathutils.Vector), no bpy, so it can be checked outside a scene.
"""
import math

from mathutils import Vector

EPS = 1e-6


class Rect:
    """Bounded plane: centre c, unit normal n (outward for glass), in-plane axis u, half sizes hu x hv."""

    def __init__(self, c, n, u, hu, hv, kind="absorb", ior=1.5, holes=(), name=""):
        self.c, self.n, self.u = Vector(c), Vector(n).normalized(), Vector(u).normalized()
        self.v = self.n.cross(self.u)
        self.hu, self.hv, self.kind, self.ior, self.holes, self.name = hu, hv, kind, ior, holes, name

    def hit(self, o, d):
        dn = d.dot(self.n)
        if abs(dn) < EPS:
            return None
        t = (self.c - o).dot(self.n) / dn
        if t < EPS:
            return None
        p = o + d * t
        q = p - self.c
        x, y = q.dot(self.u), q.dot(self.v)
        if abs(x) > self.hu or abs(y) > self.hv:
            return None
        for hx, hy, r in self.holes:
            if (x - hx) ** 2 + (y - hy) ** 2 < r * r:
                return None
        return t, p, self.n


class Poly:
    """Convex flat polygon (a prism face): vertices in order; normal points away from `inside`."""

    def __init__(self, verts, inside, kind="refract", ior=1.5, name=""):
        self.verts = [Vector(v) for v in verts]
        n = (self.verts[1] - self.verts[0]).cross(self.verts[2] - self.verts[0]).normalized()
        if n.dot(Vector(inside) - self.verts[0]) > 0:
            n = -n
        self.n, self.kind, self.ior, self.name = n, kind, ior, name

    def hit(self, o, d):
        dn = d.dot(self.n)
        if abs(dn) < EPS:
            return None
        t = (self.verts[0] - o).dot(self.n) / dn
        if t < EPS:
            return None
        p = o + d * t
        k = len(self.verts)
        sides = [(self.verts[(i + 1) % k] - self.verts[i]).cross(p - self.verts[i]).dot(self.n) for i in range(k)]
        # inside when p is on the same side of every edge (the vertices may wind either way)
        if all(s >= -1e-9 for s in sides) or all(s <= 1e-9 for s in sides):
            return t, p, self.n
        return None


class Cap:
    """Spherical cap: sphere centre `centre`, radius R, apex `apex` (on the sphere), aperture radius `aperture`.

    The outward normal is (p - centre) / R times `sign`: +1 when the cap bulges away from its centre side (a convex
    face seen from outside), -1 for a hollow face.
    """

    def __init__(self, centre, R, apex, aperture, kind="mirror", sign=1, ior=1.5, name=""):
        self.C, self.R, self.V = Vector(centre), R, Vector(apex)
        self.axis = (self.V - self.C).normalized()
        self.a, self.kind, self.sign, self.ior, self.name = aperture, kind, sign, ior, name

    def hit(self, o, d):
        oc = o - self.C
        b = oc.dot(d)
        disc = b * b - (oc.dot(oc) - self.R * self.R)
        if disc < 0:
            return None
        s = math.sqrt(disc)
        for t in (-b - s, -b + s):
            if t < EPS:
                continue
            p = o + d * t
            q = p - self.C
            if q.dot(self.axis) <= 0:
                continue
            radial = q - self.axis * q.dot(self.axis)
            if radial.length > self.a:
                continue
            return t, p, (q / self.R) * self.sign
        return None


def reflect(d, n):
    return (d - n * (2 * d.dot(n))).normalized()


def refract(d, n_out, ior):
    """Snell at a glass surface with outward normal n_out. Returns (new direction, 'refract' or 'tir')."""
    if d.dot(n_out) < 0:      # entering the glass
        eta, nn = 1.0 / ior, n_out
    else:                     # leaving it
        eta, nn = ior, -n_out
    cosi = -d.dot(nn)
    k = 1 - eta * eta * (1 - cosi * cosi)
    if k < 0:
        return reflect(d, nn), "tir"
    return (d * eta + nn * (eta * cosi - math.sqrt(k))).normalized(), "refract"


def trace(origin, direction, surfaces, max_events=12, max_len=3.0, dn=0.0):
    """Follows one ray. Returns dict(points=[...], end='absorb'|'escape', surface=last surface, events=[kinds])."""
    o, d = Vector(origin), Vector(direction).normalized()
    pts, events, last = [o.copy()], [], None
    for _ in range(max_events):
        best = None
        for s in surfaces:
            h = s.hit(o, d)
            if h and (best is None or h[0] < best[0][0]):
                best = (h, s)
        if best is None:
            pts.append(o + d * max_len)
            return dict(points=pts, end="escape", surface=None, events=events)
        (t, p, n), s = best
        pts.append(p)
        last = s
        if s.kind == "absorb":
            events.append("absorb")
            return dict(points=pts, end="absorb", surface=s, events=events, normal=n)
        if s.kind == "mirror":
            d = reflect(d, n)
            events.append("mirror")
        else:
            d, ev = refract(d, n, s.ior + dn)
            events.append(ev)
        o = p + d * 1e-5
    pts.append(o + d * max_len * 0.2)
    return dict(points=pts, end="escape", surface=last, events=events)


# Extra IOR per colour, violet to red, for the prism. Real crown glass spreads about 0.02 across the visible
# range; the lab uses 0.06 so the seven colours separate clearly at bench scale (stated in the release notes).
DISPERSION = [0.03, 0.02, 0.01, 0.0, -0.01, -0.02, -0.03]


def angle_between(a, b):
    return math.degrees(math.acos(max(-1.0, min(1.0, Vector(a).normalized().dot(Vector(b).normalized())))))
