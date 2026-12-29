import unittest

import insight
import sites

NIGHT, DAY = 0, 12
SITE = ("oil", None, 100)


def cause(*args):
    found = insight.explain(*args)
    return found["cause"], found["likelihood"]


class Explain(unittest.TestCase):
    def test_hot_for_days_beside_a_known_site(self):
        self.assertEqual(cause([(-1.9, 9.87, NIGHT), (-1.9, 9.87, DAY)], 6, SITE, 0), ("fixed", 3))

    def test_hot_for_days_without_a_known_site_is_less_sure(self):
        self.assertEqual(cause([(-1.9, 9.87, NIGHT)], 6, None, 0), ("fixed", 2))

    def test_seen_once_by_day_beside_a_forest_loss(self):
        self.assertEqual(cause([(-1.9, 9.87, DAY)], 1, None, 2.4), ("vegetation", 3))

    def test_too_little_is_said_unknown(self):
        self.assertEqual(cause([(-1.9, 9.87, NIGHT)], 1, None, 0), ("unknown", 0))

    def test_words_say_it_is_an_estimate(self):
        said, clues = insight.in_words(insight.explain([(-1.9, 9.87, DAY)], 6, SITE, 0))
        self.assertIn("(estimation)", said)
        self.assertIn("6 jours", clues)


class Sites(unittest.TestCase):
    def test_a_precise_kind_comes_before_a_plain_industrial_zone(self):
        known = [["industry", None, 9, -1, 9.01, -0.99], ["oil", "X", 9.012, -0.995, 9.012, -0.995]]
        self.assertEqual(insight.site_near(-0.995, 9.009, known)[0], "oil")
        self.assertIsNone(insight.site_near(-0.9, 9.009, known))

    def test_kinds(self):
        self.assertEqual(sites.kind_of({"man_made": "flare"}), "oil")
        self.assertEqual(sites.kind_of({"landuse": "industrial", "industrial": "sawmill"}), "wood")
        self.assertIsNone(sites.kind_of({"power": "plant", "plant:source": "hydro"}))


if __name__ == "__main__":
    unittest.main()
