"""python -m unittest discover -s /nasa   (starts Django, writes nothing)"""
import unittest
from datetime import date
from types import SimpleNamespace

import loss
from shapely.geometry import box


def event(state="new", day=1):
    return SimpleNamespace(state=state, event_time=date(2026, 11, day))


OLD = box(0, 0, 100, 100)


class Decide(unittest.TestCase):
    def test_a_new_place_needs_one_hectare(self):
        self.assertIsNone(loss.decide(box(0, 0, 90, 90), []))
        self.assertIsNone(loss.decide(OLD, [])[0])

    def test_the_same_place_again_says_nothing(self):
        self.assertIsNone(loss.decide(box(5, 5, 110, 110), [(event(), OLD)]))

    def test_an_open_place_grows_and_keeps_its_older_part(self):
        first, second = event(day=1), event(day=9)
        found, whole, _ = loss.decide(box(100, 0, 200, 100), [(second, box(200, 0, 210, 100)), (first, OLD)])
        self.assertIs(found, first)
        self.assertGreater(whole.area, OLD.area)

    def test_a_closed_place_stays_closed_and_a_large_extension_is_a_new_event(self):
        closed = [(event("resolved"), OLD)]
        self.assertIsNone(loss.decide(box(0, 0, 150, 100), closed))
        found, whole, _ = loss.decide(box(0, 0, 300, 100), closed)
        self.assertIsNone(found)
        self.assertLess(whole.area, 200 * 100)

    def test_the_outline_is_one_shape_around_separate_pixels(self):
        pixels = box(0, 0, 30, 30).union(box(70, 0, 100, 30))
        drawn = loss.outline(pixels)
        self.assertEqual(drawn.geom_type, "Polygon")
        self.assertGreater(drawn.intersection(pixels).area, 0.95 * pixels.area)
        self.assertLess(drawn.area, 2.5 * pixels.area)


if __name__ == "__main__":
    unittest.main()
