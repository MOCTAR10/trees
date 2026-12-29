"""Was it forest? ESA WorldCover 2021 (10 m, CC BY 4.0), read over the network, only around the place asked for."""
import math
from functools import lru_cache

import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds

MAP = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_{ns}{lat:02d}{ew}{lon:03d}_Map.tif"
)
MAP_DEGREES = 3
TREES = 10
OPTIONS = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_MAX_RETRY": "5", "GDAL_HTTP_TIMEOUT": "60"}


def map_url(lat, lon):
    south, west = (math.floor(v / MAP_DEGREES) * MAP_DEGREES for v in (lat, lon))
    return MAP.format(ns="N" if south >= 0 else "S", lat=abs(south), ew="E" if west >= 0 else "W", lon=abs(west))


@lru_cache(maxsize=8)
def open_map(url):
    """Kept open: opening costs two seconds, reading a place almost nothing."""
    return rasterio.open(url)


def tree_share(place):
    """Part of a shape (longitude, latitude) under trees in 2021, from 0 to 1."""
    middle = place.representative_point()
    with rasterio.Env(**OPTIONS):
        image = open_map(map_url(middle.y, middle.x))
        window = from_bounds(*place.buffer(0.0002).bounds, image.transform).round_offsets().round_lengths()
        cover = image.read(1, window=window, boundless=True)
        inside = geometry_mask([place], cover.shape, image.window_transform(window), invert=True, all_touched=True)
    return float((cover[inside] == TREES).mean())
