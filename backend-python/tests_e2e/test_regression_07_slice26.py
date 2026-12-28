"""Régression · inventaire par scan, équipe, registre de transformation, suites des contrôles."""

import io

from PIL import Image

from tests_e2e.helpers import (
    authorised_trees,
    fell,
    inventoried,
    line,
    received_logs,
)
from tools import seed_pilot


def _scan(world, actor: str, number: str, aac: str = "hob1", i: int = 7):
    lon, lat = seed_pilot._point(world, aac, i)
    buf = io.BytesIO()
    Image.new("RGB", (640, 480), (70, 90, 60)).save(buf, "JPEG")
    r = world.p.http.request(
        "POST",
        "/api/v1/process-scan",
        data={
            "latitude": str(lat),
            "longitude": str(lon),
            "organs": "dbh",
            "circumference_cm": "260",
            "tree_number": number,
        },
        files={"images": ("dbh.jpg", buf.getvalue(), "image/jpeg")},
        headers={"Authorization": f"Bearer {world.p.tokens[actor]}"},
        timeout=180,
    )
    assert r.status_code == 200, r.text[:300]
    return r.json()


def _registry(world, code: str) -> dict | None:
    rows = world.p.get("hob.dg", "/api/felling/trees?status=inventorie")
    return next((t for t in rows if t["tree_code"] == code), None)


def test_un_numero_peint_nouveau_inscrit_l_arbre_a_l_inventaire(world):
    """Un numéro d'arbre absent de l'inventaire y inscrit l'arbre, dans l'AAC du point."""
    out = _scan(world, "hob.agent1", "N12")
    assert "tree_inventoried" in out["measurement_notes"]
    tree = _registry(world, out["tree_code"])
    assert tree and tree["aac_id"] == world.aac["hob1"] and tree["painted_number"] == "N12"


def test_un_numero_peint_deja_connu_retrouve_le_meme_arbre(world):
    """Un numéro d'arbre déjà inscrit dans l'AAC retrouve le même arbre, sans doublon."""
    first = _scan(world, "hob.agent1", "N13", i=8)
    again = _scan(world, "hob.agent1", " n13 ", i=8)
    assert again["tree_code"] == first["tree_code"]
    assert "tree_inventoried" not in again["measurement_notes"]


def test_une_tige_inventoriee_par_scan_peut_etre_abattue(world):
    """Une tige inventoriée par scan dans une AAC autorisée s'abat sans déclaration."""
    code = _scan(world, "hob.agent1", "N14", i=8)["tree_code"]
    assert _registry(world, code)["felling_refusal"] is None
    fell(world, code)
    assert _registry(world, code) is None


def test_le_meme_numero_chez_deux_entreprises_reste_deux_arbres(world):
    """Un numéro d'arbre vaut dans son AAC : le même numéro ailleurs est un autre arbre."""
    one = _scan(world, "hob.agent1", "N15", i=9)["tree_code"]
    other = _scan(world, "cfn.agent1", "N15", aac="cfn1")["tree_code"]
    assert other != one


def test_les_arbres_proches_sont_proposes_avec_leur_numero(world):
    """L'agent voit les arbres de son organisation les plus proches, puis retrouve l'un d'eux par son numéro."""
    tree = line(world, "Aucoumea klaineana", 95, i=11)
    code = inventoried(world, [tree])[0]
    here = f"latitude={tree['latitude']}&longitude={tree['longitude']}"
    near = world.p.get("hob.agent1", f"/api/felling/trees/nearby?{here}&status=inventorie")
    assert near[0]["distance_m"] == 0 and code in {t["tree_code"] for t in near}
    assert [t["distance_m"] for t in near] == sorted(t["distance_m"] for t in near)
    found = world.p.get("hob.agent1", f"/api/felling/trees/nearby?q={tree['painted_number']}")
    assert found[0]["tree_code"] == code
    assert world.p.get("hob.dg", f"/api/felling/trees/nearby?q={code}")[0]["tree_code"] == code
    assert world.p.get("cfn.agent1", f"/api/felling/trees/nearby?q={code}") == []
    assert world.p.get("cfn.dg", f"/api/felling/trees/nearby?q={code}") == []
    assert world.p.get("admin", f"/api/felling/trees/nearby?q={code}")[0]["org_name"]


def test_la_reference_sntbg_retrouve_l_arbre(world):
    """La référence SNTBG gardée à l'abattage retrouve l'arbre."""
    code = authorised_trees(world)[0]
    fell(world, code, sntbg_ref=f"SNTBG-{code}")
    found = world.p.get("hob.agent1", f"/api/felling/trees/nearby?q=SNTBG-{code}")
    assert [t["tree_code"] for t in found] == [code]


def test_un_lot_doit_citer_des_grumes_receptionnees_par_l_usine(world):
    """Un lot d'usine cite au moins une grume réceptionnée par l'usine elle-même."""
    body = {"product_type": "sciage", "volume_m3": 1.0}
    p = world.p
    p.call("sdl.dg", "POST", "/api/mill/outputs", json={**body, "tree_codes": []}, expect=422)
    p.call(
        "sdl.dg", "POST", "/api/mill/outputs", json={**body, "tree_codes": ["INCONNU"]}, expect=404
    )
    hob = [t["tree_code"] for t in p.get("hob.dg", "/api/felling/trees?status=abattu")]
    p.call("sdl.dg", "POST", "/api/mill/outputs", json={**body, "tree_codes": hob[:1]}, expect=403)
    transit = p.get("sdl.dg", "/api/mill/register")["stock"]
    assert all(t["tree_code"] not in hob for t in transit)


def test_des_sorties_superieures_aux_entrees_levent_une_anomalie(world):
    """Des sorties d'usine supérieures au volume reçu lèvent l'anomalie « rendement matière »."""
    codes = received_logs(world)
    reg = world.p.get("sdl.dg", "/api/mill/register")
    volume = max(reg["totals"]["input_m3"], 1.0) * 2
    world.p.post(
        "sdl.dg",
        "/api/mill/outputs",
        {"product_type": "sciage", "volume_m3": volume, "tree_codes": codes},
        expect=201,
    )
    items = world.p.get("admin", "/api/anomalies?type=rendement_matiere_anormal")
    assert any(a["org_id"] == world.org["sdl"] for a in items)


def test_un_agent_suspendu_ne_peut_plus_agir(world):
    """Un agent suspendu par son entreprise voit ses appels refusés ; seule l'entreprise gère ses agents."""
    p = world.p
    email = world.email(f"susp{world.code()[-4:]}")
    p.call(
        "hob.agent1",
        "POST",
        "/api/organizations/me/agents",
        json={"email": email, "password": "Pilote2026!", "first_name": "A", "last_name": "B"},
        expect=403,
    )
    agent = p.post(
        "hob.dg",
        "/api/organizations/me/agents",
        {"email": email, "password": "Pilote2026!", "first_name": "Jules", "last_name": "Essono"},
        expect=201,
    )
    p.login("susp", email, "Pilote2026!")
    p.get("susp", "/api/home/summary")
    p.call(
        "sdl.dg",
        "PATCH",
        f"/api/organizations/me/agents/{agent['id']}",
        json={"is_active": False},
        expect=404,
    )
    p.patch("hob.dg", f"/api/organizations/me/agents/{agent['id']}", {"is_active": False})
    p.call("susp", "GET", "/api/home/summary", expect=401)
