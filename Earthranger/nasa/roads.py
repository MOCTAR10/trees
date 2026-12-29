"""Roads and forest tracks of Gabon from OpenStreetMap (ODbL), cut by square of rain (see imerg.py).

To renew the copy, outside the containers: uv run --with numpy,rasterio,requests,shapely,pyproj nasa/roads.py
Writes nasa/terrain/tiles/roads.json. Few features, many lines: one feature by square and kind of road.
"""
import json
import math
import pathlib

import requests
from imerg import COLUMNS, ROWS, SOUTH, STEP, WEST
from shapely.geometry import LineString

OUT = pathlib.Path(__file__).with_name("terrain") / "tiles/roads.json"
URL = "https://overpass-api.de/api/interpreter"
QUERY = """[out:json][timeout:90];area["ISO3166-1"="GA"][admin_level=2]->.gabon;
way(area.gabon)[highway~"^(trunk|primary|secondary|tertiary|unclassified|track)$"];out geom qt;"""

PAVED = {"asphalt", "paved", "concrete", "chipseal", "paving_stones"}
SMALL = {"track", "unclassified"}
SIMPLIFY = 0.0003  # degrees, about 30 m


def square_of(lon, lat):
    column, row = math.floor((lon - WEST) / STEP), math.floor((lat - SOUTH) / STEP)
    return row * COLUMNS + column if 0 <= column < COLUMNS and 0 <= row < ROWS else None


def pieces(points):
    """(square, line) along a road, cut where it changes square."""
    square, line = None, []
    for a, b in zip(points, points[1:]):
        parts = max(1, math.ceil(max(abs(a[0] - b[0]), abs(a[1] - b[1])) / (STEP / 5)))
        for n in range(parts):
            start, end = ([a[i] + (b[i] - a[i]) * k / parts for i in (0, 1)] for k in (n, n + 1))
            here = square_of((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
            if here != square:
                if len(line) > 1 and square is not None:
                    yield square, line
                square, line = here, [start]
            line.append(end)
    if len(line) > 1 and square is not None:
        yield square, line


def collect(ways):
    groups = {}
    for way in ways:
        tags = way["tags"]
        points = LineString([(p["lon"], p["lat"]) for p in way["geometry"]]).simplify(SIMPLIFY).coords
        kind = "track" if tags["highway"] in SMALL else "road"
        paved = tags.get("surface") in PAVED
        for square, line in pieces(list(points)):
            groups.setdefault((square, kind, paved), []).append([[round(v, 4) for v in p] for p in line])
    return {"type": "FeatureCollection", "features": [
        {
            "type": "Feature", "properties": {"square": square, "kind": kind, "paved": paved},
            "geometry": {"type": "MultiLineString", "coordinates": lines},
        } for (square, kind, paved), lines in sorted(groups.items())
    ]}


if __name__ == "__main__":
    answer = requests.post(URL, data={"data": QUERY}, headers={"User-Agent": "map-data-fetch/1.0"}, timeout=120)
    answer.raise_for_status()
    ways = [way for way in answer.json()["elements"] if len(way["geometry"]) > 1]
    if not ways:
        raise SystemExit("OpenStreetMap sent no road")
    OUT.write_text(json.dumps(collect(ways), separators=(",", ":")))
    print(len(ways), "roads,", OUT.stat().st_size // 1000, "kB")
