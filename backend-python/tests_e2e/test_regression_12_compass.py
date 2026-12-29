"""Boussole documentaire : le circuit de chaque acteur suit les liens entre documents."""

import pytest


def _circuits(data):
    for actor in data["actors"]:
        for circuit in actor["circuits"]:
            documents = [d for s in circuit["stages"] for d in s["documents"]]
            yield actor["code"], circuit["title_type"], documents


def test_every_document_type_has_a_place_in_the_compass(world):
    """Chaque type de document figure dans le circuit d'au moins un acteur."""
    data = world.p.get("admin", "/api/documents/compass")
    assert [d["code"] for d in data["documents"] if not d["actors"]] == []
    assert {a["code"] for a in data["actors"]} == {
        p["code"] for p in world.p.get("admin", "/api/organizations/profiles")
    }


def test_the_circuit_holds_the_checklist_of_the_profile(world):
    """Toute pièce exigée par le profil figure dans chacun de ses circuits."""
    required = {
        p["code"]: {d["code"] for d in p["doc_required"]}
        for p in world.p.get("admin", "/api/organizations/profiles")
    }
    for actor, title, documents in _circuits(world.p.get("admin", "/api/documents/compass")):
        held = {d["code"] for d in documents if d["in_checklist"]}
        assert held == required[actor], (actor, title)


def test_a_document_comes_after_those_it_rests_on(world):
    """Dans un circuit, un document vient toujours après ceux sur lesquels il s'appuie."""
    data = world.p.get("admin", "/api/documents/compass")
    cards = {d["code"]: d for d in data["documents"]}
    outside = set()
    for actor, title, documents in _circuits(data):
        order = [d["code"] for d in documents]
        for d in documents:
            if d["kind"] == "fournisseur":
                continue
            for need in cards[d["code"]]["requires"]:
                if need["optional"] or (need["title_types"] and title not in need["title_types"]):
                    continue
                if need["code"] in order:
                    assert order.index(need["code"]) < order.index(d["code"]), (actor, title, d)
                else:
                    outside.add((title, d["code"], need["code"]))
    assert outside == {("PFA", "plan_amenagement", "cpaet")}, "aucune convention pour un PFA"


@pytest.mark.parametrize(
    ("actor", "profile", "titles"),
    [
        ("hob.dg", "integre", ["CFAD"]),
        ("mas.chef", "foret_communautaire", ["FC"]),
    ],
)
def test_the_compass_opens_on_the_reader_s_profile(world, actor, profile, titles):
    """Une organisation ouvre la boussole sur son propre profil et son titre."""
    data = world.p.get(actor, "/api/documents/compass")
    assert data["own_profile"] == profile
    assert set(titles) <= set(data["own_title_types"])


def test_the_compass_is_closed_to_field_agents(world):
    """L'agent de terrain n'a pas accès à la boussole documentaire."""
    world.p.call("hob.agent1", "GET", "/api/documents/compass", expect=403)


def test_the_circuits_are_the_titles_the_profile_permits(world):
    """La boussole ne montre à un profil que les titres que les textes lui permettent."""
    allowed = {
        p["code"]: set(p["allowed_title_types"]) or {None}
        for p in world.p.get("admin", "/api/organizations/profiles")
    }
    shown = {}
    for actor, title, _ in _circuits(world.p.get("admin", "/api/documents/compass")):
        shown.setdefault(actor, set()).add(title)
    assert shown == allowed


def test_the_pgg_follows_its_own_order(world):
    """Un PGG suit l'arrêté 136/MEF : pas de marteau (art. 17), taxes de surface à confirmer."""
    data = world.p.get("admin", "/api/documents/compass")
    for actor, title, documents in _circuits(data):
        kinds = {d["code"]: d["kind"] for d in documents}
        if title == "PGG":
            assert "enregistrement_marteau" not in kinds, actor
            assert kinds["quittance_taxe_superficie"] == "a_confirmer"
        elif title:
            assert kinds["enregistrement_marteau"] == "requis", (actor, title)
