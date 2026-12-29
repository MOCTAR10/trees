"""python -m unittest discover -s /nasa"""
import pathlib
import tempfile
import unittest

import numpy as np
import rasterio
import relief
from rasterio.transform import from_origin
from shapely.geometry import box

PIXEL = 1 / 3600


class Relief(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = pathlib.Path(folder.name) / "terrain.tif"
        slope, water = np.full((100, 100), 10, "uint8"), np.full((100, 100), relief.FAR, "uint8")
        slope[:, 50:] = 40
        water[:, 20:24] = (0, 3, 6, 9)
        slope[90:] = relief.NO_SLOPE
        with rasterio.open(
            self.path, "w", driver="GTiff", dtype="uint8", count=2, height=100, width=100, crs="EPSG:4326",
            transform=from_origin(10, 1, PIXEL, PIXEL),
        ) as image:
            image.write(np.stack([slope, water]))

    def at(self, left, top, right, bottom):
        inset = PIXEL / 4
        shape = box(10 + left * PIXEL + inset, 1 - bottom * PIXEL + inset, 10 + right * PIXEL - inset, 1 - top * PIXEL - inset)
        return relief.describe(shape, self.path)

    def test_flat_place_beside_a_stream(self):
        self.assertEqual(self.at(21, 10, 30, 20), {"pente_pct": 10, "cours_eau_m": 30})

    def test_steep_place_far_from_water(self):
        self.assertEqual(self.at(60, 10, 70, 20), {"pente_pct": 40, "pente_forte_part": 100})

    def test_a_little_steep_ground_is_not_mentioned(self):
        self.assertEqual(self.at(41, 10, 51, 20), {"pente_pct": 10})

    def test_nothing_to_say_on_water_or_without_the_image(self):
        self.assertEqual(self.at(40, 92, 45, 95), {})
        self.assertEqual(relief.describe(box(10, 0.99, 10.01, 1), self.path.with_name("none.tif")), {})


if __name__ == "__main__":
    unittest.main()
