"""Régression · droit d'abattre et vérification avant la coupe (loi 016/01 art. 14, 49, 121, 122, 124)."""

from tests_e2e.helpers import (
    authorised_trees,
    detail,
    fell,
    inventoried,
    inventory_rows,
    inventory_upload,
    line,
)
from tools.pilot_client import sql

OKOUME = "Aucoumea klaineana"


def _refused(world, ln: dict, actor: str = "hob.dg", aac: str = "hob1") -> str:
    code = inventoried(world, [ln], actor, aac)[0]
    reason = world.p.get(actor, f"/api/felling/trees/{code}")["felling_refusal"]
    assert reason and reason == detail(fell(world, code, actor, "avant_coupe", expect=409))
    listed = world.p.get(actor, "/api/felling/trees?status=inventorie")
    assert next(t for t in listed if t["tree_code"] == code)["felling_refusal"] == reason
    return reason


def _anomalies(world, code: str) -> set[str]:
    return {a["type"] for a in world.p.get("admin", "/api/anomalies") if a["subject_key"] == code}


def test_aucune_declaration_n_est_demandee(world):
    """Aucun texte ne demande de déclaration : l'arbre inventorié d'une AAC autorisée peut être abattu."""
    code = authorised_trees(world)[0]
    tree = world.p.get("hob.agent1", f"/api/felling/trees/{code}")
    assert tree["status"] == "inventorie" and tree["next_event"] == "abattu"
    assert tree["felling_refusal"] is None
    fell(world, code)
    assert _anomalies(world, code) == set()
    world.p.call("hob.dg", "POST", "/api/felling/declarations", json={}, expect=(404, 405))


def test_scan_sous_le_dme_de_l_ufa(world):
    """Avant la coupe, un arbre sous le DME fixé pour l'UFA (75 cm) est refusé avec les deux diamètres (art. 124)."""
    reason = _refused(world, line(world, OKOUME, 72))
    assert "72" in reason and "75" in reason


def test_scan_sous_le_dme_alors_que_l_inventaire_est_au_dessus(world):
    """Un scan sous le DME avertit l'agent et le Ministère, sans interdire la coupe (art. 124)."""
    code = authorised_trees(world)[0]
    path = f"/api/felling/trees/{code}"
    assert world.p.get("hob.agent1", path)["felling_warning"] is None
    sql(
        [
            (
                "INSERT INTO tree_scans (species_scientific_name, geom, measured_dbh_cm, dbh_method,"
                " tree_code, user_id) SELECT species_scientific_name, geom, 70, 'tape_circumference',"
                " tree_code, $2 FROM tree_registry WHERE tree_code = $1",
                (code, world.user["hob.agent1"]),
            )
        ]
    )
    tree = world.p.get("hob.agent1", path)
    assert tree["felling_refusal"] is None
    assert all(n in tree["felling_warning"] for n in ("70", "75", "95"))
    listed = world.p.get("hob.agent1", "/api/felling/trees?status=inventorie")
    assert next(t for t in listed if t["tree_code"] == code)["felling_warning"]
    assert _anomalies(world, code) == {"scan_sous_dme"}
    fell(world, code)
    assert _anomalies(world, code) == {"scan_sous_dme"}


def test_scan_d_une_essence_reservee(world):
    """Avant la coupe, une essence mise en réserve (moabi) est refusée (art. 124)."""
    assert "réserve" in _refused(world, line(world, "Baillonella toxisperma", 140))


def test_scan_hors_de_l_aac(world):
    """Avant la coupe, un arbre situé hors de l'assiette de coupe est refusé."""
    far = line(world, OKOUME, 95, latitude=-0.5, longitude=13.95)
    assert "hors de l'assiette" in _refused(world, far)


def test_scan_dans_une_aac_fermee(world):
    """Avant la coupe, un arbre d'une AAC fermée est refusé."""
    assert "AAC fermée" in _refused(world, line(world, OKOUME, 95, aac="hob0"), aac="hob0")


def test_scan_dans_l_aac_d_une_autre_organisation(world):
    """Une entreprise n'abat pas dans l'AAC d'une autre organisation (art. 14)."""
    assert "autre organisation" in _refused(world, line(world, OKOUME, 95), actor="gte.dg")


def test_un_arbre_a_preserver_ne_peut_pas_etre_abattu(world):
    """Un arbre inventorié à préserver est refusé avant la coupe et à l'abattage (art. 122)."""
    rows = inventory_rows(world, [("Lophira alata", 90, "non")], aac="hob1", start=4)
    out = inventory_upload(world, rows, step="import", aac="hob1", expect=201)
    code = out["import"]["tree_codes"][0]
    for event in ("avant_coupe", "abattu"):
        assert "préserver" in detail(fell(world, code, "hob.dg", event, expect=409))


def test_une_tige_importee_a_abattre_peut_etre_abattue(world):
    """Une tige importée « à abattre : oui » dans une AAC autorisée s'abat sans autre formalité."""
    rows = inventory_rows(world, [(OKOUME, 99, "oui")], aac="hob1", start=5)
    out = inventory_upload(world, rows, step="import", aac="hob1", expect=201)
    fell(world, out["import"]["tree_codes"][0], event="avant_coupe")


def test_un_abattage_contraire_aux_regles_est_enregistre_et_signale(world):
    """Un arbre déjà au sol est enregistré même sous le DME : le Ministère voit l'anomalie grave."""
    code = inventoried(world, [line(world, OKOUME, 60)])[0]
    fell(world, code)
    assert _anomalies(world, code) == {"below_dme"}


def test_un_arbre_encroue_peut_etre_coupe_sous_le_dme(world):
    """Un arbre encroué dans un autre peut être coupé sous le DME (art. 125) : aucune anomalie."""
    code = inventoried(world, [line(world, OKOUME, 60)])[0]
    before = world.p.get("hob.agent1", f"/api/felling/trees/{code}")
    assert before["felling_refusal"] and before["lodged_allowed"]
    fell(world, code, lodged=True)
    assert _anomalies(world, code) == set()
    assert world.p.get("admin", f"/api/admin/timber/{code}")["lodged"] is True


def test_essence_cites_abattue_sans_permis_signalee(world):
    """Une essence CITES peut être abattue ; exportée sans permis, elle est signalée."""
    code = authorised_trees(world, species="Afzelia bipindensis", dbh=96)[0]
    assert world.p.get("hob.dg", f"/api/felling/trees/{code}")["felling_refusal"] is None
    fell(world, code)
    assert "cites_sans_permis" not in _anomalies(world, code)
    slip = {
        "doc_type": "specification",
        "reference": world.ref(f"SPEC-{code}"),
        "tree_codes": [code],
        "is_export": True,
    }
    doc = world.p.post("hob.dg", "/api/transport/documents", slip, expect=201)
    world.p.patch("hob.dg", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    assert "cites_sans_permis" in _anomalies(world, code)


def test_carnet_d_abattage_par_aac(world):
    """Le carnet d'abattage (art. 49) se joint par AAC, jamais avant un abattage ; l'entreprise en est avertie."""
    world.p.attach("cfn.dg", "aac_felling_log", world.aac["cfn1"], expect=409)
    fell(
        world,
        inventoried(world, [line(world, OKOUME, 95, "cfn1", 3)], "cfn.dg", "cfn1")[0],
        "cfn.agent1",
    )

    def reminded():
        todo = world.p.get("cfn.dg", "/api/company/space")["todo"]
        return world.aac["cfn1"] in [t.get("aac_id") for t in todo if t["kind"] == "felling_log"]

    assert reminded()
    world.p.attach("cfn.dg", "aac_felling_log", world.aac["cfn1"])
    assert not reminded()
    path = f"/api/proofs/aac_felling_log/{world.aac['cfn1']}"
    world.p.call("sdl.dg", "GET", path, expect=403)
    assert len(world.p.get("admin", path)) == 1


def test_reference_sntbg_de_l_abattage(world):
    """L'abattage porte la référence du SNTBG, jointe aussitôt ou plus tard."""
    now, later = authorised_trees(world, 2)
    path = f"/api/felling/trees/{later}/sntbg"
    world.p.call("hob.agent1", "PATCH", path, json={"sntbg_ref": "X"}, expect=409)
    for code, ref in ((now, "SNTBG-A"), (later, None)):
        fell(world, code, sntbg_ref=ref)
    world.p.call("sdl.dg", "PATCH", path, json={"sntbg_ref": "X"}, expect=403)
    world.p.patch("hob.agent1", path, {"sntbg_ref": "SNTBG-B"})
    world.p.patch("hob.dg", path, {"sntbg_ref": "SNTBG-C"})
    assert world.p.get("hob.dg", f"/api/felling/trees/{later}")["sntbg_ref"] == "SNTBG-C"
