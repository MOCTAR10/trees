"""python -m unittest discover -s /nasa"""
import unittest
from datetime import date
from unittest import mock

import imerg
import numpy as np
import roads


def rain(*days):
    return np.array(days, dtype=float).reshape(len(days), 1, 1)


class Levels(unittest.TestCase):
    def test_one_strong_day_or_several_wet_ones(self):
        for days, level in (
            ((5, 5, 5), imerg.DRY), ((20, 0, 0), imerg.FRAGILE), ((10, 20, 20), imerg.FRAGILE),
            ((50, 0, 0), imerg.WET), ((10, 45, 45), imerg.WET), ((np.nan, 0, 0), -1),
        ):
            self.assertEqual(imerg.levels(rain(*days)).item(), level, days)


class Files(unittest.TestCase):
    def test_the_late_file_wins_and_the_early_one_fills_the_last_day(self):
        def listing(_url, params):
            late = params["short_name"] == "GPM_3IMERGDL"
            names = [f"{'L' if late else 'E'}.3IMERG.{day}-S000000" for day in ("20261226", "20261227")[:1 if late else 2]]
            return mock.Mock(json=lambda: {"feed": {"entry": [{"title": name} for name in names]}})

        with mock.patch.object(imerg, "get", side_effect=listing):
            found = imerg.files(date(2026, 12, 26), date(2026, 12, 28))
        self.assertEqual({day: name[0] for day, (_, name) in found.items()}, {date(2026, 12, 26): "L", date(2026, 12, 27): "E"})

    def test_reads_the_grid_from_south_to_north_and_forgets_missing_values(self):
        lines = [f"/precipitation[0][{x}], " + ", ".join("1" if (x, y) == (3, 5) else "-9999.9" for y in range(imerg.ROWS))
                 for x in range(imerg.COLUMNS)]
        grid = imerg.parse("Dataset: x\n" + "\n".join(lines))
        self.assertEqual(grid[5, 3], 1)
        self.assertEqual(np.isnan(grid).sum(), grid.size - 1)

    def test_an_error_page_is_not_dry_weather(self):
        with self.assertRaises(imerg.RainError):
            imerg.parse("Dataset: ERROR\nstatus, 403")

    def test_a_missing_day_is_not_dry_weather(self):
        days = {date(2026, 12, d): ("c", "f") for d in (27, 26, 24, 23, 22, 21, 20)}
        with mock.patch.object(imerg, "files", return_value=days), self.assertRaises(imerg.RainError):
            imerg.last_days("token", date(2026, 12, 28))


class Roads(unittest.TestCase):
    def test_a_road_is_cut_where_the_square_changes(self):
        found = list(roads.pieces([(10.05, 0.05), (10.25, 0.05)]))
        first = roads.square_of(10.05, 0.05)
        self.assertEqual([square for square, _ in found], [first, first + 1, first + 2])
        self.assertAlmostEqual(found[0][1][-1][0], 10.1, delta=imerg.STEP / 5)
        self.assertEqual(found[0][1][-1], found[1][1][0])

    def test_squares_are_those_of_the_rain(self):
        self.assertEqual(roads.square_of(imerg.WEST + 0.35, imerg.SOUTH + 0.55), 5 * imerg.COLUMNS + 3)
        self.assertIsNone(roads.square_of(20, 0))


if __name__ == "__main__":
    unittest.main()
