"""Régression Entreprise · projets ouverts et résidus de coupe."""

from tests_e2e.helpers import project_scan
from tools.pilot_client import sql


def _new_project(world, title: str, participation: str = "invitation") -> int:
    out = world.p.post(
        "hob.dg",
        "/api/projects",
        {
            "title": title,
            "description": f"Régression [{world.ns}]",
            "participation": participation,
        },
        expect=(200, 201),
    )
    return out["id"]


def test_projet_sur_invitation(world):
    """Sur un projet « sur invitation », seul l'invité rejoint ; il peut ensuite le quitter."""
    pid = _new_project(world, f"Projet invitation {world.code()}")
    world.p.call("hob.agent2", "POST", f"/api/projects/{pid}/join", expect=403)
    world.p.call("hob.agent2", "POST", f"/api/projects/{pid}/accept", expect=404)
    world.p.post(
        "hob.dg", f"/api/projects/{pid}/invite", {"emails": [world.email("hob.agent2")]}, expect=200
    )
    world.p.post("hob.agent2", f"/api/projects/{pid}/accept", expect=200)
    world.p.post("hob.agent2", f"/api/projects/{pid}/leave", expect=200)
    world.p.post(
        "hob.dg", f"/api/projects/{pid}/invite", {"emails": [world.email("hob.agent1")]}, expect=200
    )
    world.p.post("hob.agent1", f"/api/projects/{pid}/decline", expect=200)


def test_projet_sur_invitation_visible_des_seuls_invites(world):
    """Un projet « sur invitation » n'apparaît que chez son créateur et chez les personnes invitées."""
    pid = _new_project(world, f"Projet discret {world.code()}")

    def seen(actor: str) -> bool:
        return pid in {p["id"] for p in world.p.get(actor, "/api/projects")}

    assert seen("hob.dg") and not seen("hob.agent1") and not seen("cfn.dg")
    world.p.post(
        "hob.dg", f"/api/projects/{pid}/invite", {"emails": [world.email("hob.agent1")]}, expect=200
    )
    assert seen("hob.agent1")


def test_invitation_d_un_compte_inconnu_refusee(world):
    """Inviter une adresse inconnue est refusé."""
    pid = _new_project(world, f"Projet inconnu {world.code()}")
    world.p.call(
        "hob.dg",
        "POST",
        f"/api/projects/{pid}/invite",
        json={"emails": ["personne@inconnu.ga"]},
        expect=404,
    )


def test_seul_le_createur_gere_le_projet(world):
    """Seul le créateur (ou le Ministère) invite et change le statut d'un projet."""
    pid = _new_project(world, f"Projet géré {world.code()}")
    world.p.call("cfn.dg", "POST", f"/api/projects/{pid}/invite", json={"emails": []}, expect=403)
    world.p.call(
        "cfn.dg", "POST", f"/api/projects/{pid}/status", json={"status": "closed"}, expect=403
    )
    world.p.call(
        "hob.dg", "POST", f"/api/projects/{pid}/status", json={"status": "archive"}, expect=422
    )


def test_projet_cloture_refuse_les_rattachements(world):
    """Un projet clôturé n'accepte plus de participant ni de scan."""
    pid = _new_project(world, f"Projet clos {world.code()}", participation="open")
    world.p.post("hob.dg", f"/api/projects/{pid}/status", {"status": "closed"}, expect=200)
    world.p.call("hob.agent1", "POST", f"/api/projects/{pid}/join", expect=400)
    out = project_scan(world, "hob.agent1", pid)
    assert out["project_id"] is None and out["project_note"] == "project_closed"


def test_scanner_pour_un_projet_ouvert(world):
    """Un agent qui participe à un projet ouvert scanne pour ce projet : son scan compte pour le projet."""
    pid = world.project["moabi"]
    out = project_scan(world, "mas.agent1", pid, aac="mas1", i=3)
    assert out["project_id"] == pid and out["project_note"] is None
    detail = world.p.get("mas.agent1", f"/api/projects/{pid}")
    assert detail["my_scan_count"] >= 1


def test_residus_de_coupe_reserves_a_l_entreprise(world):
    """L'entreprise retrouve ses résidus de coupe ; une autre entreprise ne les voit pas."""
    residue = sql(
        [
            (
                "INSERT INTO tree_scans_and_residues (user_id, geom, species_scientific_name, measured_dbh_cm,"
                " weight_branches_fine_kg, weight_branches_thick_kg, status, logging_company_id)"
                " VALUES ($1, ST_SetSRID(ST_MakePoint(13.61, -0.77), 4326), 'Aucoumea klaineana', 95, 420, 380,"
                " 'available', $1) RETURNING id",
                (world.user["hob.dg"],),
            )
        ]
    )[0][0]["id"]
    assert world.p.get("hob.dg", "/api/company/profile")
    mine = {r["id"]: r for r in world.p.get("hob.dg", "/api/company/residues")}
    assert mine[residue]["residue_biomass_kg"] == 800
    assert residue not in {r["id"] for r in world.p.get("cfn.dg", "/api/company/residues")}


def test_une_entreprise_participe_aux_projets_des_autres(world):
    """Une entreprise rejoint un projet ouvert, y scanne pour le projet, quitte, répond à une invitation."""
    pid = world.project["moabi"]
    world.p.post("sdl.dg", f"/api/projects/{pid}/join", expect=200)
    assert project_scan(world, "sdl.dg", pid, aac="mas1", i=4)["project_id"] == pid
    world.p.post("sdl.dg", f"/api/projects/{pid}/leave", expect=200)
    shared = _new_project(world, f"Projet partenaire {world.code()}")
    world.p.post(
        "hob.dg",
        f"/api/projects/{shared}/invite",
        {"emails": [world.email("sdl.dg"), world.email("gte.dg")]},
        expect=200,
    )
    world.p.post("sdl.dg", f"/api/projects/{shared}/accept", expect=200)
    world.p.post("gte.dg", f"/api/projects/{shared}/decline", expect=200)
    team = world.p.get("hob.dg", f"/api/projects/{shared}")
    assert team
