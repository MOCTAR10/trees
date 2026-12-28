"""Suivi du SNTBG : les 9 modules au regard de la loi, rien d'envoyé, des API ouvertes par clé."""

import pytest
from starlette.testclient import TestClient

from app.config import get_settings
from tests_e2e.helpers import authorised_trees, fell
from tools.pilot_client import sql


@pytest.fixture
def felled(world):
    """Deux arbres abattus : le premier déjà enregistré au SNTBG, le second non."""
    codes = authorised_trees(world, 2)
    for code, ref in zip(codes, ("SNTBG-A", None), strict=True):
        fell(world, code, sntbg_ref=ref)
    return codes


def _count(world, code):
    return {m["code"]: m for m in world.p.get("admin", "/api/sntbg")["modules"]}[code]


def test_la_passerelle_est_reservee_au_ministere(world):
    """Seul le Ministère voit le suivi du SNTBG ; il présente les 9 modules de l'arrêté 001/2023."""
    state = world.p.get("admin", "/api/sntbg")
    assert len(state["modules"]) == 9
    for actor in ("hob.dg", "hob.agent1"):
        world.p.call(actor, "GET", "/api/sntbg", expect=403)
    world.p.call("admin", "GET", "/api/sntbg/modules/inconnu", expect=404)


def test_un_abattage_sans_reference_est_a_verifier(world, felled):
    """Le Ministère voit chaque abattage sans référence SNTBG, avec la règle de loi du module."""
    module = _count(world, "abattage")
    assert "art. 14" in module["legal_ref"] and module["rule"]
    assert module["at_sntbg"] >= 1 and module["without_ref"] >= 1
    assert module["followed"] == module["at_sntbg"] + module["without_ref"]
    rows = world.p.get("admin", "/api/sntbg/modules/abattage")
    assert "sans_reference" in {r["status"] for r in rows}
    assert all(
        r["payload"]["painted_number"] and r["payload"]["aac"]
        for r in rows
        if r["source"] == "foresterie"
    )


def test_une_coupe_hors_autorisation_est_signalee(world, felled):
    """Un arbre abattu hors de la période d'autorisation de son AAC est signalé en premier (art. 14)."""
    before = _count(world, "abattage")["unlawful"]
    done = sql([("SELECT felled_at FROM tree_registry WHERE tree_code = $1", (felled[0],))])[0][0]
    move = "UPDATE tree_registry SET felled_at = $2::timestamptz WHERE tree_code = $1"
    sql([(move, (felled[0], done["felled_at"].replace(year=2100)))])
    try:
        assert _count(world, "abattage")["unlawful"] == before + 1
        rows = world.p.get("admin", "/api/sntbg/modules/abattage")
        row = next(r for r in rows if r["record_key"] == felled[0] and r["source"] == "foresterie")
        assert row["status"] == "sans_autorisation" and "art. 14" in row["message"]
    finally:
        sql([(move, (felled[0], done["felled_at"]))])


def test_le_stock_suit_les_grumes_abattues_pas_encore_transformees(world, felled):
    """Le module « Gestion des stocks » compte chaque grume abattue ou reçue, avec son détenteur."""
    rows = world.p.get("admin", "/api/sntbg/modules/stocks")
    found = {r["record_key"]: r["payload"] for r in rows}
    assert set(felled) <= set(found)
    assert all(found[c]["place"] == "abattu" and found[c]["stock_holder"] for c in felled)
    lots = {c: _count(world, c)["lots"] for c in ("colisage", "empotage", "controle")}
    assert lots["controle"] is None and lots["colisage"]["n"] >= lots["empotage"]["n"]


def test_le_sntbg_lit_les_api_avec_sa_cle(world, felled, monkeypatch):
    """Rien n'est envoyé au SNTBG : il lit nos API, page par page, avec la clé donnée par le Ministère."""
    if not isinstance(world.p.http, TestClient):
        pytest.skip("la clé se règle dans le processus")
    monkeypatch.setattr(get_settings(), "sntbg_inbound_key", "cle-de-test")
    key, seen, after = {"X-SNTBG-Key": "cle-de-test"}, set(), ""
    while after is not None:
        page = world.p.http.get(
            "/api/sntbg/records/abattage", params={"limit": 2, "after": after}, headers=key
        ).json()
        assert not seen & {r["key"] for r in page["records"]}
        seen |= {r["key"] for r in page["records"]}
        after = page["next"]
    assert set(felled) <= seen
    for module in (
        "inventaire",
        "carnet_chantier",
        "transformation",
        "transport",
        "stocks",
        "controle",
    ):
        assert world.p.http.get(f"/api/sntbg/records/{module}", headers=key).status_code == 200


def test_reception_par_numero_peint(world, felled, monkeypatch):
    """Le SNTBG ne connaît pas nos codes : le numéro de l'arbre et l'AAC suffisent à retrouver l'arbre."""
    if not isinstance(world.p.http, TestClient):
        pytest.skip("la clé de réception se règle dans le processus")
    monkeypatch.setattr(get_settings(), "sntbg_inbound_key", "cle-de-test")
    tree = world.p.get("admin", f"/api/admin/timber/{felled[1]}")
    record = {
        "key": f"{felled[1]}-n",
        "painted_number": tree["painted_number"],
        "aac": tree["aac_label"],
        "reference": "SNTBG-N",
    }
    r = world.p.http.post(
        "/api/sntbg/inbound/abattage",
        json={"records": [record]},
        headers={"X-SNTBG-Key": "cle-de-test"},
    )
    assert r.json() == {"rapproche": 1}
    assert world.p.get("admin", f"/api/felling/trees/{felled[1]}")["sntbg_ref"] == "SNTBG-N"


def test_reception_rapprochee_de_nos_arbres(world, felled, monkeypatch):
    """Un abattage reçu du SNTBG complète la référence manquante ; un écart est signalé, jamais corrigé."""
    if not isinstance(world.p.http, TestClient):
        pytest.skip("la clé de réception se règle dans le processus")
    monkeypatch.setattr(get_settings(), "sntbg_inbound_key", "cle-de-test")
    records = [
        {"key": f"{felled[1]}-a", "tree_code": felled[1], "reference": "SNTBG-B"},
        {"key": f"{felled[0]}-a", "tree_code": felled[0], "reference": "AUTRE"},
        {"key": f"{felled[0]}-x", "tree_code": f"{felled[0]}-X", "reference": "Z"},
    ]
    r = world.p.http.post(
        "/api/sntbg/inbound/abattage",
        json={"records": records},
        headers={"X-SNTBG-Key": "cle-de-test"},
    )
    assert r.json() == {"rapproche": 1, "ecart": 1, "inconnu": 1}
    refs = [world.p.get("admin", f"/api/felling/trees/{c}")["sntbg_ref"] for c in felled]
    assert refs == ["SNTBG-A", "SNTBG-B"]
