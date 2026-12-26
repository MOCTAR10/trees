"""Bake the relief textures of the Accueil map (mobile/assets/relief).

Usage: python bake_relief.py <dir with terrarium tiles 7_x_y.png and rivers.json>
Tiles: https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/{65..69}/{61..66}.png
Rivers: Natural Earth ne_10m_rivers_lake_centerlines.geojson (public domain)
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

ZOOM, X0, X1, Y0, Y1 = 7, 65, 69, 61, 66
LON0, LAT0, HALF = 11.6, -0.82, 5.0
SIZE = 1280
OUT = Path(__file__).resolve().parents[1] / "assets" / "relief"


def main(src: Path) -> None:
    rows = []
    for y in range(Y0, Y1 + 1):
        tiles = [np.asarray(Image.open(src / f"{ZOOM}_{x}_{y}.png").convert("RGB"), float) for x in range(X0, X1 + 1)]
        rows.append(np.concatenate(tiles, axis=1))
    rgb = np.concatenate(rows, axis=0)
    height = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

    step = 2 * HALF / SIZE
    lon = LON0 - HALF + (np.arange(SIZE) + 0.5) * step
    lat = LAT0 + HALF - (np.arange(SIZE) + 0.5) * step
    px = ((lon + 180) / 360 * 2**ZOOM - X0) * 256 - 0.5
    rad = np.radians(lat)
    py = ((1 - np.arcsinh(np.tan(rad)) / math.pi) / 2 * 2**ZOOM - Y0) * 256 - 0.5
    grid = map_coordinates(height, np.meshgrid(py, px, indexing="ij"), order=1, mode="nearest")

    land = np.clip(gaussian_filter((grid > 0.5).astype(float), 0.7), 0, 1)
    dry = gaussian_filter(np.maximum(grid, 0), 1.5)
    gy, gx = np.gradient(dry)
    slope = 1 / 30
    nx, ny = -gx * slope, gy * slope
    norm = np.sqrt(nx**2 + ny**2 + 1)
    normal = np.stack([nx / norm, ny / norm, 1 / norm], axis=-1) * 0.5 + 0.5

    big = Image.new("L", (SIZE * 2, SIZE * 2))
    pen = ImageDraw.Draw(big)
    for feature in json.loads((src / "rivers.json").read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        if not geometry:
            continue
        lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
        wide = 5 if feature["properties"]["scalerank"] <= 6 else 3
        for line in lines:
            points = [((p[0] - LON0 + HALF) / step * 2, (LAT0 + HALF - p[1]) / step * 2) for p in line]
            if any(0 <= x <= SIZE * 2 and 0 <= y <= SIZE * 2 for x, y in points):
                pen.line(points, fill=255, width=wide, joint="curve")
    rivers = np.asarray(big.resize((SIZE, SIZE), Image.LANCZOS), float) / 255

    deep = np.sqrt(-np.clip(gaussian_filter(np.minimum(grid, 0), 9) / 4500, -1, 0)) * 12
    dy, dx = np.gradient(deep)
    gap = np.abs(deep - np.round(deep)) / np.maximum(np.hypot(dx, dy), 1e-3)
    isobaths = np.clip(1.5 - gap, 0, 1) * (deep > 0.7) * (1 - land)

    # Red: height (land above 0.5, sea floor below); green: rivers and depth lines; blue: land.
    sea = np.clip(gaussian_filter(np.minimum(grid, 0), 3) / 4500, -1, 0)
    level = np.where(grid > 0, 0.5 + 0.5 * np.clip(dry / 1000, 0, 1) ** 0.75, 0.5 - 0.5 * np.sqrt(-sea))
    data = np.stack([level, rivers * land + isobaths, land], axis=-1)

    OUT.mkdir(parents=True, exist_ok=True)
    for name, image, quality in (("normal", normal, 88), ("data", data, 88)):
        path = OUT / f"gabon-{name}.webp"
        Image.fromarray((np.clip(image, 0, 1) * 255 + 0.5).astype("uint8")).save(path, quality=quality, method=6)
        print(path.name, path.stat().st_size // 1024, "KB", image[..., 0].min(), image[..., 0].max())


main(Path(sys.argv[1]))
