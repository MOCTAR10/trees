"""Register of the wood: what a search means and which figures travel (DB mocked)."""

import asyncio

import pytest

from app.services import db, timber_register


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        (None, (None, None, None, None)),
        ("  ", (None, None, None, None)),
        ("n° 12", ("12", "12", None, None)),
        ("AAC 2026-1", ("aac 2026-1", "%aac 2026-1%", "%aac 2026-1%", None)),
        ("50%", ("50%", "%50\\%%", "%50\\%%", None)),
    ],
)
def test_search_terms(query, expected):
    assert timber_register.search_terms(query) == expected


def test_a_trade_name_finds_the_species():
    assert timber_register.search_terms("Okoumé")[3] == "Aucoumea klaineana"
    assert timber_register.common_name("Aucoumea klaineana") == "Okoumé"
    assert timber_register.common_name(None) is None


def test_register_passes_every_filter(monkeypatch):
    calls = []

    async def fetch_all(sql, *params):
        calls.append((sql, params))
        if "GROUP BY" in sql:
            return [{"status": "abattu", "trees": 1}]
        return [{"tree_code": "A", "species_scientific_name": "Aucoumea klaineana"}]

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    out = asyncio.run(
        timber_register.register("12", "abattu", ["GA-6", "GA-2"], 3, 4, "sans_reference", True, 50)
    )
    assert out["groups"][0]["trees"] == 1 and out["items"][0]["species_common"] == "Okoumé"
    assert calls[0][1] == ("12", "12", None, None)
    assert calls[1][1] == ("12", "12", None, None, "abattu", ["GA-6", "GA-2"], 3, 4, True, 50)
    assert "AND needs_ref" in calls[1][0]


def test_positions_count_stages_beyond_the_trees_sent(monkeypatch):
    async def fetch_all(sql, *params):
        if "GROUP BY status" in sql:
            return [{"status": "abattu", "trees": 7}]
        assert params == (1,) and "latitude IS NOT NULL" in sql
        return [{"tree_code": "A", "species_scientific_name": "Aucoumea klaineana"}]

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    out = asyncio.run(timber_register.positions(1))
    assert out["counts"] == {"abattu": 7}
    assert out["items"][0]["species_common"] == "Okoumé"
