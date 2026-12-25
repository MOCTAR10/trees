"""Tour de contrôle : l'entreprise téléverse le document, le Ministère l'ouvre et le vérifie."""

from tools.pilot_client import SAMPLE_PDF


def _org(world, alias: str) -> int:
    return world.p.get(alias, "/api/organizations/me")["organization"]["id"]


def _piece(world, alias: str, doc_type: str, scope: str = "company", scope_id=None, **kw) -> int:
    body = {
        "scope_type": scope,
        "scope_id": scope_id or _org(world, alias),
        "doc_type": doc_type,
        "reference": f"{doc_type}-PREUVE",
    }
    return world.p.post(alias, "/api/documents/upload", body, **kw)["id"]


def test_no_verification_without_document(world):
    """Une pièce sans document joint ne peut pas être déclarée conforme."""
    doc = _piece(world, "hob.dg", "certificat_conformite_pi", "social", proof=False)
    world.p.refused(
        "admin", "PATCH", f"/api/documents/{doc}", {"status": "valide"}, 409, "Pièce sans document"
    )
    detail = world.p.get("admin", f"/api/admin/inbox/documents/{doc}")
    assert detail["blocking"] and detail["proof"]["files"] == []
    world.p.attach("hob.dg", "document", doc)
    assert world.p.patch("admin", f"/api/documents/{doc}", {"status": "valide"})


def test_ministry_opens_the_uploaded_document(world):
    """Le Ministère ouvre le document exact téléversé par l'entreprise."""
    doc = _piece(world, "hob.dg", "suivi_griefs", "social")
    detail = world.p.get("admin", f"/api/admin/inbox/documents/{doc}")
    assert detail["org_name"], "une pièce sociale indique son organisation"
    file = detail["proof"]["files"][0]
    assert world.p.get("admin", f"/api/proofs/content/{file['id']}") == SAMPLE_PDF
    assert world.p.get("hob.dg", f"/api/proofs/content/{file['id']}") == SAMPLE_PDF
    assert world.p.get("admin", f"/api/proofs/document/{doc}")[0]["sha256"] == file["sha256"]


def test_another_company_cannot_read_or_replace_a_document(world):
    """Une entreprise n'accède jamais au document d'une autre."""
    doc = _piece(world, "hob.dg", "pv_cgsp", "social")
    file = world.p.get("hob.dg", f"/api/proofs/document/{doc}")[0]
    for path in (f"/api/proofs/content/{file['id']}", f"/api/proofs/document/{doc}"):
        world.p.call("cfn.dg", "GET", path, expect=403)
    world.p.attach("cfn.dg", "document", doc, expect=403)


def test_a_new_version_restarts_the_verification(world):
    """Un nouveau dépôt garde l'ancienne version et relance la vérification."""
    doc = _piece(world, "hob.dg", "copie_plan_amenagement_psg", "social")
    world.p.patch("admin", f"/api/documents/{doc}", {"status": "valide"})
    world.p.attach("hob.dg", "document", doc, expect=409)
    assert _piece(world, "hob.dg", "copie_plan_amenagement_psg", "social") == doc
    files = world.p.get("admin", f"/api/proofs/document/{doc}")
    assert len(files) == 2 and files[0]["superseded_at"] is None and files[1]["superseded_at"]
    rows = world.p.get("admin", "/api/documents?status=soumis")
    assert any(r["id"] == doc for r in rows)


def test_company_receives_the_answer_whatever_the_document_is_filed_on(world):
    """L'entreprise reçoit la réponse du Ministère sur une pièce d'AAC comme sur les autres."""
    doc = _piece(world, "hob.dg", "plan_annuel_operation", "aac", world.aac["hob1"])
    world.p.patch(
        "admin", f"/api/documents/{doc}", {"status": "complement", "notes": "Carte illisible"}
    )
    decisions = world.p.get("hob.dg", "/api/company/space")["decisions"]
    mine = [d for d in decisions if d["kind"] == "documents" and d["id"] == doc]
    assert mine and mine[0]["motif"] == "Carte illisible"


def test_a_title_document_reaches_the_ministry(world):
    """Une pièce de titre (convention) se téléverse et se vérifie comme les autres."""
    doc = _piece(world, "hob.dg", "convention_provisoire", "title", world.title["hob"])
    detail = world.p.get("admin", f"/api/admin/inbox/documents/{doc}")
    assert detail["org_name"] and detail["approve_label"] == "Conforme"


def test_company_lists_every_document_and_where_to_file_one(world):
    """L'entreprise retrouve toutes ses pièces et les titres, UFA et AAC où en déposer."""
    doc = _piece(world, "hob.dg", "plan_amenagement", "title", world.title["hob"])
    mine = world.p.get("hob.dg", "/api/documents/mine")
    assert any(d["id"] == doc and d["legal_ref"] for d in mine["documents"])
    assert {t["scope_type"] for t in mine["targets"]} == {"title", "ufa", "aac"}
    other = world.p.get("cfn.dg", "/api/documents/mine")
    assert all(d["id"] != doc for d in other["documents"])


def test_a_piece_cannot_be_filed_for_another_organisation(world):
    """Une pièce sociale ou de produit ne se dépose que pour sa propre organisation."""
    body = {"scope_type": "social", "scope_id": _org(world, "cfn.dg"), "doc_type": "pv_cgsp"}
    world.p.refused(
        "hob.dg", "POST", "/api/documents/upload", body, 403, "Pièce d'une autre organisation"
    )


def test_a_cooperative_uploads_its_document(world):
    """Une coopérative téléverse et relit ses propres documents."""
    org = world.p.get("can.pres", "/api/cooperative/space")["organization"]["id"]
    body = {
        "scope_type": "company",
        "scope_id": org,
        "doc_type": "pv_ag_constitutive",
        "reference": "PV-AG",
    }
    doc = world.p.post("can.pres", "/api/documents/upload", body)["id"]
    file = world.p.get("can.pres", f"/api/proofs/document/{doc}")[0]
    assert world.p.get("can.pres", f"/api/proofs/content/{file['id']}") == SAMPLE_PDF


def test_compass_names_the_documents_and_their_legal_basis(world):
    """La boussole donne, par administration, les documents délivrés et leur base légale."""
    rows = {r["code"]: r for r in world.p.get("admin", "/api/admin/authorities")["authorities"]}
    pao = [d for d in rows["DP"]["documents"] if d["code"] == "plan_annuel_operation"]
    assert pao and pao[0]["legal_ref"] == "Loi 016/01 art. 45 et 121"


def test_linked_documents_are_shown_with_their_article(world):
    """Un document rattaché à d'autres montre leur état et l'article qui crée le lien."""
    title = world.p.get("hob.dg", "/api/titles")[0]["id"]
    doc = _piece(world, "hob.dg", "convention_definitive", "title", title)
    path = f"/api/admin/inbox/documents/{doc}"
    needs = {r["code"]: r for r in world.p.get("admin", path)["links"]["requires"]}
    assert set(needs) == {"plan_amenagement", "certificat_conformite_pi"}
    assert needs["plan_amenagement"]["legal_ref"] == "Loi 016/01 art. 110"

    plan = _piece(world, "hob.dg", "plan_amenagement", "title", title)
    world.p.patch("admin", f"/api/documents/{plan}", {"status": "rejete", "notes": "Illisible"})
    detail = world.p.get("admin", path)
    needs = {r["code"]: r for r in detail["links"]["requires"]}
    assert needs["plan_amenagement"]["status"] == "rejete"
    assert not needs["plan_amenagement"]["satisfied"]
    assert any(c["label"].startswith("Documents liés à régulariser") for c in detail["checks"])

    mine = {d["id"]: d for d in world.p.get("hob.dg", "/api/documents/mine")["documents"]}
    assert "convention_definitive" in [d["code"] for d in mine[plan]["links"]["required_by"]]


def test_the_company_knows_what_to_file_first(world):
    """Avant de déposer, l'entreprise voit les documents à fournir d'abord."""
    types = {t["code"]: t for t in world.p.get("hob.dg", "/api/documents/types")}
    assert types["plan_gestion"]["requires"] == ["Plan d'Aménagement"]
    assert types["agrement_exploitation"]["requires"] == []


def test_a_finished_provisional_step_is_not_an_expired_document(world):
    """Une étape provisoire arrivée à terme et suivie de l'acte suivant n'est pas à renouveler."""
    mine = world.p.get("hob.dg", "/api/documents/mine")["documents"]
    step = next(d for d in mine if d["doc_type"] == "autorisation_exploration")
    assert step["proof_state"] == "expiree"
    items = world.p.get("admin", "/api/anomalies?type=documents_expires")
    keys = {a["subject_key"] for a in (items["items"] if isinstance(items, dict) else items)}
    assert f"document:{step['id']}" not in keys
    late = world.p.get("cfn.dg", "/api/documents/mine")["documents"]
    receipt = next(d for d in late if d["doc_type"] == "quittance_redevance_surveillance")
    assert receipt["proof_state"] == "expiree" and f"document:{receipt['id']}" in keys
