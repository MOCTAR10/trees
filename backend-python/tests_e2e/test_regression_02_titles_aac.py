"""Régression · titres, conventions, AAC, PAO et autorisation d'exploiter (art. 14)."""

from tests_e2e.helpers import declare, detail, file_act, line


def _new_title(world, kind="CFAD"):
    return world.p.post(
        "cfn.dg",
        "/api/titles",
        {
            "title_type": kind,
            "reference": world.ref(f"REG-{kind}-{world.code()}"),
            "surface_ha": 1000,
        },
        expect=201,
    )["id"]


def test_cycle_du_titre_demande_exploration_provisoire(world):
    """Une demande passe en exploration puis en convention provisoire (CPAET)."""
    tid = _new_title(world)
    assert (
        world.p.patch("admin", f"/api/titles/{tid}", {"decision": "exploration"})["status"]
        == "exploration"
    )
    world.p.patch("admin", f"/api/titles/{tid}", {"decision": "provisoire"}, expect=409)
    assert file_act(world, tid, "cpaet", f"CP-{tid}", "cfn.dg")["title_status"] == "provisoire"


def test_transition_de_titre_impossible_refusee(world):
    """Une demande ne peut pas devenir directement un titre actif (409)."""
    tid = _new_title(world)
    world.p.call("admin", "PATCH", f"/api/titles/{tid}", json={"decision": "actif"}, expect=409)


def test_rejet_de_titre_sans_motif_refuse(world):
    """Rejeter un titre exige un motif (400)."""
    tid = _new_title(world)
    world.p.call(
        "admin",
        "PATCH",
        f"/api/titles/{tid}",
        json={"decision": "rejete", "motif": " "},
        expect=400,
    )
    assert (
        world.p.patch(
            "admin", f"/api/titles/{tid}", {"decision": "rejete", "motif": "Dossier incomplet"}
        )["status"]
        == "rejete"
    )


def test_province_inconnue_refusee(world):
    """La province d'un titre doit exister parmi les 9 provinces."""
    world.p.call(
        "admin",
        "POST",
        f"/api/titles/{world.title['cfn']}/province",
        json={"province_code": "GA-99"},
        expect=404,
    )


def test_convention_definitive_exige_une_provisoire(world):
    """La convention définitive exige une convention provisoire en vigueur (409)."""
    title = world.p.post(
        "admin",
        "/api/titles/register",
        {
            "title_type": "CFAD",
            "reference": world.ref(f"REG-CD-{world.code()}"),
            "holder_org_id": world.org["gte"],
            "status": "provisoire",
        },
        expect=201,
    )
    file_act(world, title["id"], "convention_definitive", "CD-X", expect=409)
    assert file_act(world, title["id"], "cpaet", "CP-X")["title_status"] == "provisoire"


def test_le_ministere_ne_saisit_ni_convention_ni_attestation(world):
    """Le Ministère ne saisit aucune convention ni attestation : il vérifie le document téléversé."""
    base = f"/api/titles/{world.title['hob']}/conventions"
    world.p.call("admin", "POST", base, json={"convention_type": "provisoire"}, expect=405)
    conv = next(c for c in world.p.get("admin", base) if c["convention_type"] == "definitive")
    assert conv["document_id"] and conv["attestation_document_id"]
    files = world.p.get("admin", f"/api/proofs/document/{conv['attestation_document_id']}")
    assert files[0]["superseded_at"] is None


def test_la_page_de_verification_annonce_l_ordre_des_actes(world):
    """La page de vérification signale une convention définitive sans convention provisoire."""
    title = _new_title(world, "CFAD")
    doc = world.p.post(
        "cfn.dg",
        "/api/documents/upload",
        {
            "scope_type": "title",
            "scope_id": title,
            "doc_type": "convention_definitive",
            "reference": world.ref("CD-SEULE"),
        },
    )
    page = world.p.get("admin", f"/api/admin/inbox/documents/{doc['id']}")
    assert page["blocking"]
    assert any("convention provisoire" in c["label"] for c in page["checks"])


def test_un_pao_conforme_ne_cree_pas_de_permis(world):
    """Un PAO conforme ne crée aucun permis : l'AAC s'ouvre après vérification du permis téléversé."""
    aac = world.p.post(
        "admin",
        f"/api/titles/units/{world.ufa['hob']}/aacs",
        {"label": world.ref(f"REG-PERMIS-{world.code()}"), "campaign_year": 2027},
        expect=201,
    )["id"]
    path = f"/api/titles/aacs/{aac}"
    world.p.patch("hob.dg", path, {"action": "soumettre_pao", "pao_reference": world.ref("PAO-R")})
    world.p.patch("admin", path, {"action": "autoriser"})
    assert world.p.get("admin", f"{path}/authorizations") == []
    world.p.patch("admin", path, {"action": "ouvrir"}, expect=409)
    permit = world.p.post(
        "hob.dg",
        f"{path}/authorizations",
        {"authorization_type": "permis_annuel_operations", "reference": world.ref("PERMIS-R")},
        expect=201,
    )
    world.p.patch("admin", path, {"action": "ouvrir"}, expect=409)
    world.p.patch("admin", f"/api/titles/authorizations/{permit['id']}", {"decision": "delivre"})
    assert world.p.patch("admin", path, {"action": "ouvrir"})["status"] == "ouvert"


def test_action_d_aac_hors_sequence_refusee(world):
    """Ouvrir une AAC dont le PAO n'est pas approuvé est impossible (409)."""
    aac = world.p.post(
        "admin",
        f"/api/titles/units/{world.ufa['hob']}/aacs",
        {"label": world.ref(f"REG-AAC-{world.code()}"), "campaign_year": 2027},
        expect=201,
    )
    world.p.call(
        "admin", "PATCH", f"/api/titles/aacs/{aac['id']}", json={"action": "ouvrir"}, expect=409
    )


def test_rejet_d_autorisation_sans_motif_refuse(world):
    """Rejeter une autorisation d'exploiter exige un motif (400)."""
    auth = world.p.post(
        "cfn.dg",
        f"/api/titles/aacs/{world.aac['cfn1']}/authorizations",
        {"authorization_type": "certificat_assiette", "reference": world.ref(f"CA-{world.code()}")},
        expect=201,
    )
    world.p.call(
        "admin",
        "PATCH",
        f"/api/titles/authorizations/{auth['id']}",
        json={"decision": "rejete"},
        expect=400,
    )
    world.p.patch(
        "admin",
        f"/api/titles/authorizations/{auth['id']}",
        {"decision": "rejete", "motif": "Plan de sondage absent"},
    )


def test_art14_aac_d_une_autre_organisation(world):
    """Déclarer sur l'AAC d'une autre organisation est bloqué (art. 14)."""
    r = declare(world, [line(world, "Aucoumea klaineana", 95)], actor="gte.dg", expect=422)
    assert "aac" in detail(r).lower() or "art" in detail(r).lower()


def test_art14_aac_sans_autorisation(world):
    """Une AAC sans autorisation délivrée ne permet aucune déclaration."""
    aac = world.p.post(
        "admin",
        f"/api/titles/units/{world.ufa['hob']}/aacs",
        {"label": world.ref(f"REG-NOAUTH-{world.code()}"), "campaign_year": 2027},
        expect=201,
    )
    world.aac["reg_noauth"] = aac["id"]
    body = {
        "permit_type": "CFAD",
        "permit_number": world.ref("REG"),
        "aac_id": aac["id"],
        "title_id": world.title["hob"],
        "lines": [line(world, "Aucoumea klaineana", 95)],
    }
    world.p.call("hob.dg", "POST", "/api/felling/declarations", json=body, expect=422)


def test_options_d_aac_signalent_le_blocage(world):
    """Le choix d'AAC de l'entreprise indique celles qui sont bloquées et pourquoi."""
    opts = {o["id"]: o for o in world.p.get("hob.dg", "/api/felling/aac-options")}
    assert world.aac["hob1"] in opts
    assert not (opts[world.aac["hob1"]].get("blocker") or opts[world.aac["hob1"]].get("gate"))


def test_certificat_d_etude_inscrit_par_la_verification(world):
    """Le certificat PPF/EIE est téléversé par l'entreprise ; il exige une étude vérifiée conforme."""
    tid = _new_title(world, "CFAD")
    study = world.p.post(
        "cfn.dg",
        f"/api/titles/{tid}/studies",
        {"study_type": "eie", "reference": world.ref(f"EIE-{tid}"), "authority": "DGE"},
        expect=201,
    )
    code = "certificat_conformite_eie"
    file_act(world, tid, code, f"CERT-A-{tid}", "cfn.dg", expect=409)
    world.p.patch("admin", f"/api/titles/{tid}/studies/{study['id']}", {"decision": "valide"})
    out = file_act(world, tid, code, f"CERT-B-{tid}", "cfn.dg")
    assert out["study_id"] == study["id"]
    row = world.p.get("cfn.dg", f"/api/titles/{tid}/studies")[0]
    assert row["certificate_ref"] == world.ref(f"CERT-B-{tid}")
    assert row["certificate_document_id"] == out["id"]
    again = file_act(world, tid, code, f"CERT-C-{tid}", "cfn.dg")
    assert again["id"] == out["id"]
    world.p.patch(
        "admin",
        f"/api/documents/{out['id']}",
        {"status": "rejete", "notes": "Certificat illisible"},
    )
    row = world.p.get("cfn.dg", f"/api/titles/{tid}/studies")[0]
    assert row["certificate_ref"] is None
