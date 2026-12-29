"""NASA OPERA DIST-ALERT files (30 m, Landsat and Sentinel-2): reading, and grouping pixels into places of loss.

No EarthRanger here. Every file carries the whole current state of its tile, so the newest one is enough.
"""
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import rasterio
import requests
from pyproj import Transformer
from requests.adapters import HTTPAdapter
from rasterio.features import shapes
from rasterio.io import MemoryFile
from shapely import STRtree
from shapely.geometry import shape
from shapely.ops import transform, unary_union
from urllib3.util import Retry

SEARCH = "https://cmr.earthdata.nasa.gov/search/granules.json"
PRODUCT = "OPERA_L3_DIST-ALERT-HLS_V1"
FILES_HOST = "https://data.lpdaac"
BOX = "8.6,-4.0,14.6,2.4"  # around Gabon; the provinces then decide
SEARCH_DAYS = 45  # a tile under clouds has no new file for a while

DAY_0 = date(2020, 12, 31)
CONFIRMED_STRONG = (6, 8)  # confirmed, at least half of the vegetation lost: still going on, or finished
NO_DATE = 0

METRES = "EPSG:6933"  # equal area, true distances near the equator
PIXEL_HA = 0.09

# NASA's servers fail now and then for a few seconds
RETRY = Retry(total=5, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504))


class OperaError(Exception):
    pass


@dataclass
class Loss:
    shape: object  # in METRES
    first: date
    last: date

    @property
    def hectares(self):
        return self.shape.area / 10000


def get(url, **options):
    with requests.Session() as session:
        session.mount("https://", HTTPAdapter(max_retries=RETRY))
        answer = session.get(url, timeout=(10, 60), **options)
        answer.raise_for_status()
        return answer


def newest_files(today):
    """{tile: (file name, {layer: address})}, the newest file of each tile."""
    answer = get(SEARCH, params={
        "short_name": PRODUCT, "bounding_box": BOX, "page_size": 2000,
        "temporal": f"{today - timedelta(days=SEARCH_DAYS)}T00:00:00Z,{today + timedelta(days=1)}T00:00:00Z",
    })
    newest = {}
    for entry in answer.json()["feed"]["entry"]:
        tile = re.search(r"_T(\w{5})_", entry["title"]).group(1)
        order = (entry["time_start"], entry["title"])
        if tile in newest and order <= newest[tile][0]:
            continue
        links = {}
        for link in entry.get("links", []):
            layer = re.search(r"_VEG-(DIST-STATUS|DIST-DATE)\.tif$", link["href"])
            if layer and link["href"].startswith(FILES_HOST):
                links[layer.group(1)] = link["href"]
        if len(links) == 2:
            newest[tile] = (order, entry["title"], links)
    if not newest:
        raise OperaError("NASA lists no forest loss file over Gabon")
    return {tile: (name, links) for tile, (_, name, links) in newest.items()}


def read(url, token):
    answer = get(url, headers={"Authorization": f"Bearer {token}"})
    if answer.content[:4] not in (b"II*\0", b"MM\0*"):
        # An expired token or a licence to accept gives a web page with status 200
        raise OperaError("NASA did not send an image: check the token and the licence")
    with MemoryFile(answer.content) as memory, memory.open() as image:
        return image.read(1), image.transform, image.crs


def recent(status, days, since):
    """Pixels of strong, confirmed loss that started since that day."""
    return np.isin(status, CONFIRMED_STRONG) & (days != NO_DATE) & (days >= (since - DAY_0).days)


def tile_losses(links, token, since):
    status, grid, crs = read(links["DIST-STATUS"], token)
    days, _, _ = read(links["DIST-DATE"], token)
    return pixels_to_losses(recent(status, days, since), days, grid, crs)


def pixels_to_losses(mask, days, grid, crs):
    if not mask.any():
        return []
    to_metres = Transformer.from_crs(crs, METRES, always_xy=True).transform
    found = []
    # One shape per day of loss: the dates stay right when neighbours are joined later
    for geometry, value in shapes(days.astype("int32"), mask=mask, connectivity=8, transform=grid):
        day = DAY_0 + timedelta(days=int(value))
        found.append(Loss(transform(to_metres, shape(geometry)).buffer(0), day, day))
    return found


def join(losses, gap_m):
    """Places: shapes closer than gap_m are one place. Tiles overlap, so the same pixels may come twice."""
    if not losses:
        return []
    tree = STRtree([loss.shape for loss in losses])
    parent = list(range(len(losses)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in tree.query([loss.shape for loss in losses], predicate="dwithin", distance=gap_m).T:
        parent[root(a)] = root(b)
    groups = {}
    for i, loss in enumerate(losses):
        groups.setdefault(root(i), []).append(loss)
    return [
        Loss(unary_union([o.shape for o in g]), min(o.first for o in g), max(o.last for o in g))
        for g in groups.values()
    ]


def all_losses(token, since, today=None):
    files = newest_files(today or datetime.now(timezone.utc).date())
    with ThreadPoolExecutor(4) as pool:
        tiles = pool.map(lambda f: tile_losses(f[1], token, since), files.values())
        return files, [loss for tile in tiles for loss in tile]
