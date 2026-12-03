"""Downloads the CC0 Poly Haven models, textures and HDRI used by the combustion lab.

Usage: python scripts/blender/fetch_combustion_sources.py [out_dir]
Default out_dir: tmp/combustion-lab/sources (gitignored). Re-running skips files already present.
Writes SOURCES.json next to the downloads with name, URL, author and licence for every asset.
"""
import json
import os
import sys
import urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join("tmp", "combustion-lab", "sources")
API = "https://api.polyhaven.com"
HEADERS = {"User-Agent": "xr-school-asset-fetch/1.0"}

MODELS = [
    "bunsen_burner", "korean_fire_extinguisher_01", "fire_alarm", "magnifying_glass_01",
    "chemistry_set", "vintage_microscope",
    "potted_plant_01", "potted_plant_02", "book_encyclopedia_set_01", "painted_wooden_shelves",
    "wooden_display_shelves_01", "mounted_fluorescent_lights", "metal_stool_02", "wall_clock",
]
TEXTURES = ["laminate_floor_02", "painted_plaster_wall", "wood_table_001", "kitchen_wood"]
HDRIS = ["kloofendal_48d_partly_cloudy"]
RES = "1k"


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS)) as response:
        return json.loads(response.read().decode("utf-8"))


def download(url, path):
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS)) as response:
        data = response.read()
    with open(path, "wb") as handle:
        handle.write(data)


def record(slug, kind):
    info = get_json(f"{API}/info/{slug}")
    return {
        "slug": slug, "kind": kind, "name": info.get("name"),
        "source_url": f"https://polyhaven.com/a/{slug}",
        "authors": sorted(info.get("authors", {})), "license": "CC0-1.0",
    }


def main():
    manifest = []
    for slug in MODELS:
        files = get_json(f"{API}/files/{slug}")["gltf"][RES]["gltf"]
        folder = os.path.join(OUT, "models", slug)
        download(files["url"], os.path.join(folder, os.path.basename(files["url"])))
        for rel, extra in files.get("include", {}).items():
            download(extra["url"], os.path.join(folder, rel))
        manifest.append(record(slug, "model") | {"file": f"models/{slug}/{os.path.basename(files['url'])}"})
        print("model", slug)
    for slug in TEXTURES:
        files = get_json(f"{API}/files/{slug}")
        maps = {}
        for key in ("Diffuse", "nor_gl", "Rough"):
            url = files[key][RES]["jpg"]["url"]
            path = os.path.join(OUT, "textures", slug, os.path.basename(url))
            download(url, path)
            maps[key] = f"textures/{slug}/{os.path.basename(url)}"
        manifest.append(record(slug, "texture") | {"maps": maps})
        print("texture", slug)
    for slug in HDRIS:
        url = get_json(f"{API}/files/{slug}")["hdri"][RES]["hdr"]["url"]
        download(url, os.path.join(OUT, "hdri", os.path.basename(url)))
        manifest.append(record(slug, "hdri") | {"file": f"hdri/{os.path.basename(url)}"})
        print("hdri", slug)
    with open(os.path.join(OUT, "SOURCES.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)


if __name__ == "__main__":
    main()
