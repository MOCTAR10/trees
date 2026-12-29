"""Company space: figures and tasks read from the files themselves, one rule per test."""


def _space(world, who):
    return world.p.get(who, "/api/company/space")


def test_a_piece_counts_wherever_it_was_filed(world):
    """Une pièce requise compte où qu'elle soit déposée : titre, AAC ou organisation, côté entreprise comme Ministère."""
    detail = world.p.get("mas.chef", "/api/organizations/me")
    status = {c["doc_type"]: c for c in detail["checklist"]}
    for code in ("plan_simple_gestion", "convention_gestion_fc"):
        assert status[code]["status"] == "valide" and status[code]["record_id"], code
    assert status["certificat_annuel_exploitation_cae"]["record_type"] == "authorization"
    missing = [c for c in detail["checklist"] if c["status"] in ("manquant", "rejete", "expire")]
    row = next(
        o
        for o in world.p.get("admin", "/api/organizations/directory")
        if o["id"] == detail["organization"]["id"]
    )
    assert row["documents_missing"] == len(missing)
    summary = _space(world, "mas.chef")["summary"]
    assert summary["pieces"] - summary["pieces_ok"] >= len(missing)


def test_a_file_at_the_ministry_is_not_a_task(world):
    """Un dossier envoyé attend le Ministère : il quitte la liste « À faire » de l'entreprise."""
    space = _space(world, "cfn.dg")
    assert space["waiting"]
    assert not [t for t in space["todo"] if t.get("status") == "soumis"]


def test_a_file_sent_back_is_a_task_with_its_reason(world):
    """Un dossier renvoyé par le Ministère, requis ou non, est à corriger avec son motif sous les yeux."""
    returned = [t for t in _space(world, "cfn.dg")["todo"] if t["kind"] == "returned"]
    assert returned and all(t["motif"] for t in returned)


def test_only_the_trees_of_its_own_open_blocks_are_to_fell(world):
    """« Arbres à abattre » ne compte que les AAC de l'entreprise où la coupe est possible ce jour."""
    targets = world.p.get("gte.dg", "/api/documents/mine")["targets"]
    held = {t["id"] for t in targets if t["scope_type"] == "aac"}
    standing = [
        r
        for r in world.p.get("gte.dg", "/api/traceability/df10")
        if r["status"] == "inventorie" and not r["abandon_code"]
    ]
    elsewhere = [r for r in standing if r["aac_id"] not in held]
    assert elsewhere, "the pilot trader keeps a tree standing in the block of another company"
    to_fell = _space(world, "gte.dg")["summary"]["to_fell"]
    assert to_fell <= len(standing) - len(elsewhere)
    assert _space(world, "hob.dg")["summary"]["to_fell"] > 0


def test_a_sawmill_sees_the_logs_it_received(world):
    """La scierie voit dans son registre les grumes reçues, sans pouvoir les porter abandonnées."""
    rows = world.p.get("sdl.dg", "/api/traceability/df10")
    received = [r for r in rows if not r["own"]]
    assert received
    world.p.call(
        "sdl.dg",
        "PATCH",
        f"/api/traceability/df10/{received[0]['tree_code']}",
        {"abandon_code": "creux"},
        expect=403,
    )
    assert _space(world, "sdl.dg")["areas"] == {"felling": False, "mill": True}
