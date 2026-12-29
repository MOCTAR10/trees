"""python -m unittest discover -s /nasa"""
import unittest
from datetime import datetime, timedelta, timezone

import firms

START = datetime(2026, 12, 21, 0, 30, tzinfo=timezone.utc)
HEADER = "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight\n"


def seen(lat, lon, hours=0):
    return firms.Detection(lat, lon, START + timedelta(hours=hours), "NOAA-20", "nominal", 3.0)


class Parse(unittest.TestCase):
    def test_keeps_the_region_and_drops_low_confidence(self):
        text = HEADER + "".join(
            f"{lat},{lon},303,0.6,0.7,2026-12-27,00:26,N20,{confidence},2.0NRT,280,1.86,N\n"
            for lat, lon, confidence in ((-0.2, 11.6, "nominal"), (-0.2, 11.6, "low"), (36.8, 6.9, "high"))
        )
        found = firms.parse(text, "NOAA-20")
        self.assertEqual([(d.lat, d.confidence) for d in found], [(-0.2, "nominal")])
        self.assertEqual(found[0].at, datetime(2026, 12, 27, 0, 26, tzinfo=timezone.utc))

    def test_a_login_page_is_an_error_not_an_empty_day(self):
        with self.assertRaises(firms.FirmsError):
            firms.parse("<!DOCTYPE html><title>Login</title>", "NOAA-20")


class Group(unittest.TestCase):
    def sizes(self, *detections):
        return sorted(len(f.detections) for f in firms.group(detections))

    def test_both_satellites_on_one_fire_give_one_fire(self):
        self.assertEqual(self.sizes(seen(-0.2, 11.6), seen(-0.203, 11.602, 1)), [2])

    def test_far_or_late_detections_are_other_fires(self):
        self.assertEqual(self.sizes(seen(-0.2, 11.6), seen(-0.22, 11.6)), [1, 1])
        self.assertEqual(self.sizes(seen(-0.2, 11.6), seen(-0.2, 11.6, 49)), [1, 1])

    def test_a_detection_between_two_fires_joins_them(self):
        self.assertEqual(self.sizes(seen(-0.2, 11.6), seen(-0.21, 11.6), seen(-0.205, 11.6, 1)), [3])


if __name__ == "__main__":
    unittest.main()
