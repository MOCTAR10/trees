"""Régression · équipe et avancement d'une AAC : l'entreprise affecte ses agents, aucun « chantier » à ouvrir."""

from tests_e2e.helpers import authorised_trees, project_scan


def _team(world, actor: str, aac: str, agents: list[str], expect=200):
    return world.p.call(
        actor,
        "PUT",
        f"/api/aac/{world.aac[aac]}/team",
        json={"user_ids": [world.user[a] for a in agents]},
        expect=expect,
    )


def _card(world, actor: str, aac: str = "hob1") -> dict | None:
    return next((a for a in world.p.get(actor, "/api/aac") if a["id"] == world.aac[aac]), None)


def test_l_entreprise_affecte_ses_agents_a_son_aac(world):
    """L'entreprise choisit l'équipe de son AAC ; l'agent la voit sur son Accueil, sans invitation à accepter."""
    _team(world, "hob.dg", "hob1", ["hob.agent1", "hob.agent2"])
    assert {m["user_id"] for m in _card(world, "hob.dg")["team"]} == {
        world.user["hob.agent1"],
        world.user["hob.agent2"],
    }
    home = world.p.get("hob.agent2", "/api/home/summary")["aacs"]
    assert world.aac["hob1"] in {a["id"] for a in home}
    _team(world, "hob.dg", "hob1", ["hob.agent1"])
    assert _card(world, "hob.agent2") is None and _card(world, "hob.agent1")


def test_l_equipe_reste_dans_l_entreprise(world):
    """Une entreprise n'affecte que ses propres agents, à ses propres AAC ; un agent n'affecte personne."""
    _team(world, "hob.dg", "hob1", ["mas.agent1"], expect=422)
    _team(world, "hob.dg", "hob1", ["hob.dg"], expect=422)
    _team(world, "hob.dg", "cfn1", ["hob.agent1"], expect=404)
    _team(world, "hob.agent1", "hob1", ["hob.agent2"], expect=403)


def test_la_fiche_de_terrain_reste_dans_l_entreprise(world):
    """La fiche de terrain d'une AAC (contour, arbres, équipe) n'est lue que par son entreprise et ses agents."""
    path = f"/api/aac/{world.aac['hob1']}"
    view = world.p.get("hob.agent1", path)
    assert view["geometry"] and view["progress"]["total"] == len(view["trees"])
    assert world.p.get("hob.dg", path)["team"]
    world.p.call("cfn.dg", "GET", path, expect=404)
    world.p.call("mas.agent1", "GET", path, expect=404)


def test_tout_scan_de_l_aac_fait_avancer_la_mesure(world):
    """Un arbre est mesuré dès qu'un scan l'a mesuré, même par un agent hors de l'équipe : un seul avancement."""
    code = authorised_trees(world)[0]
    path = f"/api/aac/{world.aac['hob1']}"
    before = next(t for t in world.p.get("hob.agent2", path)["trees"] if t["tree_code"] == code)
    assert before["measured"] is False
    project_scan(world, "hob.agent2", None, i=16, tree_code=code)
    after = next(t for t in world.p.get("hob.agent2", path)["trees"] if t["tree_code"] == code)
    assert after["measured"] and after["measured_by_me"]


def test_aucun_chantier_ne_s_ouvre(world):
    """Le « chantier » n'existe plus : l'AAC est le seul cadre du travail de terrain."""
    world.p.call(
        "hob.dg",
        "POST",
        "/api/projects",
        json={"title": "Chantier", "kind": "chantier", "aac_id": world.aac["hob1"]},
        expect=422,
    )
