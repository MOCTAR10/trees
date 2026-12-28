"""Régression Ministère · traçabilité, transport, contrôles, anomalies, rapports."""

from urllib.parse import urlencode

from tests_e2e.helpers import felled_trees, slip


def _pdf(world, path):
    out = world.p.call("admin", "GET", path, expect=200, note=f"PDF {path}")
    assert bytes(out).startswith(b"%PDF"), path


def _rows(payload):
    return payload.get("items", payload) if isinstance(payload, dict) else payload


def test_carnet_df10_et_son_pdf(world):
    """Le Ministère consulte le carnet DF10 et son PDF."""
    rows = _rows(world.p.get("admin", "/api/traceability/df10"))
    assert any(r.get("felled_at") for r in rows)
    _pdf(world, "/api/traceability/df10/pdf")


def test_etats_periodiques_et_leur_pdf(world):
    """Le Ministère consulte les états de production d'une année et leur PDF."""
    year = 2026
    st = world.p.get("admin", f"/api/traceability/statements?year={year}")
    assert st["totals"]["stems_felled"] >= 1
    _pdf(world, f"/api/traceability/statements/pdf?year={year}")


def test_etats_annuels_transmis_vus_par_le_ministere(world):
    """Le Ministère voit les états annuels transmis par toutes les organisations."""
    filings = world.p.get("admin", "/api/traceability/filings")
    assert any(f"[{world.ns}]" in f["org_name"] for f in filings)


def test_bordereaux_liste_detail_pdf(world):
    """Le Ministère liste les bordereaux, en consulte un avec ses grumes et son PDF."""
    docs = _rows(world.p.get("admin", "/api/transport/documents"))
    assert any(d["id"] == world.slip["t1"] for d in docs)
    detail = world.p.get("admin", f"/api/transport/documents/{world.slip['t1']}")
    assert len(detail["trees"]) == 3
    _pdf(world, f"/api/transport/documents/{world.slip['t1']}/pdf")


def test_le_ministere_peut_reguler_un_bordereau(world):
    """Le Ministère peut émettre et réceptionner un bordereau bloqué (régularisation)."""
    code = felled_trees(world)[0]
    doc = slip(world, [code])
    world.p.patch("admin", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    world.p.patch("admin", f"/api/transport/documents/{doc['id']}", {"status": "receptionne"})
    tree = world.p.get("admin", f"/api/felling/trees/{code}")
    assert tree["status"] == "receptionne" and tree["custodian_name"]


def test_fiche_grume_pour_le_ministere(world):
    """Le Ministère consulte toute grume, sans action à enregistrer à sa place."""
    tree = world.p.get("admin", f"/api/felling/trees/{world.trees['d1'][0]}")
    assert tree["history"] and tree["next_event"] is None


def test_liste_des_controles_filtrable(world):
    """Le Ministère filtre ses contrôles par type et par résultat ; chacun porte sa compétence."""
    rows = world.p.get("admin", "/api/controls?type=marquage&result=non_conforme")
    assert rows and all(
        r["control_type"] == "marquage" and r["result"] == "non_conforme" for r in rows
    )
    assert all(r.get("competence_note") for r in rows)


def test_registre_des_anomalies_synthese_et_pdf(world):
    """Le registre des anomalies a sa synthèse par famille et son PDF."""
    summary = world.p.get("admin", "/api/anomalies/summary")
    assert summary.get("by_type") or summary.get("total") is not None
    _pdf(world, "/api/anomalies/pdf")


def test_filtres_du_registre_des_anomalies(world):
    """Le registre se filtre par famille et par gravité."""
    hard = world.p.get("admin", "/api/anomalies?severity=hard")
    assert hard and all(a["severity"] == "hard" for a in hard)
    one = world.p.get("admin", "/api/anomalies?type=controle_non_conforme")
    assert one and all(a["type"] == "controle_non_conforme" for a in one)


def test_tableau_de_bord_pdf(world):
    """Le tableau de bord national s'exporte en PDF."""
    _pdf(world, "/api/dashboard/pdf")


def test_files_par_type_et_par_province(world):
    """« À traiter » se filtre par type de dossier et par province."""
    decl = world.p.get("admin", "/api/admin/inbox/items?type=documents")
    assert decl and all(i["type"] == "documents" for i in decl)
    ga2 = world.p.get("admin", "/api/admin/inbox/items?province=GA-2")
    assert ga2 and all(i.get("province_code") == "GA-2" for i in ga2)


def _timber(world, **filters):
    return world.p.get("admin", "/api/admin/timber?" + urlencode({"limit": 500, **filters}))


def test_registre_du_bois_filtre_et_compte(world):
    """Le Ministère retrouve un arbre par son numéro et filtre par étape, société et AAC."""
    code = felled_trees(world, 1)[0]
    tree = world.p.get("admin", f"/api/admin/timber/{code}")
    assert tree["status"] == "abattu" and tree["needs_ref"] and tree["province_name"]
    number = _timber(world, q=f"n° {tree['painted_number']}", org_id=tree["org_id"])
    assert code in {t["tree_code"] for t in number["items"]}
    assert {t["painted_number"] for t in number["items"]} == {tree["painted_number"]}

    found = _timber(world, stage="abattu", aac_id=tree["aac_id"], flag="sans_reference")
    assert code in {t["tree_code"] for t in found["items"]}
    assert all(t["status"] == "abattu" and not t["sntbg_ref"] for t in found["items"])
    counted = sum(
        g["sans_reference"]
        for g in found["groups"]
        if g["status"] == "abattu" and g["aac_id"] == tree["aac_id"]
    )
    assert counted == len(found["items"])
    everywhere = _timber(world)["groups"]
    codes = sorted({g["province_code"] for g in everywhere if g["province_code"]})[:2]
    several = _timber(world, provinces=",".join(codes))["items"]
    assert {t["province_code"] for t in several} == set(codes)
    pdf = world.p.call("admin", "GET", f"/api/admin/timber/pdf?aac_id={tree['aac_id']}", expect=200)
    assert bytes(pdf).startswith(b"%PDF")


def test_fiche_d_un_arbre_montre_le_scan_et_le_controle(world):
    """La fiche d'un arbre réunit l'inventaire, le scan de l'agent, les documents et les contrôles."""
    trees = _timber(world, q=f"[{world.ns}]")["items"]
    code = next(t["tree_code"] for t in trees if t["scan_dbh_cm"] and t["status"] != "inventorie")
    sheet = world.p.get("admin", f"/api/admin/timber/{code}")
    assert sheet["scans"][0]["measured_dbh_cm"] == sheet["scan_dbh_cm"]
    assert sheet["scans"][0]["actor"] and "abattu" in {h["event"] for h in sheet["history"]}
    world.p.post(
        "admin",
        "/api/controls",
        {
            "control_type": "marquage",
            "result": "non_conforme",
            "tree_code": code,
            "notes": "Numéro illisible",
        },
        expect=(200, 201),
    )
    sheet = world.p.get("admin", f"/api/admin/timber/{code}")
    assert sheet["controls"][0]["result"] == "non_conforme"
    assert "controle_non_conforme" in {a["type"] for a in sheet["anomalies"]}


def test_carte_nationale_place_les_arbres_suivis(world):
    """La carte du Ministère place chaque arbre du registre à sa position, avec son étape."""
    code = felled_trees(world, 1)[0]
    out = world.p.get("admin", "/api/admin/timber/positions")
    tree = next(t for t in out["items"] if t["tree_code"] == code)
    assert tree["status"] == "abattu" and tree["org_name"] and tree["aac_id"]
    assert -4.5 < tree["latitude"] < 2.8 and 8 < tree["longitude"] < 15
    assert out["counts"]["abattu"] >= 1
    assert len(world.p.get("admin", "/api/admin/timber/positions?limit=1")["items"]) == 1


def test_recherche_de_la_carte_par_numero_et_par_entreprise(world):
    """Sur la carte, un arbre se cherche par son numéro ; une entreprise ne trouve que les siens."""
    code = felled_trees(world, 1)[0]
    trees = world.p.get("admin", "/api/admin/timber/positions")["items"]
    tree = next(t for t in trees if t["tree_code"] == code)

    def found(who, text):
        rows = world.p.get(who, f"/api/map/search?q={text}")
        return {r["code"]: r["name"] for r in rows if r["kind"] == "tree"}

    number = tree["painted_number"]
    assert found("admin", f"n%C2%B0%20{number}")[code] == f"n° {number}"
    assert code in found("hob.dg", number)
    assert code in found("hob.agent1", number)
    assert code not in found("cfn.dg", number)
    assert not found("cfn.dg", code)


def test_registre_du_bois_reserve_au_ministere(world):
    """Une entreprise ou un agent ne lit pas le registre national du bois."""
    for who in ("hob.dg", "hob.agent1"):
        world.p.call(who, "GET", "/api/admin/timber", expect=403)
        world.p.call(who, "GET", "/api/admin/timber/positions", expect=403)
    world.p.call("admin", "GET", "/api/admin/timber/INCONNU", expect=404)
