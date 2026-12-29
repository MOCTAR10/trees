"""Régression Ministère · titres, UFA, AAC, DME, conventions, autorisations, études (lecture, actes, PDF)."""

from tests_e2e.helpers import file_act


def _pdf(world, path):
    out = world.p.call("admin", "GET", path, expect=200, note=f"PDF {path}")
    assert bytes(out).startswith(b"%PDF"), path


def test_liste_et_detail_des_titres(world):
    """Le Ministère liste les titres et consulte un titre avec son statut."""
    ids = {t["id"] for t in world.p.get("admin", "/api/titles")}
    assert {world.title["hob"], world.title["cfn"], world.title["mas"]} <= ids
    title = world.p.get("admin", f"/api/titles/{world.title['hob']}")
    assert (title.get("status") or title.get("title", {}).get("status")) == "actif"


def test_ufa_et_aac_d_un_titre(world):
    """Le Ministère voit les UFA d'un titre et leurs AAC avec statut et dates."""
    units = world.p.get("admin", f"/api/titles/{world.title['hob']}/units")
    assert any(u["id"] == world.ufa["hob"] for u in units)
    aacs = {a["id"]: a for a in world.p.get("admin", f"/api/titles/units/{world.ufa['hob']}/aacs")}
    assert aacs[world.aac["hob1"]]["status"] == "ouvert"
    assert aacs[world.aac["hob0"]]["status"] == "ferme"


def test_dme_d_ufa_fixe_puis_retire(world):
    """Un DME officiel d'UFA prime sur le provisoire ; retiré, le provisoire s'applique de nouveau."""
    ufa = world.p.post(
        "admin",
        f"/api/titles/{world.title['hob']}/units",
        {"label": world.ref(f"REG-UFA-{world.code()}")},
        expect=201,
    )["id"]
    world.p.put(
        "admin",
        f"/api/titles/units/{ufa}/dme",
        {
            "entries": [
                {"species_scientific_name": "Lophira alata", "dme_cm": 90, "source": "Arrêté test"}
            ]
        },
    )

    def lophira():
        rows = world.p.get("admin", f"/api/titles/units/{ufa}/dme")
        rows = rows.get("entries", rows) if isinstance(rows, dict) else rows
        return next(r for r in rows if r["species_scientific_name"] == "Lophira alata")

    assert lophira()["dme_cm"] == 90 and lophira()["origin"] == "ufa"
    world.p.call("admin", "DELETE", f"/api/titles/units/{ufa}/dme/Lophira alata", expect=200)
    assert lophira()["dme_cm"] == 80 and lophira()["origin"] == "administrative"
    world.p.call("hob.dg", "DELETE", f"/api/titles/units/{ufa}/dme/Lophira alata", expect=403)


def test_resiliation_de_la_convention_definitive_ramene_le_titre_en_provisoire(world):
    """Résilier la convention définitive ramène le titre en « provisoire » ; l'entreprise le voit."""
    title = world.p.post(
        "admin",
        "/api/titles/register",
        {
            "title_type": "CFAD",
            "reference": world.ref(f"REG-RES-{world.code()}"),
            "holder_org_id": world.org["cfn"],
            "status": "provisoire",
        },
        expect=201,
    )["id"]
    file_act(world, title, "cpaet", "CP-RES")
    assert file_act(world, title, "convention_definitive", "CD-RES")["title_status"] == "actif"
    final = world.p.get("admin", f"/api/titles/{title}/conventions")[0]
    assert final["convention_type"] == "definitive" and final["document_id"]
    assert any(
        t["id"] == title and t["status"] == "actif"
        for t in world.p.get("cfn.dg", "/api/organizations/me/titles")
    )
    world.p.patch(
        "admin",
        f"/api/titles/{title}/conventions/{final['id']}",
        {"status": "resiliee", "motif": "Manquements au cahier des charges"},
    )
    assert any(
        t["id"] == title and t["status"] == "provisoire"
        for t in world.p.get("cfn.dg", "/api/organizations/me/titles")
    )
    convs = world.p.get("admin", f"/api/titles/{title}/conventions")
    assert {c["status"] for c in convs} >= {"resiliee"}


def test_pdf_des_actes_du_titre(world):
    """Conventions, autorisations et études ont chacune leur PDF."""
    conv = world.p.get("admin", f"/api/titles/{world.title['hob']}/conventions")[0]
    _pdf(world, f"/api/titles/{world.title['hob']}/conventions/{conv['id']}/pdf")
    auth = world.p.get("admin", f"/api/titles/aacs/{world.aac['hob1']}/authorizations")[0]
    _pdf(world, f"/api/titles/authorizations/{auth['id']}/pdf")
    study = world.p.get("admin", f"/api/titles/{world.title['hob']}/studies")[0]
    _pdf(world, f"/api/titles/{world.title['hob']}/studies/{study['id']}/pdf")


def test_autorisations_d_une_aac_avec_leurs_dates(world):
    """Le Ministère voit les autorisations d'une AAC : date du document et date de vérification."""
    auths = world.p.get("admin", f"/api/titles/aacs/{world.aac['hob1']}/authorizations")
    done = next(a for a in auths if a["status"] == "delivre")
    assert done["issued_at"] and done["verified_at"][:10] != done["issued_at"]


def test_etudes_d_un_titre(world):
    """Le Ministère voit les études PPF/EIE d'un titre et leur certificat."""
    studies = world.p.get("admin", f"/api/titles/{world.title['hob']}/studies")
    assert any(
        s["study_type"] == "ppf" and s["status"] == "valide" and s.get("certificate_ref")
        for s in studies
    )


def test_titles_register_and_sheet(world):
    """Registre des titres : échéance, AAC et dossiers à vérifier ; fiche réservée au Ministère."""
    title = world.title["hob"]
    line = {t["id"]: t for t in world.p.get("admin", "/api/admin/titles")}[title]
    assert line["holder_name"] and line["ends_at"] and line["aac"] >= 1
    sheet = world.p.get("admin", f"/api/admin/titles/{title}")
    assert sheet["conventions"][0]["convention_type"] == "definitive"
    assert len(sheet["pending"]) == line["pending"]
    aacs = {a["id"]: a for u in sheet["units"] for a in u["aacs"]}
    assert aacs[world.aac["hob1"]]["permit_verified"]
    assert any(p["aac_id"] == world.aac["hob1"] and p["file_id"] for p in sheet["pieces"])
    world.p.call("admin", "GET", "/api/admin/titles/0", expect=404)
    world.p.call("hob.dg", "GET", f"/api/admin/titles/{title}", expect=403)
