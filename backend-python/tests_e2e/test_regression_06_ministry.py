"""Régression · échéances, vues du Ministère et des entreprises."""

from datetime import date


def test_etat_annuel_une_seule_fois_et_annee_close(world):
    """L'état annuel se transmet une seule fois, pour une année close."""
    world.p.call(
        "cfn.dg",
        "POST",
        "/api/traceability/statements/file",
        json={"year": date.today().year},
        expect=400,
    )
    world.p.post(
        "cfn.dg", "/api/traceability/statements/file", {"year": date.today().year - 1}, expect=201
    )
    world.p.call(
        "cfn.dg",
        "POST",
        "/api/traceability/statements/file",
        json={"year": date.today().year - 1},
        expect=409,
    )


def test_registre_des_anomalies_couvre_les_familles_du_pilote(world):
    """Le registre relève les irrégularités du pilote (fiscalité, pièces, échéances)."""
    tag = f"[{world.ns}]"
    types = {
        a["type"]
        for a in world.p.get("admin", "/api/anomalies")
        if tag in (a.get("org_name") or "")
    }
    assert {
        "taxes_impayees",
        "documents_expires",
        "etat_annuel_non_transmis",
        "aac_ouverture_depassee",
    } <= types


def test_revue_d_anomalie_motivee(world):
    """Le Ministère traite ou écarte une anomalie avec un motif."""
    tag = f"[{world.ns}]"
    a = next(
        a
        for a in world.p.get("admin", "/api/anomalies")
        if tag in (a.get("org_name") or "") and a["review_status"] == "ouverte"
    )
    world.p.post(
        "admin",
        "/api/anomalies/review",
        {
            "anomaly_type": a["type"],
            "subject_key": a["subject_key"],
            "status": "traitee",
            "decision_motif": "Suivi par la Direction Provinciale",
            "org_id": a.get("org_id"),
        },
        expect=201,
    )


def test_boussole_des_autorites(world):
    """Chaque document figure sous qui le délivre ; la feuille de route sous l'exploitant (art. 135)."""
    rows = world.p.get("admin", "/api/admin/authorities")["authorities"]
    assert {r["code"] for r in rows} == {
        "DGF",
        "DP",
        "DGFAP",
        "DGE",
        "ANPN",
        "DGICBVPF",
        "DGI",
        "DOUANES",
        "MEF",
        "AGEOS",
        "GREFFE",
        "ENTREPRISES",
    }
    assert all(r["documents"] for r in rows if r["code"] in ("DGF", "DP", "DGE", "DGICBVPF"))
    held = {r["code"]: {d["code"] for d in r["documents"]} for r in rows}
    types = world.p.get("admin", "/api/documents/compass")["documents"]
    assert set().union(*held.values()) == {d["code"] for d in types}
    assert "bordereau_roulage" in held["ENTREPRISES"]
    assert "convention_definitive" in held["MEF"]


def test_chaque_dossier_porte_sa_competence(world):
    """Chaque dossier en attente indique l'autorité compétente et le Ministère agissant."""
    items = world.p.get("admin", "/api/admin/inbox/items")
    assert items and all(i.get("acting_authority") == "Ministère des Eaux et Forêts" for i in items)
    assert all(i.get("competence_note") for i in items)


def test_tableau_de_bord_et_provinces(world):
    """Le tableau de bord et le résumé par province répondent avec des données."""
    dash = world.p.get("admin", "/api/dashboard")
    assert dash["harvest"] and dash["titles"]
    provinces = {p["code"] for p in world.p.get("admin", "/api/admin/provinces")}
    assert {"GA-2", "GA-5", "GA-6"} <= provinces


def test_un_brouillon_n_est_pas_un_transport(world):
    """Un bordereau en brouillon ne compte ni dans les bordereaux émis, ni dans le volume transporté."""
    slips = world.p.get("admin", "/api/transport/documents")
    sent = [d for d in slips if d["status"] != "brouillon"]
    assert len(sent) < len(slips)
    transport = world.p.get("admin", "/api/dashboard")["transport"]
    assert transport["documents"] == len(sent)
    assert abs(transport["volume_m3"] - sum(d["volume_m3"] or 0 for d in sent)) < 0.01


def test_seuls_les_certificats_en_cours_sont_comptes(world):
    """Un certificat refusé ou à vérifier ne compte pas parmi les certificats en cours."""
    certs = world.p.get("admin", "/api/dashboard")["certifications"]
    assert sum(s["count"] for s in certs["by_scheme"]) == certs["active"] < certs["total"]


def test_superficie_des_titres_accordes(world):
    """La superficie nationale ne compte que les titres accordés, pas les demandes ni les refus."""
    titles = world.p.get("admin", "/api/dashboard")["titles"]
    granted = sum(
        titles["by_status"].get(s, {}).get("surface_ha", 0)
        for s in ("exploration", "provisoire", "actif")
    )
    assert abs(titles["surface_ha"] - granted) < 0.01


def test_activite_des_douze_derniers_mois(world):
    """L'activité mensuelle range chaque acte à sa date réelle et ne dépasse pas les totaux."""
    dash = world.p.get("admin", "/api/dashboard")
    months = dash["activity"]
    assert len(months) == 12 and [m["month"] for m in months] == sorted(m["month"] for m in months)
    assert 0 < sum(m["felled"] for m in months) <= dash["harvest"]["stems_felled"]
    assert sum(m["transformed"] for m in months) <= dash["harvest"]["by_status"]["transforme"]
    assert sum(m["moved"] for m in months) <= dash["transport"]["documents"]


def test_aac_par_province(world):
    """Le résumé par province compte les AAC et les AAC ouvertes, sans dépasser le total national."""
    rows = world.p.get("admin", "/api/admin/provinces")
    aac = world.p.get("admin", "/api/dashboard")["aac"]
    assert any(r["aac_open"] > 0 for r in rows)
    assert all(0 <= r["aac_open"] <= r["aac"] for r in rows)
    assert sum(r["aac"] for r in rows) <= aac["total"]


def test_a_faire_de_l_usine(world):
    """L'usine voit ses bordereaux entrants et ses grumes à transformer."""
    kinds = {t["kind"] for t in world.p.get("sdl.dg", "/api/company/space")["todo"]}
    assert {"slip_incoming", "to_process"} <= kinds


def test_decisions_recues_avec_motif(world):
    """L'entreprise voit les décisions du Ministère avec leur motif."""
    decisions = world.p.get("cfn.dg", "/api/company/space")["decisions"]
    rejects = [d for d in decisions if d["outcome"] == "rejet"]
    assert rejects and all(d["motif"] for d in rejects)


def test_recovery_rate_is_measured_in_amounts(world):
    """Le recouvrement se mesure en montants : réglé, en retard et à échoir font le total dû."""
    taxes = world.p.get("admin", "/api/dashboard")["taxes"]
    assert 0 < taxes["settled_amount_fcfa"] <= taxes["dues_amount_fcfa"]
    assert taxes["settled_amount_fcfa"] + taxes["overdue_amount_fcfa"] <= taxes["dues_amount_fcfa"]


def test_pas_de_controle_de_terrain_dans_l_application(world):
    """L'application ne tient pas de contrôles de terrain : le module « Contrôle » du SNTBG n'affiche que ce qui en est reçu."""
    world.p.call("admin", "GET", "/api/controls", expect=404)
    module = next(
        m for m in world.p.get("admin", "/api/sntbg")["modules"] if m["code"] == "controle"
    )
    assert module["followed"] == 0 and module["sntbg_only"]


def test_le_ministere_ne_joint_pas_de_document(world):
    """Les documents sont joints par l'entreprise : le Ministère les vérifie, il n'en ajoute pas (403)."""
    rows = world.p.get("hob.dg", "/api/documents/mine")["documents"]
    world.p.attach("mef.dp2", "document", rows[0]["id"], expect=403)


def test_a_traiter_annonce_les_points_de_chaque_dossier(world):
    """La liste « À traiter » annonce les points que la page de chaque dossier montrera, sans en oublier un."""
    items = world.p.get("admin", "/api/admin/inbox/items?points=true")
    counts = {q["key"]: q["count"] for q in world.p.get("admin", "/api/admin/inbox")["queues"]}
    assert len(items) == sum(counts[k] for k in {i["type"] for i in items})
    seen = {}
    for item in items:
        seen.setdefault(item["type"], item)
    for kind, item in seen.items():
        page = world.p.get("admin", f"/api/admin/inbox/{kind}/{item['id']}")
        levels = [c["level"] for c in page["checks"]]
        assert item["points"] == {"ko": levels.count("ko"), "warn": levels.count("warn")}


def test_expiration_demandee_seulement_si_la_piece_expire(world):
    """La date d'expiration n'est réclamée que pour une pièce qui expire."""
    types = {d["code"]: d["validity_months"] for d in world.p.get("admin", "/api/documents/types")}
    items = world.p.get("admin", "/api/admin/inbox/items?type=documents")
    pages = [world.p.get("admin", f"/api/admin/inbox/documents/{i['id']}") for i in items]
    labels = {d["label"]: d["code"] for d in world.p.get("admin", "/api/documents/types")}
    asked = [
        labels[p["label"]]
        for p in pages
        if any(c["label"] == "Date d'expiration non renseignée" for c in p["checks"])
    ]
    assert pages and all(types[code] or code == "permis_cites_export" for code in asked)


def test_la_meme_taxe_dans_les_deux_files_se_voit(world):
    """Une quittance déposée comme pièce et comme taxe renvoie d'un dossier à l'autre, sans les confondre."""
    org = world.p.get("cfn.dg", "/api/company/space")["organization"]["id"]
    sent = {
        "doc_type": "quittance_taxe_superficie",
        "scope_type": "company",
        "scope_id": org,
        "reference": "E2E-MEME-TAXE-PIECE",
    }
    doc = world.p.call("cfn.dg", "POST", "/api/documents/upload", json=sent, expect=200)
    body = {
        "tax_type": "superficie",
        "period_year": 2026,
        "amount_fcfa": 1000,
        "paid_at": "2026-12-01",
        "receipt_ref": "E2E-MEME-TAXE",
    }
    world.p.call("cfn.dg", "POST", "/api/taxes", json=body, expect=201)
    page = world.p.get("admin", f"/api/admin/inbox/documents/{doc['id']}")
    twin = next(r for r in page["related"] if r["reference"] == "E2E-MEME-TAXE")
    back = world.p.get("admin", f"/api/admin/inbox/taxes/{twin['id']}")["related"]
    assert {"type": "documents", "id": doc["id"]}.items() <= next(
        r for r in back if r["id"] == doc["id"]
    ).items()
