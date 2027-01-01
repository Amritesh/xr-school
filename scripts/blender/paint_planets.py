"""Paint the planet, ring and sky pictures of the Solar System chapter from sums. No photo is used.

Earth is not painted: prepare_earth.py makes it from NASA's own maps. Mars and the giants are painted to match how
those planets look in published pictures; they are teaching pictures, not measurements.

Usage: python scripts/blender/paint_planets.py <out-folder>
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OLD = os.path.join(HERE, "maps")
W, H = 2048, 1024


def sphere(w=W, h=H):
    lon = (np.arange(w) + .5) / w * 2 * np.pi - np.pi
    lat = np.pi / 2 - (np.arange(h) + .5) / h * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], -1).astype(np.float32), lon, lat


def noise(p, seed):
    """Smooth value noise in space, so a picture has no seam and no pinched poles."""
    table = np.random.default_rng(seed).random(4096).astype(np.float32)
    cell = np.floor(p).astype(np.int32)
    f = (p - cell).astype(np.float32)
    f = f * f * (3 - 2 * f)
    out = 0
    for i in range(8):
        x, y, z = (cell[..., a] + (i >> a & 1) for a in range(3))
        v = table[(x * 73856093 ^ y * 19349663 ^ z * 83492791) & 4095]
        for a in range(3):
            v = v * (f[..., a] if i >> a & 1 else 1 - f[..., a])
        out = out + v
    return out


def fbm(p, scale, seed, octaves=6, gain=.5):
    total, amp, norm = 0, 1.0, 0
    for o in range(octaves):
        total = total + noise(p * scale * 2.03 ** o + 17.3 * o, seed + o) * amp
        norm += amp
        amp *= gain
    return total / norm


def ramp(t, stops):
    xs = [s[0] for s in stops]
    cols = np.array([[int(s[1][i:i + 2], 16) for i in (1, 3, 5)] for s in stops], float)
    return np.stack([np.interp(t, xs, cols[:, k]) for k in range(3)], -1)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (np.asarray(b, float) - a) * t[..., None]


def save(out, name, rgb, mode="RGB"):
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode).save(os.path.join(out, name + ".png"))


def craters(p, count, seed, small, large):
    """Height of many round pits with raised rims, and pale rays round a few young ones."""
    rng = np.random.default_rng(seed)
    centre = rng.normal(size=(count, 3))
    centre /= np.linalg.norm(centre, axis=1)[:, None]
    size = small * (large / small) ** (rng.random(count) ** 2.6)
    height, rays = np.zeros(p.shape[:2], np.float32), np.zeros(p.shape[:2], np.float32)
    lat = np.arcsin(np.clip(centre[:, 2], -1, 1))
    for i in range(count):
        reach = size[i] * (7 if i % 45 == 0 else 1.7)
        top = max(0, int((np.pi / 2 - lat[i] - reach) / np.pi * p.shape[0]))
        low = min(p.shape[0], int((np.pi / 2 - lat[i] + reach) / np.pi * p.shape[0]) + 1)
        d = np.sqrt(np.maximum(0, 2 - 2 * (p[top:low] @ centre[i].astype(np.float32)))) / size[i]
        height[top:low] += np.where(d < 1, d ** 2 * 1.3 - 1, .3 * np.exp(-((d - 1) / .22) ** 2)) * (d < 1.7) * min(1, size[i] / .05)
        if i % 45 == 0:
            side = np.cross(centre[i], [.3, .5, .8])
            side /= np.linalg.norm(side)
            turn = np.arctan2(p[top:low] @ np.cross(centre[i], side), p[top:low] @ side)
            rays[top:low] += np.clip(1 - d / 7, 0, 1) ** 1.5 * (.35 + .65 * np.maximum(0, np.sin(turn * 11 + i)) ** 3) * (d > .7)
    return height, np.clip(rays, 0, 1)


def mercury(out):
    p, _, _ = sphere()
    height, rays = craters(p, 900, 5, .012, .17)
    t = .42 + (fbm(p, 2.2, 1) - .5) * .9 + (fbm(p, 24, 9, 4) - .5) * .35 + height * .16
    rgb = ramp(t, [(0, "#4E463F"), (.35, "#85786B"), (.6, "#AD9C89"), (1, "#E0D2BE")])
    save(out, "mercury", mix(rgb, [240, 230, 214], rays * .75))
    save(out, "mercury-height", np.clip(128 + height * 70 + (fbm(p, 30, 3, 4) - .5) * 40, 0, 255), "L")


def venus(out):
    p, lon, lat = sphere()
    bent = p + .35 * np.stack([fbm(p, 1.6, s, 4) - .5 for s in (1, 2, 3)], -1)
    flow = np.stack([bent[..., 0] * .55, bent[..., 1] * .55, bent[..., 2] * 3.4 + .5 * (.5 - .5 * np.cos(lon)) * np.tanh(lat * 3)], -1)
    t = .5 + (fbm(flow, 2.4, 11, 6, .55) - .5) * 1.7
    save(out, "venus", ramp(t, [(0, "#A8641F"), (.35, "#D9993F"), (.6, "#EDC274"), (1, "#FFEBBD")]))


def mars(out):
    p, _, lat = sphere()
    old = np.asarray(Image.open(os.path.join(OLD, "mars.webp")).convert("L").resize((W, H), Image.LANCZOS), float) / 255
    height, _ = craters(p, 420, 14, .008, .07)
    t = .1 + old * .95 + (fbm(p, 18, 2, 5) - .5) * .4 + height * .07
    rgb = ramp(t, [(0, "#4A2118"), (.35, "#8E3D22"), (.55, "#C65F32"), (.8, "#E58F55"), (1, "#F7C592")])
    edge = (fbm(p, 9, 6, 4) - .5) * 12
    save(out, "mars", mix(rgb, [252, 246, 240], np.clip(step(77, 80, np.degrees(lat) + edge) + step(80, 83, -np.degrees(lat) + edge), 0, 1)))


def giant(out, name, belts, stir, seed, spot=None):
    """Belts of cloud that curl where they meet."""
    p, lon, lat = sphere()
    flow = np.stack([p[..., 0], p[..., 1], p[..., 2] * 5], -1)
    curl = (fbm(flow, 3.2, seed, 6, .58) - .5) + .45 * (fbm(flow, 11, seed + 9, 5, .6) - .5)
    where = lat
    red = 0
    if spot:
        x, y = (lon - spot[0]) / .23, (lat - spot[1]) / .12
        far = np.sqrt(x * x + y * y)
        where = lat + .1 * np.exp(-(far / 1.5) ** 2) * np.sign(lat - spot[1]) * (far > .9)
        red = step(1.05, .8, far + curl * .25)
    rgb = ramp(np.degrees(where) / 180 + .5 + curl * stir, belts)
    fine = fbm(np.stack([p[..., 0] * .5, p[..., 1] * .5, p[..., 2] * 16], -1), 5, seed + 3, 4) - .5
    rgb = rgb * (1 + fine * (.28 if stir > .02 else .07))[..., None]
    if spot:
        rgb = mix(rgb, [206, 84, 44], red * (.86 + .5 * curl))
        rgb = mix(rgb, [250, 232, 206], np.exp(-((far - 1.15) / .13) ** 2) * .7)
    save(out, name, rgb)


def ring(out):
    w = 2048
    r = np.linspace(1.24, 2.27, w)
    rng = np.random.default_rng(4)
    fine = np.convolve(rng.random(w + 40), np.ones(5) / 5, "same")[20:-20] - .5
    wide = np.convolve(rng.random(w + 400), np.ones(41) / 41, "same")[200:-200] - .5
    alpha = np.interp(r, [1.24, 1.5, 1.53, 1.94, 1.95, 2.02, 2.03, 2.26, 2.27], [.1, .32, .92, .98, .05, .05, .8, .72, 0])
    alpha = np.clip(alpha + fine * .35 + wide * .9 * (alpha > .1), 0, 1) * (alpha > .02)
    alpha[(r > 2.205) & (r < 2.215)] = .05
    tone = ramp(np.clip(.55 + fine * .6 + wide * 2, 0, 1), [(0, "#A98A60"), (.5, "#DEC596"), (1, "#FFF0CF")])
    save(out, "saturn-ring", np.repeat(np.concatenate([tone, alpha[:, None] * 255], -1)[None], 8, 0), "RGBA")


def sun(out):
    p, _, _ = sphere()
    bent = p + .12 * np.stack([fbm(p, 5, s, 4) - .5 for s in (1, 2, 3)], -1)
    ridges = 1 - np.abs(fbm(bent, 9, 60, 5, .55) - .5) * 5
    t = .45 + .3 * ridges + (fbm(p, 2.4, 70, 4) - .5) * .9 + (fbm(p, 46, 3, 3) - .5) * .45
    save(out, "sun", ramp(t, [(0, "#C93A00"), (.3, "#F26A00"), (.55, "#FF9A0A"), (.8, "#FFC52E"), (1, "#FFE98A")]))


def sky(out):
    """Deep blue space with a violet Milky Way: bright enough to be cheerful, dark enough for the planets to stand out."""
    # The soft colours are painted small and enlarged; only the stars need the full size.
    p, _, _ = sphere(1024, 512)
    pole = np.array([.38, .3, .874])
    pole /= np.linalg.norm(pole)
    away = p @ pole.astype(np.float32)
    cloud = fbm(p, 2.6, 80, 6, .56)
    band = np.exp(-((away + (cloud - .5) * .35) / .24) ** 2)
    dust = step(.5, .68, fbm(p + .2, 5.5, 90, 6, .58)) * np.exp(-(away / .1) ** 2)
    rgb = ramp(fbm(p, 1.3, 88, 3), [(.3, "#0B1645"), (.7, "#152669")])
    rgb = mix(rgb, [74, 58, 158], band * .85 * step(.25, .6, cloud))
    rgb = mix(rgb, [186, 120, 196], band ** 3 * .6 * step(.45, .75, cloud))
    rgb = mix(rgb, [14, 16, 52], dust * .6)
    wrapped = np.clip(np.concatenate([rgb[:, -8:], rgb, rgb[:, :8]], 1), 0, 255).astype(np.uint8)
    rgb = np.asarray(Image.fromarray(wrapped).resize((1040 * 4, 2048), Image.BICUBIC), np.float32)[:, 32:-32].copy()
    rng = np.random.default_rng(12)
    count = 9000
    d = rng.normal(size=(count, 3))
    d[:4200] -= (d[:4200] @ pole)[:, None] * pole * .86
    d /= np.linalg.norm(d, axis=1)[:, None]
    x = ((np.arctan2(d[:, 1], d[:, 0]) + np.pi) / (2 * np.pi) * 4096).astype(int) % 4096
    y = np.clip(((np.pi / 2 - np.arcsin(d[:, 2])) / np.pi * 2048).astype(int), 1, 2046)
    light = 90 + 165 * rng.random(count) ** 4
    tint = np.array([[1, 1, 1], [.8, .88, 1], [1, .9, .74]])[rng.integers(0, 3, count)]
    np.maximum.at(rgb, (y, x), light[:, None] * tint)
    for i in np.argsort(-light)[:420]:
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            rgb[y[i] + dy, (x[i] + dx) % 4096] = np.maximum(rgb[y[i] + dy, (x[i] + dx) % 4096], light[i] * .6 * tint[i])
    save(out, "sky", rgb)


JUPITER = [(0, "#6F6A70"), (.16, "#A08C7C"), (.27, "#D8C3A5"), (.33, "#B98055"), (.38, "#EFDCC0"), (.42, "#A55A32"), (.465, "#C98A5C"), (.485, "#F8ECD8"),
           (.53, "#FBF1E0"), (.55, "#B4673A"), (.61, "#96492A"), (.64, "#EAD3B2"), (.71, "#C99F78"), (.76, "#DCCBB4"), (.87, "#94867F"), (1, "#6B6870")]
SATURN = [(0, "#A58C5E"), (.2, "#CDB17A"), (.34, "#E9D09A"), (.42, "#D3B173"), (.48, "#FBE9BE"), (.54, "#F6DFAC"), (.6, "#D8B87C"), (.7, "#E8CF9C"), (.85, "#BFA36D"), (1, "#8F7F5C")]
URANUS = [(0, "#7FD0DA"), (.3, "#94DFE4"), (.5, "#A6E9EA"), (.7, "#B9F0EE"), (.85, "#D6FAF5"), (1, "#E4FDF8")]
NEPTUNE = [(0, "#1E3FA8"), (.25, "#2C5BD0"), (.4, "#3A74E8"), (.5, "#4B8AF5"), (.62, "#3569DE"), (.8, "#2850BE"), (1, "#1C3A9A")]
JOBS = {
    "mercury": (mercury,), "venus": (venus,), "mars": (mars,), "sun": (sun,), "sky": (sky,), "ring": (ring,),
    "jupiter": (giant, "jupiter", JUPITER, .1, 100, (.6, -.38)), "saturn": (giant, "saturn", SATURN, .025, 120),
    "uranus": (giant, "uranus", URANUS, .02, 140), "neptune": (giant, "neptune", NEPTUNE, .07, 160),
}


def run(job):
    out, name = job
    JOBS[name][0](out, *JOBS[name][1:])
    return name


if __name__ == "__main__":
    folder = os.path.abspath(sys.argv[1])
    os.makedirs(folder, exist_ok=True)
    with ProcessPoolExecutor(2) as pool:
        for done in pool.map(run, [(folder, name) for name in (sys.argv[2:] or JOBS)]):
            print("painted", done, flush=True)
