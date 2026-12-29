"""uv run --with numba,numpy,pillow,rasterio,requests,scipy,shapely python -m unittest nasa/test_terrain.py

terrain.py needs numba, which the server does not have: skipped there.
"""
import unittest

import numpy as np

try:
    import terrain
except ImportError:
    terrain = None


@unittest.skipUnless(terrain, "numba is only needed to calculate the terrain")
class Terrain(unittest.TestCase):
    def test_slope_of_a_regular_hillside(self):
        height = np.tile(np.arange(20) * terrain.PIXEL_M * 0.3, (20, 1))
        self.assertAlmostEqual(terrain.slope_percent(height)[10, 10], 30, places=3)

    def test_water_gathers_in_the_valley_and_leaves_a_hollow(self):
        rows, cols = np.mgrid[0:101, 0:101]
        height = (np.abs(cols - 50) * 5 + (100 - rows) * 1.0).astype("float32")  # a valley going down to the last row
        height[60:63, 49:52] -= 30  # a hollow across it
        drained = terrain.drainage(height)
        self.assertGreater(drained[100, 50], 0.8 * 101 * 101)
        self.assertGreater(drained[80, 50], drained[40, 50])
        self.assertLess(drained[50, 20], 100)

    def test_every_pixel_leaves_by_the_edge_once(self):
        height = np.random.default_rng(1).random((60, 80)).astype("float32")
        drained = terrain.drainage(height)
        self.assertLessEqual(drained.max(), 60 * 80)
        self.assertGreaterEqual(drained.min(), 1)

    def test_tile_pixels_fall_in_the_tile(self):
        x, y = (int(v) for v in terrain.tile_of(9.45, 0.39, 12))
        rows, cols = terrain.tile_pixels(x, y, 12)
        self.assertTrue(rows[0] <= (terrain.NORTH - 0.39) * terrain.N <= rows[-1])
        self.assertTrue(cols[0] <= (9.45 - terrain.WEST) * terrain.N <= cols[-1])

    def test_smaller_tiles_keep_the_colour(self):
        four = np.zeros((512, 512, 4), "uint8")
        four[0, 0] = (200, 100, 50, 200)
        self.assertEqual(terrain.halve(four)[0, 0].tolist(), [200, 100, 50, 50])


if __name__ == "__main__":
    unittest.main()
