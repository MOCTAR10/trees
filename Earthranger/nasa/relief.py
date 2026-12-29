"""Slope and nearest probable stream of a place, read in the image that terrain.py calculated."""
import math
import pathlib

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.windows import Window, from_bounds

IMAGE = pathlib.Path(__file__).with_name("terrain") / "terrain.tif"
NO_SLOPE = 255
FAR = 255
STEP_M = 10

# Working values, not legal limits: to be replaced by those of the Ministry
STEEP_PERCENT = 30
STEEP_SHARE = 20  # % of the area, below which steep ground is not worth a word


def describe(place, path=IMAGE):
    """Fields of the event for a shape (longitude, latitude). Empty when the terrain is not calculated."""
    if not path.exists():
        return {}
    with rasterio.open(path) as image:
        west, south, east, north = place.bounds
        window = from_bounds(west, south, east, north, image.transform)
        col, row = math.floor(window.col_off), math.floor(window.row_off)
        window = Window(
            col, row, math.ceil(window.col_off + window.width) - col + 1, math.ceil(window.row_off + window.height) - row + 1
        )
        slope, water = image.read(window=window, boundless=True, fill_value=NO_SLOPE)
        inside = geometry_mask([place], slope.shape, image.window_transform(window), invert=True, all_touched=True)
    found = {}
    slopes = slope[inside & (slope != NO_SLOPE)]
    if slopes.size:
        found["pente_pct"] = int(np.median(slopes))
        steep = round(float((slopes >= STEEP_PERCENT).mean()) * 100)
        if steep >= STEEP_SHARE:
            found["pente_forte_part"] = steep
        nearest = int(water[inside].min())
        if nearest != FAR:
            found["cours_eau_m"] = nearest * STEP_M
    return found
