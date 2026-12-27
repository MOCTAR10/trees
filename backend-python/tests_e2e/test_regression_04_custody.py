"""Régression · chaîne de garde de la grume (abattage → transport → réception → transformation)."""

from datetime import UTC, datetime, timedelta

from tests_e2e.helpers import authorised_trees, detail, fell, felled_trees, slip
from tools import seed_pilot, specimen
from tools.pilot_client import sql


def test_abattage_enregistre_le_carnet_df10(world):
    """L'abattage d'une tige autorisée enregistre la position, sans jamais créer de n° DF10, de la souche."""
    code = authorised_trees(world)[0]
    world.p.post(
        "hob.agent2",
        "/api/felling/events",
        {"tree_code": code, "event": "abattu", "latitude": -0.775, "longitude": 13.605},
        expect=200,
    )
    tree = world.p.get("hob.agent2", f"/api/felling/trees/{code}")
    assert tree["status"] == "abattu" and "df10_entry_no" not in tree


def test_double_abattage_refuse(world):
    """Une grume ne peut être abattue deux fois."""
    code = felled_trees(world)[0]
    world.p.call(
        "hob.agent1",
        "POST",
        "/api/felling/events",
        json={"tree_code": code, "event": "abattu"},
        expect=409,
    )


def test_transport_hors_bordereau_refuse(world):
    """Le transport ne s'enregistre pas grume par grume (bordereau obligatoire, art. 135)."""
    code = felled_trees(world)[0]
    r = world.p.call(
        "hob.agent1",
        "POST",
        "/api/felling/events",
        json={"tree_code": code, "event": "transporte"},
        expect=409,
    )
    assert "bordereau" in detail(r)


def test_bordereau_avec_grume_non_abattue_refuse(world):
    """Un bordereau ne peut porter une grume non abattue."""
    code = authorised_trees(world)[0]
    slip(world, [code], expect=409)


def test_coupe_sans_annonce_ni_scan_acceptee_et_signalee(world):
    """L'AAC autorisée, la coupe se fait sans rien annoncer ; faite sans scan du diamètre, elle est signalée."""
    code = authorised_trees(world, 1)[0]
    lon, lat = seed_pilot._point(world, "hob1", 0)
    tree = world.p.get("hob.agent1", f"/api/felling/trees/{code}")
    assert tree["next_event"] == "abattu" and tree["felling_refusal"] is None
    assert tree["scan_dbh_cm"] is None

    def seen():
        found = world.p.get("admin", "/api/admin/timber?today=true&limit=500")
        felled = sum(g["trees"] for g in found["groups"] if g["today"] and g["status"] == "abattu")
        return felled, [i for i in found["items"] if i["tree_code"] == code]

    today, before = seen()
    assert not before or not before[0]["unscanned"]
    fell(world, code, latitude=lat, longitude=lon)
    after, (item,) = seen()
    assert item["last_event"] == "abattu" and item["last_actor"] and item["unscanned"]
    assert after == today + 1 and code in _flagged(world)
    sheet = world.p.get("admin", f"/api/admin/timber/{code}")
    assert sheet["unscanned"] and sheet["history"][-1]["distance_m"] is not None


def _flagged(world) -> set[str]:
    found = world.p.get("admin", "/api/admin/timber?flag=sans_scan&limit=500")
    return {i["tree_code"] for i in found["items"]}


def _scan(world, code: str, scanned_at: datetime | None, dbh: float | None = 95) -> None:
    sql(
        [
            (
                "INSERT INTO tree_scans (species_scientific_name, geom, measured_dbh_cm, dbh_method,"
                " tree_code, user_id, scanned_at) SELECT species_scientific_name, geom, $3,"
                " 'tape_circumference', tree_code, $2, $4 FROM tree_registry WHERE tree_code = $1",
                (code, world.user["hob.agent1"], dbh, scanned_at),
            )
        ]
    )


def test_seul_un_scan_du_diametre_fait_avant_la_coupe_compte(world):
    """Un scan fait avant la coupe compte même reçu après, sans réseau ; fait après, ou sans diamètre, non."""
    on_time, no_dbh, late, offline = authorised_trees(world, 4)
    _scan(world, on_time, None)
    assert world.p.get("hob.agent1", f"/api/felling/trees/{on_time}")["scan_dbh_cm"] == 95
    listed = world.p.get("hob.agent1", "/api/felling/trees?status=inventorie")
    assert next(t for t in listed if t["tree_code"] == on_time)["scan_dbh_cm"] == 95
    _scan(world, no_dbh, None, dbh=None)
    for code in (on_time, no_dbh, late, offline):
        fell(world, code)
    _scan(world, late, None)
    _scan(world, offline, datetime.now(UTC) - timedelta(hours=1))
    assert _flagged(world) & {on_time, no_dbh, late, offline} == {no_dbh, late}


def test_photo_facultative_avant_la_coupe(world):
    """La photo avant la coupe est facultative, unique, jointe par son auteur et visible du Ministère."""
    code = authorised_trees(world, 1)[0]
    event = fell(world, code, event="avant_coupe")["id"]
    path = f"/api/felling/events/{event}/photo"

    def send(actor, content, expect, target=path):
        files = {"file": ("arbre.jpg", content, "image/jpeg")}
        return world.p.post(actor, target, files=files, expect=expect)

    photo = specimen.tree_photo("12")
    send("hob.agent1", b"%PDF-1.4", 415)
    send("hob.agent2", photo, 403)
    send("hob.agent1", photo, 404, "/api/felling/events/999999999/photo")
    first = send("hob.agent1", photo, 201)
    assert send("hob.agent1", photo, 201)["id"] == first["id"]
    send("hob.agent1", specimen.tree_photo("13"), 409)
    seen = world.p.get("admin", f"/api/admin/timber/{code}")["history"][-1]
    assert seen["photo_id"] == first["id"]
    assert world.p.get("admin", f"/api/proofs/content/{first['id']}") == photo
    world.p.get("sdl.dg", f"/api/proofs/content/{first['id']}", expect=403)
    cut = fell(world, code, actor="hob.dg")["id"]
    send("hob.dg", photo, 409, f"/api/felling/events/{cut}/photo")


def test_coupe_sans_reseau_envoyee_plus_tard_une_seule_fois(world):
    """Sans réseau, la coupe garde son heure réelle et n'est comptée qu'une fois, même envoyée deux fois."""
    code = authorised_trees(world, 1)[0]
    when = datetime.now(UTC) - timedelta(hours=3)
    more = {"happened_at": when.isoformat(), "client_key": f"tel-{code}"}
    first = fell(world, code, **more)
    assert fell(world, code, **more)["id"] == first["id"]
    tree = world.p.get("hob.agent1", f"/api/felling/trees/{code}")
    assert [h["event"] for h in tree["history"]] == ["abattu"]
    assert datetime.fromisoformat(tree["felled_at"]) == when


def test_aucune_reference_de_transport_fabriquee(world):
    """Un transport se rattache par la référence du document SNTBG ; l'application n'en crée jamais."""
    code = felled_trees(world)[0]
    body = {"doc_type": "bordereau_roulage", "tree_codes": [code]}
    world.p.call("hob.dg", "POST", "/api/transport/documents", json=body, expect=422)


def test_destinataire_doit_etre_une_autre_organisation(world):
    """Le destinataire d'un bordereau est une autre organisation existante."""
    code = felled_trees(world)[0]
    world.p.call(
        "hob.dg",
        "POST",
        "/api/transport/documents",
        json={
            "doc_type": "bordereau_roulage",
            "tree_codes": [code],
            "reference": "SPECIMEN-X",
            "destination_org_id": world.org["hob"],
        },
        expect=400,
    )


def test_emission_met_les_grumes_en_transport(world):
    """Émettre le bordereau passe ses grumes « En transport »."""
    codes = felled_trees(world, 2)
    doc = slip(world, codes)
    world.p.patch("hob.dg", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    for code in codes:
        assert world.p.get("hob.dg", f"/api/felling/trees/{code}")["status"] == "transporte"


def test_grume_sur_deux_bordereaux_ouverts_refusee(world):
    """Une grume ne peut figurer sur deux bordereaux en cours."""
    code = felled_trees(world)[0]
    slip(world, [code])
    slip(world, [code], expect=409)


def test_seul_l_emetteur_emet_et_seul_le_destinataire_receptionne(world):
    """Émission par l'émetteur, réception par le destinataire uniquement."""
    code = felled_trees(world)[0]
    doc = slip(world, [code])
    world.p.call(
        "sdl.dg",
        "PATCH",
        f"/api/transport/documents/{doc['id']}",
        json={"status": "emis"},
        expect=403,
    )
    world.p.patch("hob.dg", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    world.p.call(
        "hob.dg",
        "PATCH",
        f"/api/transport/documents/{doc['id']}",
        json={"status": "receptionne"},
        expect=403,
    )
    world.p.patch("sdl.dg", f"/api/transport/documents/{doc['id']}", {"status": "receptionne"})
    tree = world.p.get("sdl.dg", f"/api/felling/trees/{code}")
    assert tree["status"] == "receptionne" and tree["is_holder"]


def test_transformation_par_le_detenteur_apres_reception(world):
    """Seule l'usine qui a réceptionné peut transformer, et seulement après réception."""
    code = felled_trees(world)[0]
    world.p.call(
        "sdl.dg",
        "POST",
        "/api/felling/events",
        json={"tree_code": code, "event": "transforme"},
        expect=403,
    )
    doc = slip(world, [code])
    world.p.patch("hob.dg", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    world.p.call(
        "sdl.dg",
        "POST",
        "/api/felling/events",
        json={"tree_code": code, "event": "transforme"},
        expect=403,
    )
    world.p.patch("sdl.dg", f"/api/transport/documents/{doc['id']}", {"status": "receptionne"})
    world.p.call(
        "hob.dg",
        "POST",
        "/api/felling/events",
        json={"tree_code": code, "event": "transforme"},
        expect=403,
    )
    world.p.post(
        "sdl.dg", "/api/felling/events", {"tree_code": code, "event": "transforme"}, expect=200
    )
    history = [h["event"] for h in world.p.get("sdl.dg", f"/api/felling/trees/{code}")["history"]]
    assert history == ["abattu", "transporte", "receptionne", "transforme"]


def test_bordereau_entrant_visible_par_le_destinataire(world):
    """Le destinataire voit le bordereau « entrant » émis vers lui."""
    code = felled_trees(world)[0]
    doc = slip(world, [code])
    world.p.patch("hob.dg", f"/api/transport/documents/{doc['id']}", {"status": "emis"})
    incoming = {d["id"]: d for d in world.p.get("sdl.dg", "/api/transport/documents")}
    assert incoming[doc["id"]]["direction"] == "entrant"


def test_fiche_grume_refusee_a_un_tiers(world):
    """Une organisation tierce ne consulte pas la fiche d'une grume qu'elle ne détient pas."""
    code = felled_trees(world)[0]
    world.p.call("cfn.dg", "GET", f"/api/felling/trees/{code}", expect=403)
