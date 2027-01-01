"""Make Earth's two pictures from NASA's own maps. The coasts, deserts, forests, ice and city lights are the real ones; only the colours are made brighter.

Get the two maps first (free to use, NASA Earth Observatory):
  day.jpg    https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x5400x2700.jpg
  night.jpg  https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg
Usage: python scripts/blender/prepare_earth.py <folder with day.jpg and night.jpg> <out folder>
"""
import os
import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = 100_000_000
source, out = sys.argv[1:]


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


day = np.asarray(Image.open(os.path.join(source, "day.jpg")).convert("RGB").resize((4096, 2048), Image.LANCZOS), np.float32) / 255
r, g, b = day[..., 0], day[..., 1], day[..., 2]
# Water is bluer than it is red or green; snow is bright in all three.
sea = step(.02, .06, b - np.maximum(r, g * .86)) * step(.72, .55, r)
deep = np.clip((g + b) / .62, 0, 1)[..., None] ** .8
water = np.array([.030, .165, .470]) * (1 - deep) + np.array([.110, .480, .800]) * deep
light = day.mean(-1, keepdims=True)
land = np.clip(light + (day - light) * 1.28, 0, 1) ** .74
land = np.where(light > .62, day ** .9, land)
rgb = land * (1 - sea[..., None]) + water * sea[..., None]
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(os.path.join(out, "earth.webp"), quality=80, method=6)

night = Image.open(os.path.join(source, "night.jpg")).convert("RGB")
night = np.asarray(night.resize((4096, 2048), Image.BOX), np.float32) / 255
# Towns are yellow; moonlit ground is blue.
town = np.clip((night[..., 0] - night[..., 2] * .78 - .035) * 2.6, 0, 1) ** .7
small = lambda a: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((2048, 1024), Image.LANCZOS))
Image.fromarray(np.stack([small(town), small(sea), np.zeros((1024, 2048), np.uint8)], -1)).save(os.path.join(out, "earth-lights.webp"), quality=84, method=6)
