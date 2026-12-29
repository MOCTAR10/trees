"""Areas, steps and possibility fixed by the texts (audit of 27 Dec 2026, DB mocked)."""

import asyncio
from datetime import date

import pytest

from app.services import db, possibility, title_rules


@pytest.mark.parametrize(
    ("title", "article"),
    [
        ({"title_type": "CFAD", "surface_ha": 40_000}, "art. 97"),
        ({"title_type": "CFAD", "surface_ha": 210_000}, "art. 97"),
        ({"title_type": "CFAD", "surface_ha": 200_000, "holder_cfad_ha": 650_000}, "art. 97"),
        ({"title_type": "PFA", "surface_ha": 50_001}, "50 000 ha (art. 100)"),
        ({"title_type": "PFA", "surface_ha": 20_000}, "15 000 ha"),
        ({"title_type": "PGG", "trees": 51}, "art. 95"),
    ],
)
def test_areas_outside_the_texts(title, article):
    findings = title_rules.area_findings(title)
    assert len(findings) == 1 and article in findings[0]


@pytest.mark.parametrize(
    "title",
    [
        {"title_type": "CFAD", "surface_ha": 50_000, "holder_cfad_ha": 600_000},
        {"title_type": "CFAD", "surface_ha": None},
        {"title_type": "PFA", "surface_ha": 15_000},
        {"title_type": "PGG", "trees": 50},
        {"title_type": "FC", "surface_ha": 300},
    ],
)
def test_areas_within_the_texts(title):
    assert title_rules.area_findings(title) == []


def test_an_aac_under_a_provisional_convention_is_one_thirtieth_at_most():
    assert title_rules.aac_finding("provisoire", 60_000, 2_000) is None
    assert "1/30" in title_rules.aac_finding("provisoire", 60_000, 2_001)
    assert title_rules.aac_finding("actif", 60_000, 9_000) is None
    assert title_rules.aac_finding("provisoire", None, 9_000) is None


def test_months_end_on_a_real_day():
    assert title_rules.after_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert title_rules.after_months(date(2026, 2, 1), 12) == date(2027, 2, 1)
    assert title_rules.after_months(date(2026, 12, 31), 2) == date(2027, 2, 28)


def test_volume_beside_the_possibility(monkeypatch):
    base = {
        "label": "AAC 1",
        "campaign_year": 2026,
        "status": "ouvert",
        "title_id": 3,
        "title_ref": "T",
        "org_id": 10,
        "org_name": "Bois SA",
        "species_scientific_name": "Aucoumea klaineana",
        "measured_dbh_cm": 90.0,
        "last_at": None,
    }

    async def fetch_all(_sql, *_args):
        return [
            {**base, "aac_id": 1, "possibility_m3": 10.0, "stems": 10, "in_period": 4},
            {**base, "aac_id": 2, "possibility_m3": 1000.0, "stems": 10, "in_period": 0},
            {**base, "aac_id": 3, "possibility_m3": None, "stems": 1, "in_period": 1},
        ]

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    rows = {b["aac_id"]: b for b in asyncio.run(possibility.by_aac())}
    assert rows[1]["to_check"] and rows[1]["gap_pct"] > possibility.TOLERANCE_PCT
    assert rows[1]["stems"] == 4 and rows[1]["total_stems"] == 10
    assert not rows[2]["to_check"] and rows[2]["gap_pct"] < 0
    assert rows[3]["gap_pct"] is None and not rows[3]["to_check"]


FORESTER = {
    "name": "Société",
    "profile_label": "Exploitant forestier",
    "allowed_title_types": ["CFAD", "PFA", "PGG"],
    "is_national": None,
}


def test_type_of_title_must_be_in_the_list_of_the_profile():
    refusal = title_rules.holder_refusal("FC", FORESTER)
    assert "Exploitant forestier" in refusal and "art. 156" in refusal
    assert title_rules.holder_refusal("CFAD", FORESTER) is None
    trader = {**FORESTER, "profile_label": None, "allowed_title_types": None}
    assert "sans profil" in title_rules.holder_refusal("CFAD", trader)


def test_nationals_only():
    foreign, national = {**FORESTER, "is_national": False}, {**FORESTER, "is_national": True}
    assert "art. 96 et 99" in title_rules.holder_refusal("PFA", foreign)
    assert title_rules.holder_refusal("CFAD", foreign) is None
    assert len(title_rules.holder_findings("PFA", FORESTER)) == 1
    assert title_rules.holder_findings("PFA", national) == []
    assert title_rules.holder_findings("PGG", national) == [title_rules.PGG_HOLDER]
