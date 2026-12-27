"""Right to fell and check before the cut (DB service mocked in-memory)."""

import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest

from app.core.dme import dme_for
from app.core.reserved_species import is_reserved_species, reserved_species_for
from app.services import compliance, custody, db, felling_rules

TREE = {
    "tree_code": "GA-1",
    "status": "inventorie",
    "species_scientific_name": "Aucoumea klaineana",
    "measured_dbh_cm": 95.0,
    "located": True,
    "outside_aac": False,
    "aac_id": 11,
    "ufa_id": 3,
    "custodian_org_id": 10,
}


@pytest.fixture
def state(monkeypatch):
    st = {
        "tree": dict(TREE),
        "holder": {"holder_org_id": 10, "title_status": "actif", "aac_status": "ouvert"},
        "permits": [
            {"status": "delivre", "valid_from": None, "valid_to": None},
        ],
        "ufa_dme": [],
    }

    async def fetch_one(sql, *args):
        return st["holder"]

    async def fetch_all(sql, *args):
        if "aac_authorizations WHERE" in sql:
            return st["permits"]
        if "ufa_dme" in sql:
            return st["ufa_dme"]
        return [st["tree"]]

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    return st


def _refusal(state, **kw) -> str | None:
    return asyncio.run(custody.felling_refusal(dict(state["tree"]), **kw))


@pytest.mark.parametrize(
    ("name", "cm", "article"),
    [
        ("Okoumé", 70, "art. 3"),
        ("Pterocarpus soyauxii", 80, "art. 3"),
        ("Sapelli", 90, "art. 3"),
        ("Moabi", 90, "art. 3"),
        ("Khaya ivorensis", 80, "art. 3"),
        ("Afo", 60, "art. 3"),
        ("Diospyros crassiflora", 40, "art. 3"),
        ("Dacryodes glaucescens", 70, "art. 3"),
        ("Leplaea cedrata", 60, "art. 3"),
        ("Cylicodiscus gabunensis", 70, "art. 4"),
        ("Petersianthus macrocarpus", 70, "art. 4"),
    ],
)
def test_dme_of_the_decree(name, cm, article):
    dme, source = dme_for(name)
    assert dme == cm and article in source and "000117/2004" in source


def test_dme_of_an_unknown_name_is_not_guessed():
    assert dme_for("Xyz unknownensis") == (None, None)


def test_reserved_species_resolution():
    entry = reserved_species_for("Baillonella toxisperma")
    assert entry is not None and entry.common_name_fr == "Moabi"
    # Common trade name resolves through the shared registry / alias table.
    assert is_reserved_species("Moabi") is True
    assert reserved_species_for("Kévazingo").common_name_fr == "Kévazingo"
    # Afo is Poga oleosa: the Essia (Petersianthus) is not reserved.
    assert reserved_species_for("Afo").scientific_name == "Poga oleosa"
    assert is_reserved_species("Petersianthus macrocarpus") is False
    assert is_reserved_species("Essia") is False
    # Ordinary commercial species are not reserved.
    assert is_reserved_species("Aucoumea klaineana") is False
    assert reserved_species_for(None) is None


def test_inventoried_tree_of_an_authorised_aac_may_be_cut(state):
    assert _refusal(state) is None


@pytest.mark.parametrize(
    ("change", "words"),
    [
        ({"measured_dbh_cm": 60.0}, "Diamètre de 60"),
        ({"measured_dbh_cm": None}, "Diamètre non mesuré"),
        ({"species_scientific_name": "Baillonella toxisperma"}, "réserve"),
        ({"outside_aac": True}, "hors de l'assiette"),
        ({"located": False}, "Position GPS"),
    ],
)
def test_the_tree_itself_is_checked_before_the_cut_only(state, change, words):
    state["tree"].update(change)
    assert words in _refusal(state)
    assert _refusal(state, before_cut=False) is None


@pytest.mark.parametrize(
    ("change", "doubt"),
    [
        ({"scan_dbh_cm": 66.0, "scan_uncertainty_cm": 2.0}, True),
        ({"scan_dbh_cm": 72.0}, False),
        ({"scan_dbh_cm": 70.0}, False),
        ({"scan_dbh_cm": 66.0, "measured_dbh_cm": 60.0}, False),
        ({}, False),
    ],
)
def test_a_scan_under_the_minimum_warns_when_the_inventory_is_above(change, doubt):
    tree = {**TREE, **change}
    felling_rules.findings(tree, None)
    said = felling_rules.scan_doubt(tree)
    assert bool(said) is doubt
    if doubt:
        assert "66 cm (± 2 cm)" in said and "70 cm" in said and "95 cm" in said


def test_the_warning_never_refuses_the_cut(state):
    state["tree"]["scan_dbh_cm"] = 66.0
    assert _refusal(state) is None
    trees = [dict(state["tree"])]
    asyncio.run(custody.add_refusals(trees))
    assert trees[0]["felling_refusal"] is None and "66 cm" in trees[0]["felling_warning"]
    assert trees[0]["scan_dbh_cm"] == 66.0


def test_the_dme_of_the_ufa_replaces_the_administrative_one(state):
    state["ufa_dme"] = [
        {
            "species_scientific_name": "Aucoumea klaineana",
            "dme_cm": 100,
            "source": "Arrêté UFA",
        }
    ]
    assert "100" in _refusal(state)


@pytest.mark.parametrize("before_cut", [True, False])
def test_a_tree_to_preserve_is_never_felled(state, before_cut):
    state["tree"]["inventory_destination"] = "semencier"
    assert _refusal(state, before_cut=before_cut) == felling_rules.KEPT


@pytest.mark.parametrize(
    ("permits", "gate"),
    [
        ([], "no_authorization"),
        ([{"status": "soumis", "valid_from": None, "valid_to": None}], "authorization_pending"),
        (
            [
                {
                    "status": "delivre",
                    "valid_from": None,
                    "valid_to": date.today() - timedelta(days=1),
                }
            ],
            "no_authorization",
        ),
        (
            [
                {
                    "status": "delivre",
                    "valid_from": date.today() + timedelta(days=1),
                    "valid_to": None,
                }
            ],
            "no_authorization",
        ),
    ],
)
def test_art14_no_cut_without_a_running_authorization(state, permits, gate):
    state["permits"] = permits
    for before_cut in (True, False):
        assert compliance.GATE_LABELS[gate] in _refusal(state, before_cut=before_cut)


@pytest.mark.parametrize(
    ("holder", "gate"),
    [
        ({"holder_org_id": 99}, "aac_not_held"),
        ({"aac_status": "ferme"}, "aac_closed"),
        ({"opened_at": datetime(2020, 1, 6, tzinfo=UTC)}, "aac_expired"),
        ({"title_status": "exploration"}, "title_not_exploitable"),
        (
            {"title_status": "provisoire", "provisional_end": date(2026, 1, 1)},
            "convention_expired",
        ),
    ],
)
def test_closed_foreign_or_unexploitable_aac(state, holder, gate):
    state["holder"] = {**state["holder"], **holder}
    assert compliance.GATE_LABELS[gate] in _refusal(state)


def test_a_tree_without_aac_is_refused(state):
    state["tree"]["aac_id"] = None
    assert "sans AAC" in _refusal(state)


def test_the_list_kept_on_the_phone_gives_the_same_answer(state):
    state["tree"]["measured_dbh_cm"] = 60.0
    trees = [dict(state["tree"])]
    asyncio.run(custody.add_refusals(trees))
    assert trees[0]["felling_refusal"] == _refusal(state)


def _gate(on=None):
    return asyncio.run(compliance.authorization_gate(11, 10, on))


def test_the_right_to_fell_is_judged_on_the_day_of_the_cut(state):
    state["permits"] = [
        {"status": "delivre", "valid_from": date(2025, 1, 1), "valid_to": date(2025, 12, 31)}
    ]
    assert _gate(date(2025, 6, 1)) is None
    assert _gate(date(2024, 12, 31)) == "no_authorization"
    assert _gate(date(2026, 1, 1)) == "no_authorization"
    state["holder"]["opened_at"] = datetime(2022, 6, 1, tzinfo=UTC)
    assert _gate(date(2025, 6, 1)) is None
    assert _gate(date(2025, 6, 2)) == "aac_expired"
    state["holder"] |= {"aac_status": "ferme", "closed_at": datetime(2025, 3, 1, tzinfo=UTC)}
    assert _gate(date(2025, 3, 1)) is None
    assert _gate(date(2025, 3, 2)) == "aac_closed"
    assert _gate() == "aac_closed"


def test_a_tree_above_two_metres_warns_without_refusing(state):
    state["tree"]["measured_dbh_cm"] = 210.0
    trees = [dict(state["tree"])]
    asyncio.run(custody.add_refusals(trees))
    assert trees[0]["felling_refusal"] is None
    assert "2 m" in trees[0]["felling_warning"]
