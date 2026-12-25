"""Document compass: order of the steps, checklist and linked documents."""

import re
from pathlib import Path

import pytest

from app.services import compass

CIRCUITS = [
    pytest.param(profile, title, stages, id=f"{profile}-{title}")
    for profile, circuits in compass.CIRCUITS.items()
    for title, stages in circuits
]


def _type(code, authority="DGF"):
    return {
        "code": code,
        "label": code,
        "scope_type": "company",
        "authority": authority,
        "legal_ref": "art. 1",
        "validity_months": None,
    }


@pytest.mark.parametrize(("profile", "title", "stages"), CIRCUITS)
def test_a_circuit_names_each_document_and_stage_once(profile, title, stages):
    codes = [d["code"] for s in stages for d in s["documents"]]
    keys = [s["key"] for s in stages]
    assert len(codes) == len(set(codes)) and len(keys) == len(set(keys))
    assert all(s["documents"] or s["acts"] for s in stages)


def test_build_marks_the_profile_pieces_and_who_needs_a_document():
    profiles = [
        {
            "code": "negoce_export",
            "label": "Négoce",
            "description": None,
            "doc_required": ["agrement_vente"],
        }
    ]
    catalog = [
        {
            "doc_type": "specification",
            "requires": "quittance_taxe_superficie",
            "legal_ref": "art. 234",
            "title_types": None,
            "optional": False,
            "expired_ok": False,
            "doc_label": "Spécification",
            "requires_label": "Quittance",
        }
    ]
    types = [_type("agrement_vente"), _type("specification"), _type("quittance_taxe_superficie")]
    data = compass.build(profiles, types, catalog)
    assert [a["code"] for a in data["actors"]] == ["negoce_export"]
    first = data["actors"][0]["circuits"][0]["stages"][0]["documents"]
    assert first == [
        {"code": "agrement_vente", "kind": "requis", "note": None, "in_checklist": True}
    ]
    cards = {d["code"]: d for d in data["documents"]}
    assert cards["agrement_vente"]["actors"] == ["negoce_export"]
    assert cards["specification"]["actors"] == [], "obtained from the supplier"
    assert cards["specification"]["requires"][0]["label"] == "Quittance"
    assert cards["quittance_taxe_superficie"]["required_by"][0]["code"] == "specification"


def test_every_document_of_the_circuits_is_a_known_type():
    migrations = Path(__file__).resolve().parents[2] / "db" / "migrations"
    if not migrations.is_dir():
        pytest.skip("migrations not mounted")
    known = set()
    for f in migrations.glob("*.sql"):
        known |= set(re.findall(r"\(\s*'([a-z0-9_]+)'", f.read_text(encoding="utf-8")))
    used = {
        d["code"]
        for circuits in compass.CIRCUITS.values()
        for _, stages in circuits
        for s in stages
        for d in s["documents"]
    }
    assert used <= known
