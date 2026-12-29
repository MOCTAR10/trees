"""python -m unittest discover -s /nasa"""
import unittest
from datetime import date
from unittest import mock

import numpy as np
import opera
from rasterio.crs import CRS
from rasterio.transform import from_origin
from shapely.geometry import box

GRID = from_origin(500000, 10000000, 30, 30)
UTM = CRS.from_epsg(32732)
DAY = date(2026, 11, 1)
N = (DAY - opera.DAY_0).days


def loss(x, y, side=30, day=DAY):
    return opera.Loss(box(x, y, x + side, y + side), day, day)


class Pixels(unittest.TestCase):
    def test_keeps_only_confirmed_strong_and_recent_loss(self):
        status = np.array([[2, 3, 5, 6, 7, 8, 6, 255]], dtype="uint8")
        days = np.array([[N, N, N, N, N, N, N - 1, N]], dtype="int16")
        self.assertEqual(opera.recent(status, days, DAY).tolist(), [[False, False, False, True, False, True, False, False]])

    def test_area_and_dates_of_the_shapes(self):
        days = np.full((10, 10), N, dtype="int16")
        days[5:] = N + 3
        found = opera.pixels_to_losses(np.ones((10, 10), bool), days, GRID, UTM)
        self.assertEqual(sorted(o.first for o in found), [DAY, date(2026, 11, 4)])
        self.assertAlmostEqual(sum(o.hectares for o in found), 9, delta=0.1)


class Join(unittest.TestCase):
    def test_near_pieces_are_one_place_with_both_dates(self):
        joined = opera.join([loss(0, 0), loss(70, 0, day=date(2026, 12, 1)), loss(500, 0)], 45)
        self.assertEqual(sorted(round(o.hectares, 2) for o in joined), [0.09, 0.18])
        both = max(joined, key=lambda o: o.hectares)
        self.assertEqual((both.first, both.last), (DAY, date(2026, 12, 1)))

    def test_the_same_pixel_in_two_tiles_counts_once(self):
        self.assertAlmostEqual(opera.join([loss(0, 0), loss(0, 0)], 45)[0].hectares, 0.09)


class Files(unittest.TestCase):
    def test_a_login_page_is_an_error_not_an_empty_tile(self):
        with mock.patch.object(opera, "get", return_value=mock.Mock(content=b"<!DOCTYPE html>")):
            with self.assertRaises(opera.OperaError):
                opera.read("https://example.org", "token")


if __name__ == "__main__":
    unittest.main()
