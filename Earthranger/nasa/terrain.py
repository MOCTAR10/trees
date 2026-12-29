# /// script
# requires-python = ">=3.12"
# dependencies = ["numba", "numpy", "pillow", "rasterio", "requests", "scipy", "shapely"]
# ///
"""Slopes and probable streams of Gabon from NASADEM (30 m). Calculated once: the ground does not change.

uv run nasa/terrain.py --token-file ~/.config/earthdata/token      (no EarthRanger, no Docker)

Writes in nasa/terrain/:
  terrain.tif          slope (%) and distance to water (tens of metres), read by relief.py
  tiles/slope, water   images for the map
  tiles/data           the same numbers as terrain.tif, read by the map for a click
"""
import argparse
import json
import math
import pathlib
import zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import rasterio
import requests
from numba import njit
from PIL import Image
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from scipy.ndimage import distance_transform_edt, gaussian_filter
from shapely.geometry import shape
from shapely.ops import unary_union

HERE = pathlib.Path(__file__).parent
SOURCE = "https://data.lpdaac.earthdatacloud.nasa.gov/lp-prod-protected/NASADEM_HGT.001/{0}/{0}.zip"
WEST, SOUTH, EAST, NORTH = 8, -4, 15, 3  # whole degrees around Gabon
N = 3600  # pixels per degree
PIXEL_M = 30.9
PIXEL_KM2 = PIXEL_M**2 / 1e6
MARGIN = 900  # pixels of the neighbours: a stream needs what flows from upstream

SMOOTH = 1  # pixels; the radar partly sees the treetops, which are rougher than the ground
WATER_DEPTH_M = 5  # water bodies seen by NASA are lowered, so that streams join them
STREAM_KM2 = (0.5, 2, 8, 30, 120)  # land drained: classes 1 to 5. Below the first, no stream is drawn
WATER = 6  # lakes, lagoons, wide rivers, sea

NO_SLOPE = 255  # water, or outside Gabon
FAR = 255  # more than 1 km from water
STEP_M = 10
MAX_M = 1000

ZOOMS = range(5, 13)
MIN_CLASS = {12: 1, 11: 1, 10: 2, 9: 3, 8: 4, 7: 5, 6: 5, 5: 6}
SLOPES = ((15, (255, 214, 51, 170)), (30, (245, 124, 0, 200)), (45, (183, 28, 28, 225)))
BLUE = (0, 105, 200, 235)


@njit(cache=True)
def drainage(ground):
    """Pixels drained through each pixel.

    From the edges inwards, always through the lowest pixel reached: hollows are left by their lowest way out,
    and flow follows valley bottoms. Each pixel then drains to its steepest neighbour among those reached before it.
    """
    rows, cols = ground.shape
    z = ground.ravel()
    total = z.size
    rank = np.full(total, -1, np.int32)  # -1 unseen, -2 waiting
    parent = np.full(total, -1, np.int32)
    order = np.empty(total, np.int32)
    keys = np.empty(total, np.float32)
    items = np.empty(total, np.int32)
    size = 0

    def push(key, item, size):
        i = size
        while i > 0:
            up = (i - 1) >> 1
            if keys[up] <= key:
                break
            keys[i], items[i] = keys[up], items[up]
            i = up
        keys[i], items[i] = key, item
        return size + 1

    for r in range(rows):
        for c in range(cols):
            if r == 0 or c == 0 or r == rows - 1 or c == cols - 1:
                i = r * cols + c
                rank[i] = -2
                size = push(z[i], i, size)

    count = 0
    while size:
        here = items[0]
        size -= 1
        key, item = keys[size], items[size]
        i = 0
        while True:
            child = 2 * i + 1
            if child >= size:
                break
            if child + 1 < size and keys[child + 1] < keys[child]:
                child += 1
            if keys[child] >= key:
                break
            keys[i], items[i] = keys[child], items[child]
            i = child
        keys[i], items[i] = key, item

        rank[here] = count
        order[count] = here
        count += 1
        r, c = here // cols, here % cols
        steepest = 0.0
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if (dr == 0 and dc == 0) or not (0 <= r + dr < rows and 0 <= c + dc < cols):
                    continue
                other = here + dr * cols + dc
                if rank[other] == -1:
                    rank[other] = -2
                    parent[other] = here
                    size = push(z[other], other, size)
                elif rank[other] >= 0:
                    drop = (z[here] - z[other]) / (1.4142135 if dr and dc else 1.0)
                    if drop > steepest:
                        steepest = drop
                        parent[here] = other

    drained = np.ones(total, np.int32)
    for k in range(total - 1, -1, -1):
        i = order[k]
        if parent[i] >= 0:
            drained[parent[i]] += drained[i]
    return drained.reshape(rows, cols)


def slope_percent(ground):
    """Horn's method, as in the usual map software."""
    z = np.pad(ground, 1, mode="edge")
    a, b, c = z[:-2, :-2], z[:-2, 1:-1], z[:-2, 2:]
    d, f = z[1:-1, :-2], z[1:-1, 2:]
    g, h, i = z[2:, :-2], z[2:, 1:-1], z[2:, 2:]
    x = (c + 2 * f + i - a - 2 * d - g) / (8 * PIXEL_M)
    y = (g + 2 * h + i - a - 2 * b - c) / (8 * PIXEL_M)
    return np.hypot(x, y) * 100


def file_name(lat, lon):
    return f"NASADEM_HGT_{'n' if lat >= 0 else 's'}{abs(lat):02d}{'e' if lon >= 0 else 'w'}{abs(lon):03d}"


def download(folder, lat, lon, token):
    path = folder / f"{file_name(lat, lon)}.zip"
    if path.exists():
        return
    answer = requests.get(SOURCE.format(path.stem), headers={"Authorization": f"Bearer {token}"}, timeout=120)
    if answer.status_code == 404:
        return  # open sea
    answer.raise_for_status()
    if answer.content[:2] != b"PK":
        raise SystemExit("NASA did not send a file: check the token and the licence")
    path.write_bytes(answer.content)


def read_degree(folder, lat, lon):
    """(height, water), north first, without the line shared with the next file. No file: sea."""
    path = folder / f"{file_name(lat, lon)}.zip"
    if not path.exists():
        return np.zeros((N, N), "float32"), np.ones((N, N), bool)
    with zipfile.ZipFile(path) as files:
        names = {pathlib.Path(name).suffix: name for name in files.namelist()}
        height = np.frombuffer(files.read(names[".hgt"]), ">i2").reshape(N + 1, N + 1)[:N, :N]
        water = np.frombuffer(files.read(names[".swb"]), "u1").reshape(N + 1, N + 1)[:N, :N]
    return np.where(height == -32768, 0, height).astype("float32"), water > 0


def read_around(folder, lat, lon):
    size = N + 2 * MARGIN
    height, water = np.empty((size, size), "float32"), np.empty((size, size), bool)
    for row, dlat in enumerate((1, 0, -1)):
        for col, dlon in enumerate((-1, 0, 1)):
            h, w = read_degree(folder, lat + dlat, lon + dlon)
            source, target = [], []
            for k in (row, col):
                source.append((slice(N - MARGIN, N), slice(0, N), slice(0, MARGIN))[k])
                target.append((slice(0, MARGIN), slice(MARGIN, MARGIN + N), slice(MARGIN + N, size))[k])
            height[tuple(target)], water[tuple(target)] = h[tuple(source)], w[tuple(source)]
    return height, water


def analyse(height, water):
    """(slope %, distance to water in steps, class of stream), each uint8."""
    ground = gaussian_filter(height, SMOOTH)
    slope = np.minimum(np.rint(slope_percent(ground)), NO_SLOPE - 1).astype("uint8")
    slope[water] = NO_SLOPE
    drained = drainage(np.where(water, ground - WATER_DEPTH_M, ground).astype("float32")) * PIXEL_KM2
    streams = np.digitize(drained, STREAM_KM2).astype("uint8")
    streams[water] = WATER
    metres = distance_transform_edt(streams == 0) * PIXEL_M if streams.any() else np.full(streams.shape, np.inf)
    distance = np.where(metres > MAX_M, FAR, np.rint(np.minimum(metres, MAX_M) / STEP_M)).astype("uint8")
    return slope, distance, streams


def country():
    features = json.loads((HERE / "areas.geojson").read_text())["features"]
    provinces = [shape(f["geometry"]).buffer(0) for f in features if f["properties"]["kind"] == "provinces"]
    return unary_union(provinces).buffer(0.005)


def one_degree(job):
    folder, lat, lon = job
    inside = ~geometry_mask([country()], (N, N), from_origin(lon, lat + 1, 1 / N, 1 / N))
    if not inside.any():
        return lat, lon, None
    middle = slice(MARGIN, MARGIN + N)
    layers = [layer[middle, middle] for layer in analyse(*read_around(folder, lat, lon))]
    for layer, outside in zip(layers, (NO_SLOPE, FAR, 0)):
        layer[~inside] = outside
    return lat, lon, np.stack(layers)


# Images

def tile_of(lon, lat, zoom):
    s = math.sin(math.radians(lat))
    return (lon + 180) / 360 * 2**zoom, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * 2**zoom


def tile_pixels(x, y, zoom):
    """Rows and columns of the country image under the 256 x 256 pixels of a tile."""
    side = 2**zoom
    lon = (x + (np.arange(256) + 0.5) / 256) / side * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (y + (np.arange(256) + 0.5) / 256) / side))))
    return np.floor((NORTH - lat) * N).astype(int), np.floor((lon - WEST) * N).astype(int)


def halve(four):
    """512 x 512 colours to 256 x 256; transparent pixels do not darken the others."""
    blocks = four.astype("float32").reshape(256, 2, 256, 2, 4)
    alpha = blocks[..., 3:]
    weight = alpha.sum((1, 3))
    colour = (blocks[..., :3] * alpha).sum((1, 3)) / np.maximum(weight, 1)
    return np.rint(np.concatenate([colour, weight / 4], -1)).astype("uint8")


def save(folder, zoom, x, y, pixels):
    path = folder / str(zoom) / str(x) / f"{y}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(pixels).save(path, optimize=True)


def draw(layers, folder):
    with ThreadPoolExecutor(3) as pool:
        saved = [pool.submit(save, folder / kind, *place) for kind, *place in pictures(layers)]
        for one in saved:
            one.result()
    Image.new("RGBA", (256, 256)).save(folder / "blank.png", optimize=True)


def pictures(layers):
    """(kind, zoom, x, y, pixels) of every image that shows something."""
    top = ZOOMS[-1]
    west, north = (int(v) for v in tile_of(WEST, NORTH, top))
    east, south = (int(v) for v in tile_of(EAST, SOUTH, top))
    slopes, waters = {}, {}
    for x in range(west, east + 1):
        for y in range(north, south + 1):
            rows, cols = tile_pixels(x, y, top)
            values = np.zeros((3, 256, 256), "uint8")
            values[0], values[1] = NO_SLOPE, FAR
            r_ok = (rows >= 0) & (rows < layers.shape[1])
            c_ok = (cols >= 0) & (cols < layers.shape[2])
            if r_ok.any() and c_ok.any():
                values[np.ix_(range(3), r_ok, c_ok)] = layers[:, rows[r_ok]][:, :, cols[c_ok]]
            slope, distance, streams = values
            if (slope == NO_SLOPE).all() and not streams.any():
                continue
            yield "data", top, x, y, np.dstack([slope, distance, np.zeros_like(slope)])
            colours = np.zeros((256, 256, 4), "uint8")
            for limit, colour in SLOPES:
                colours[(slope >= limit) & (slope != NO_SLOPE)] = colour
            slopes[x, y] = colours
            waters[x, y] = streams.copy()

    for zoom in reversed(ZOOMS):
        if zoom != top:
            slopes = {k: halve(v) for k, v in join_four(slopes, (4,)).items()}
            waters = {k: v.reshape(256, 2, 256, 2).max((1, 3)) for k, v in join_four(waters, ()).items()}
        for (x, y), colours in slopes.items():
            if colours[..., 3].any():
                yield "slope", zoom, x, y, colours
        for (x, y), streams in waters.items():
            shown = streams >= MIN_CLASS[zoom]
            if shown.any():
                yield "water", zoom, x, y, np.where(shown[..., None], np.uint8(BLUE), np.uint8(0))


def join_four(tiles, extra):
    joined = {}
    for (x, y), tile in tiles.items():
        whole = joined.setdefault((x // 2, y // 2), np.zeros((512, 512, *extra), "uint8"))
        whole[y % 2 * 256:][:256, x % 2 * 256:][:, :256] = tile
    return joined


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--token-file", type=pathlib.Path, required=True)
    parser.add_argument("--files", type=pathlib.Path, default=HERE / "terrain/files", help="downloaded NASADEM files")
    parser.add_argument("--out", type=pathlib.Path, default=HERE / "terrain")
    parser.add_argument("--jobs", type=int, default=2, help="about 2 GB of memory each")
    options = parser.parse_args()
    options.files.mkdir(parents=True, exist_ok=True)
    options.out.mkdir(parents=True, exist_ok=True)

    token = options.token_file.read_text().strip()
    around = [(lat, lon) for lat in range(SOUTH - 1, NORTH + 1) for lon in range(WEST - 1, EAST + 1)]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda place: download(options.files, *place, token), around))

    layers = np.zeros((3, (NORTH - SOUTH) * N, (EAST - WEST) * N), "uint8")
    layers[0], layers[1] = NO_SLOPE, FAR
    jobs = [(options.files, lat, lon) for lat in range(SOUTH, NORTH) for lon in range(WEST, EAST)]
    with ProcessPoolExecutor(options.jobs) as pool:
        for lat, lon, found in pool.map(one_degree, jobs):
            if found is not None:
                row, col = (NORTH - lat - 1) * N, (lon - WEST) * N
                layers[:, row:row + N, col:col + N] = found
                print(f"{file_name(lat, lon)} done", flush=True)

    with rasterio.open(
        options.out / "terrain.tif", "w", driver="GTiff", dtype="uint8", count=2, height=layers.shape[1],
        width=layers.shape[2], crs="EPSG:4326", transform=from_origin(WEST, NORTH, 1 / N, 1 / N), tiled=True,
        compress="deflate", interleave="band",
    ) as image:
        image.write(layers[:2])
    draw(layers, options.out / "tiles")
    print("Finished")


if __name__ == "__main__":
    main()
