"""Downloads the CC0 Poly Haven models used by the Electric Current lab.

Usage: python -I scripts/blender/fetch_electric_current_sources.py [out_dir]
Default out_dir: tmp/electric-current/sources (gitignored). Re-running skips files already present.
Writes SOURCES.json next to the downloads with name, URL, author and licence for every asset.

Hero props are re-surfaced with the XR School material library in the build script (design language 7.2);
the downloads supply recognisable real-world shapes. Reflections use Blender's bundled CC0 "studio" HDRI
(design language 7.2); the one HDRI fetched here is only the view through the windows (camera rays).
"""
import json
import os
import sys
import urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join("tmp", "electric-current", "sources")
API = "https://api.polyhaven.com"
HEADERS = {"User-Agent": "xr-school-asset-fetch/1.0"}

MODELS = [
    # hero and station props
    "lightbulb_01", "desk_lamp_arm_01", "vintage_electric_kettle", "small_plastic_torch",
    "ceiling_fan", "circuit_board",
    # room set dressing (shared with the combustion lab)
    "potted_plant_01", "potted_plant_02", "book_encyclopedia_set_01", "painted_wooden_shelves",
    "wooden_display_shelves_01", "mounted_fluorescent_lights", "metal_stool_02", "wall_clock",
    "vintage_microscope",
]
RES = "1k"
HDRIS = {"pretoria_gardens": "4k"}  # sunny garden seen through the classroom windows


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
    for slug, res in HDRIS.items():
        url = get_json(f"{API}/files/{slug}")["hdri"][res]["hdr"]["url"]
        download(url, os.path.join(OUT, "hdri", os.path.basename(url)))
        manifest.append(record(slug, "hdri") | {"file": f"hdri/{os.path.basename(url)}"})
        print("hdri", slug)
    with open(os.path.join(OUT, "SOURCES.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)


if __name__ == "__main__":
    main()
