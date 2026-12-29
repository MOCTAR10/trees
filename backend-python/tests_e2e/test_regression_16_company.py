"""Company space: figures and tasks read from the files themselves, one rule per test."""

import io

from openpyxl import load_workbook

from tests_e2e.helpers import inventory_csv, inventory_rows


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


def _file(rows):
    return {"file": ("inventaire.csv", inventory_csv(rows), "text/csv")}


def test_a_closed_block_stops_a_several_blocks_import_and_says_why(world):
    """Import de plusieurs AAC : une AAC fermée arrête tout le fichier et elle est nommée."""
    rows = inventory_rows(world, [("Aucoumea klaineana", 96, "oui")], aac="hob0", start=20)
    preview = world.p.call("hob.dg", "POST", "/api/inventory/preview", files=_file(rows))
    assert not preview["can_confirm"]
    assert any("2025-1" in b and "fermée" in b for b in preview["blockers"]), preview["blockers"]


def test_a_several_blocks_import_keeps_the_warnings_of_each_block(world):
    """Import de plusieurs AAC : une AAC déjà autorisée est signalée, sans empêcher l'import."""
    rows = inventory_rows(world, [("Aucoumea klaineana", 96, "oui")], aac="hob1", start=21)
    preview = world.p.call("hob.dg", "POST", "/api/inventory/preview", files=_file(rows))
    assert preview["can_confirm"]
    assert [i["code"] for i in preview["file_issues"]] == ["aac_open"]


def test_the_error_report_follows_the_chosen_block(world):
    """Le rapport d'erreurs juge le fichier pour l'AAC choisie, comme l'aperçu."""
    rows = inventory_rows(world, [("Aucoumea klaineana", 96, "oui")], aac="hob1", start=22)
    report = world.p.call(
        "hob.dg",
        "POST",
        f"/api/inventory/error-report?aac_id={world.aac['hob2']}",
        files=_file(rows),
    )
    lines = list(load_workbook(io.BytesIO(bytes(report))).active.iter_rows(values_only=True))
    assert len(lines) == 2


def test_an_authorization_needs_the_reference_of_its_document(world):
    """Une autorisation se dépose avec la référence écrite sur le document : jamais vide."""
    path = f"/api/titles/aacs/{world.aac['hob2']}/authorizations"
    world.p.call("hob.dg", "POST", path, {"reference": "  "}, expect=400, proof=False)


def test_a_diligence_takes_the_outline_of_a_block(world):
    """La diligence reprend le contour d'une AAC de l'entreprise ; un contour illisible est refusé."""
    ours = {"parcel_label": "Contour AAC", "aac_id": world.aac["hob1"]}
    made = world.p.post("hob.dg", "/api/eudr/diligence", ours, expect=201)
    assert made["inside_parcel_stem_count"] > 0
    for wrong in ("n'importe quoi", "POINT(13 0)", "POLYGON((0 0, 1 0))"):
        body = {"parcel_label": "Faux", "parcel_wkt": wrong}
        world.p.call("hob.dg", "POST", "/api/eudr/diligence", body, expect=422)
    world.p.call("cfn.dg", "POST", "/api/eudr/diligence", ours, expect=404)
