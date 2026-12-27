"""Right to fell and check before the cut (DB service mocked in-memory)."""

import asyncio
from datetime import date, timedelta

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
            {"status": "delivre", "valid_to": None, "startup_notified_at": "2026-01-10"},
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


def test_dme_reference_values():
    dme, source = dme_for("Aucoumea klaineana")
    assert dme == 70.0
    assert "provisional" in source
    assert dme_for("Xyz unknownensis") == (None, None)


def test_reserved_species_resolution():
    entry = reserved_species_for("Baillonella toxisperma")
    assert entry is not None and entry.common_name_fr == "Moabi"
    # Common trade name resolves through the shared registry / alias table.
    assert is_reserved_species("Moabi") is True
    assert reserved_species_for("Kévazingo").common_name_fr == "Kévazingo"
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


def test_the_dme_of_the_ufa_replaces_the_provisional_one(state):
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
        ([{"status": "soumis", "valid_to": None}], "authorization_pending"),
        (
            [
                {
                    "status": "delivre",
                    "valid_to": date.today() - timedelta(days=1),
                    "startup_notified_at": "2026-01-10",
                }
            ],
            "no_authorization",
        ),
        (
            [{"status": "delivre", "valid_to": None, "startup_notified_at": None}],
            "startup_not_notified",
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
        ({"title_status": "exploration"}, "title_not_exploitable"),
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
