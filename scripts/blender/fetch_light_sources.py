"""Downloads the sources used by the Light and Mirrors lab and writes their licence record.

Usage: python -I scripts/blender/fetch_light_sources.py [out_dir]
Default out_dir: tmp/light/sources (gitignored). Re-running skips files already present.
Writes SOURCES.json next to the downloads with name, URL, author and licence for every asset.

- CC0 Poly Haven models: the shared classroom dressing and the small plastic torch used at every station.
- The garden HDRI seen through the windows (CC0, Poly Haven).
- Nunito Black (SIL OFL 1.1, the design language's display face) for printed letters on cards.
Everything optical (mirrors, lenses, prism, disc, kaleidoscope, beams) is modelled in build_light_lab.py.
"""
import json
import os
import sys
import urllib.request

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join("tmp", "light", "sources")
API = "https://api.polyhaven.com"
HEADERS = {"User-Agent": "xr-school-asset-fetch/1.0"}

MODELS = [
    "small_plastic_torch",
    "horse_statue_01",  # the toy in the shadow, sheet and mirror activities (light_props.py paints it as a toy)
    # room set dressing (shared lab classroom, xrs_lab.py)
    "potted_plant_01", "potted_plant_02", "book_encyclopedia_set_01", "painted_wooden_shelves",
    "wooden_display_shelves_01", "mounted_fluorescent_lights", "metal_stool_02", "wall_clock",
    "vintage_microscope", "ceiling_fan",
]
RES = "1k"
HDRIS = {"pretoria_gardens": "4k"}
FONT = {
    "file": "fonts/Nunito-Black.ttf",
    "url": "https://cdn.jsdelivr.net/fontsource/fonts/nunito@latest/latin-900-normal.ttf",
    "name": "Nunito Black (900)", "source_url": "https://github.com/googlefonts/nunito",
    "authors": ["Vernon Adams", "Cyreal", "Jacques Le Bailly"], "license": "OFL-1.1",
}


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
    download(FONT["url"], os.path.join(OUT, FONT["file"]))
    manifest.append({"kind": "font"} | {k: v for k, v in FONT.items() if k != "url"} | {"download_url": FONT["url"]})
    with open(os.path.join(OUT, "SOURCES.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)


if __name__ == "__main__":
    main()
