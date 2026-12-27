"""Passerelle SNTBG : nos données prêtes par module, rien d'envoyé sans accès, aucune double saisie."""

import pytest
from starlette.testclient import TestClient

from app.config import get_settings
from tests_e2e.helpers import authorised_trees, fell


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
    """Seul le Ministère voit la passerelle ; elle présente les 9 modules de l'arrêté 001/2023."""
    state = world.p.get("admin", "/api/sntbg")
    assert len(state["modules"]) == 9
    for actor in ("hob.dg", "hob.agent1"):
        world.p.call(actor, "GET", "/api/sntbg", expect=403)
    world.p.call("admin", "GET", "/api/sntbg/modules/inconnu", expect=404)


def test_sans_acces_rien_n_est_envoye(world):
    """Sans accès donné par le SNTBG, l'envoi réel est refusé."""
    world.p.post("admin", "/api/sntbg/send", {"simulate": False}, expect=409)


def test_un_abattage_deja_au_sntbg_n_est_pas_renvoye(world, felled):
    """Un abattage déjà enregistré au SNTBG est « connu » ; la simulation n'écrit rien sur la grume."""
    world.p.post("admin", "/api/sntbg/prepare", expect=200)
    assert _count(world, "abattage")["outgoing"]["connu"] >= 1
    while world.p.post("admin", "/api/sntbg/send", {"simulate": True}, expect=200)["remaining"]:
        pass
    tree = world.p.get("admin", f"/api/felling/trees/{felled[1]}")
    assert tree["sntbg_ref"] is None
    assert _count(world, "abattage")["outgoing"]["pret"] == 0
    rows = [
        r
        for r in world.p.get("admin", "/api/sntbg/modules/abattage")
        if r["direction"] == "sortant"
    ]
    assert rows and all(r["payload"]["painted_number"] and r["payload"]["aac"] for r in rows)


def test_reception_par_numero_peint(world, felled, monkeypatch):
    """Le SNTBG ne connaît pas nos codes : le numéro peint et l'AAC suffisent à retrouver l'arbre."""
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
