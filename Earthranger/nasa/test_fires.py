import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import fires
import firms

NOW = datetime(2026, 12, 21, tzinfo=timezone.utc)
NOTHING = {"seen": [], "days": [], "frp": 0, "satellites": [], "confidence": []}


def seen(days):
    return firms.Detection(-0.2, 11.6, NOW + timedelta(days=days), "NOAA-20", "nominal", 3.0 + days)


class Place(unittest.TestCase):
    def test_a_place_hot_again_keeps_its_first_day_and_takes_the_last(self):
        state = fires.merged(fires.merged(NOTHING, [seen(0)]), [seen(5)])
        self.assertEqual((state["first"][:10], state["last"][:10]), ("2026-12-21", "2026-12-26"))
        self.assertEqual((len(state["seen"]), state["days"], state["frp"]), (2, ["2026-12-21", "2026-12-26"], 8.0))

    def test_a_closed_event_is_completed_but_not_reopened_after_a_silence(self):
        def goes_on(state, days):
            event = SimpleNamespace(state=state, attributes={"last": NOW.isoformat()})
            return fires.goes_on(event, firms.Fire([seen(days)]))

        self.assertTrue(goes_on("resolved", 1))
        self.assertFalse(goes_on("resolved", 5))
        self.assertTrue(goes_on("active", 5))


if __name__ == "__main__":
    unittest.main()
