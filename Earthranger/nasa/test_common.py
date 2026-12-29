import unittest
from datetime import datetime, timedelta, timezone

from common import days_to_read, short_place


class ShortPlace(unittest.TestCase):
    def test_official_names_become_short(self):
        for name, short in (
            ("Parc national des Monts de Cristal", "Parc Monts de Cristal"),
            ("Parc national de  Moukalaba - Doudou", "Parc Moukalaba - Doudou"),
            ("Parc national de l'Ivindo", "Parc Ivindo"),
            ("Reserve Présidentielle Wonga Wongué", "Wonga-Wongué"),
            ("Akanda", "Akanda"),
        ):
            self.assertEqual(short_place({"aire_protegee": name, "province": "Estuaire"}), short)

    def test_the_shortest_of_overlapping_areas_otherwise_the_province(self):
        both = "Parc national de la Lopé, Ecosystème et paysage culturel relique de Lopé-Okanda"
        self.assertEqual(short_place({"aire_protegee": both, "province": "Ogooué-Ivindo"}), "Parc Lopé")
        self.assertEqual(short_place({"province": "Ngounié"}), "Ngounié")


class DaysToRead(unittest.TestCase):
    def test_a_stop_of_five_days_is_caught_up(self):
        now = datetime(2026, 12, 28, tzinfo=timezone.utc)
        self.assertEqual(days_to_read(2, now - timedelta(hours=1), now), 2)
        self.assertEqual(days_to_read(2, now - timedelta(days=5), now), 7)
