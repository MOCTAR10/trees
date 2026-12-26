"""Régression · déclaration d'abattage et porte de conformité (Loi 016/01)."""

from tests_e2e.helpers import declare, detail, line


def _blockers(response) -> set[str]:
    d = response.get("detail") if isinstance(response, dict) else {}
    return {b.get("code") for b in (d.get("blockers") or [])} if isinstance(d, dict) else set()


def test_declaration_conforme_acceptee(world):
    """Une déclaration conforme est soumise et part au Ministère."""
    out = declare(world, [line(world, "Aucoumea klaineana", 96)])
    assert out["status"] == "soumise"


def test_sous_le_dme_de_l_ufa_bloque(world):
    """Une tige sous le DME fixé pour l'UFA (75 cm, plus strict que le provisoire) est bloquée."""
    r = declare(world, [line(world, "Aucoumea klaineana", 72)], expect=422)
    assert "below_dme" in _blockers(r)


def test_essence_reservee_bloquee(world):
    """Une essence mise en réserve (moabi) est bloquée (art. 124)."""
    r = declare(world, [line(world, "Baillonella toxisperma", 140)], expect=422)
    assert "reserved_species" in _blockers(r)


def test_arbre_hors_de_l_aac_bloque(world):
    """Un arbre localisé hors du polygone de l'AAC est bloqué."""
    r = declare(
        world, [line(world, "Aucoumea klaineana", 95, latitude=-0.5, longitude=13.95)], expect=422
    )
    assert "outside_aac" in _blockers(r)


def test_code_arbre_en_doublon_bloque(world):
    """Un code arbre déjà inscrit au registre ne peut pas être déclaré à nouveau."""
    first = line(world, "Aucoumea klaineana", 95)
    declare(world, [first])
    again = {**line(world, "Aucoumea klaineana", 95), "tree_code": first["tree_code"]}
    r = declare(world, [again], expect=422)
    assert "duplicate_code" in _blockers(r)


def test_aac_fermee_bloquee(world):
    """Une AAC fermée n'accepte plus de déclaration, même avec une autorisation (motif « AAC fermée »)."""
    r = declare(world, [line(world, "Aucoumea klaineana", 95, aac="hob0")], aac="hob0", expect=422)
    assert "aac_closed" in _blockers(r)


def test_titre_repris_de_l_aac(world):
    """Le type et la référence du titre d'une déclaration sont ceux du titre de l'AAC, quelle que soit la saisie."""
    out = world.p.post(
        "hob.dg",
        "/api/felling/declarations",
        {
            "permit_type": "PGG",
            "permit_number": "SAISIE-LIBRE",
            "aac_id": world.aac["hob1"],
            "lines": [line(world, "Aucoumea klaineana", 96)],
        },
        expect=200,
    )
    mine = {d["id"]: d for d in world.p.get("hob.dg", "/api/felling/declarations")}
    assert mine[out["id"]]["permit_type"] == "CFAD"
    assert mine[out["id"]]["permit_number"] != "SAISIE-LIBRE"
    assert mine[out["id"]]["title_id"] == world.title["hob"]


def test_pied_sans_position_bloque(world):
    """Un pied déclaré sans position GPS est bloqué : un arbre intraçable ne se déclare pas."""
    r = declare(
        world, [line(world, "Aucoumea klaineana", 96, latitude=None, longitude=None)], expect=422
    )
    assert "missing_position" in _blockers(r)


def test_essence_cites_signalee_sans_bloquer(world):
    """Une essence CITES (doussié, annexe II) est signalée (permis à joindre) mais ne bloque pas la soumission."""
    out = declare(world, [line(world, "Afzelia bipindensis", 96)])
    flags = {v for ln in out["lines_checked"] for v in ln["violations"]}
    assert "cites_listed" in flags


def test_rejet_de_declaration_sans_motif_refuse(world):
    """Le Ministère ne peut rejeter une déclaration sans motif."""
    out = declare(world, [line(world, "Aucoumea klaineana", 95)])
    world.p.call(
        "admin",
        "POST",
        f"/api/admin/inbox/declarations/{out['id']}/decision",
        json={"approve": False, "motif": ""},
        expect=400,
    )


def test_declaration_deja_tranchee(world):
    """Une déclaration déjà vérifiée ne peut pas l'être une seconde fois."""
    out = declare(world, [line(world, "Aucoumea klaineana", 95)])
    world.p.post(
        "admin",
        f"/api/admin/inbox/declarations/{out['id']}/decision",
        {"approve": True},
        expect=200,
    )
    r = world.p.call(
        "admin",
        "PATCH",
        f"/api/felling/declarations/{out['id']}",
        json={"decision": "rejetee", "motif": "x"},
        expect=409,
    )
    assert "déjà vérifiée" in detail(r)


def test_approbation_autorise_les_tiges(world):
    """L'approbation passe les tiges au statut « Vérifié »."""
    ln = line(world, "Aucoumea klaineana", 95)
    out = declare(world, [ln])
    world.p.post(
        "admin",
        f"/api/admin/inbox/declarations/{out['id']}/decision",
        {"approve": True},
        expect=200,
    )
    tree = world.p.get("hob.dg", f"/api/felling/trees/{ln['tree_code']}")
    assert tree["status"] == "autorise" and tree["next_event"] == "abattu"


def test_page_de_decision_presente_les_verifications(world):
    """La page de décision du Ministère montre faits, vérifications et note de compétence."""
    out = declare(world, [line(world, "Aucoumea klaineana", 95)])
    d = world.p.get("admin", f"/api/admin/inbox/declarations/{out['id']}")
    assert d["checks"] and d["facts"] and d["approve_label"]
    assert "vérifie la conformité" in d["competence_note"]


def _conclude(world, declaration_id, approve):
    world.p.post(
        "admin",
        f"/api/admin/inbox/declarations/{declaration_id}/decision",
        {"approve": approve, "motif": None if approve else "Diamètre à reprendre"},
        expect=200,
    )


def test_pieds_refuses_declares_a_nouveau(world):
    """Les pieds d'une déclaration non conforme se déclarent à nouveau, corrigés ; jamais tant qu'elle est en cours."""
    ln = line(world, "Aucoumea klaineana", 95)
    first = declare(world, [ln])
    assert "duplicate_code" in _blockers(declare(world, [ln], expect=422))
    _conclude(world, first["id"], False)
    mine = {t["tree_code"]: t for t in world.p.get("hob.dg", "/api/felling/trees?status=declare")}
    assert mine[ln["tree_code"]]["refused"] is True

    second = declare(world, [{**ln, "measured_dbh_cm": 101}])
    tree = world.p.get("hob.dg", f"/api/felling/trees/{ln['tree_code']}")
    assert tree["measured_dbh_cm"] == 101 and tree["status"] == "declare"
    assert "duplicate_code" in _blockers(declare(world, [ln], expect=422))

    _conclude(world, second["id"], True)
    world.p.post(
        "hob.agent1",
        "/api/felling/events",
        {"tree_code": ln["tree_code"], "event": "abattu"},
        expect=200,
    )
    rows = {d["id"]: d for d in world.p.get("admin", "/api/felling/declarations")}
    assert rows[first["id"]]["felled_count"] == 0 and rows[second["id"]]["felled_count"] == 1
    page = world.p.get("admin", f"/api/admin/inbox/declarations/{second['id']}")
    assert page["result"]["status"] == "autorisee"


def test_pieds_refuses_puis_abattus_non_redeclarables(world):
    """Un pied abattu malgré une déclaration non conforme ne se déclare plus : l'anomalie reste."""
    ln = line(world, "Aucoumea klaineana", 95)
    out = declare(world, [ln])
    _conclude(world, out["id"], False)
    world.p.post(
        "hob.agent1",
        "/api/felling/events",
        {"tree_code": ln["tree_code"], "event": "abattu"},
        expect=200,
    )
    assert "duplicate_code" in _blockers(declare(world, [ln], expect=422))


def test_declaration_verifiee_sur_l_autorisation_de_l_aac(world):
    """Le Ministère vérifie une déclaration sur l'autorisation d'exploiter de l'AAC (art. 14 et 121)."""
    option = next(
        a for a in world.p.get("hob.dg", "/api/felling/aac-options") if a["id"] == world.aac["hob1"]
    )
    out = declare(world, [line(world, "Aucoumea klaineana", 95)])
    page = world.p.get("admin", f"/api/admin/inbox/declarations/{out['id']}")
    assert page["proof"]["record_type"] == "authorization"
    assert page["proof"]["record_id"] == option["authorization"]["id"]
    assert any(f["superseded_at"] is None for f in page["proof"]["files"])
    assert page["felling_log"] == []


def test_carnet_d_abattage_apres_l_abattage(world):
    """Le carnet d'abattage (art. 49) se joint après un abattage, jamais avant ; l'entreprise en est avertie."""
    ln = line(world, "Aucoumea klaineana", 95)
    out = declare(world, [ln])
    _conclude(world, out["id"], True)
    world.p.attach("hob.dg", "felling_log", out["id"], expect=409)
    world.p.post(
        "hob.agent1",
        "/api/felling/events",
        {"tree_code": ln["tree_code"], "event": "abattu"},
        expect=200,
    )

    def reminded():
        return out["id"] in [
            t.get("declaration_id")
            for t in world.p.get("hob.dg", "/api/company/space")["todo"]
            if t["kind"] == "felling_log"
        ]

    assert reminded()
    world.p.attach("hob.dg", "felling_log", out["id"])
    assert not reminded()
    world.p.call("sdl.dg", "GET", f"/api/proofs/felling_log/{out['id']}", expect=403)
    page = world.p.get("admin", f"/api/admin/inbox/declarations/{out['id']}")
    assert len(page["felling_log"]) == 1


def test_reference_sntbg_de_l_abattage(world):
    """L'abattage porte la référence du SNTBG, jointe aussitôt ou plus tard."""
    trees = [line(world, "Aucoumea klaineana", 95, i=i) for i in range(2)]
    declare(world, trees)
    now, later = (t["tree_code"] for t in trees)
    path = f"/api/felling/trees/{later}/sntbg"
    world.p.call("hob.agent1", "PATCH", path, json={"sntbg_ref": "X"}, expect=409)
    for code, ref in ((now, "SNTBG-A"), (later, None)):
        world.p.post(
            "hob.agent1",
            "/api/felling/events",
            {"tree_code": code, "event": "abattu", "sntbg_ref": ref},
            expect=200,
        )
    world.p.call("sdl.dg", "PATCH", path, json={"sntbg_ref": "X"}, expect=403)
    world.p.patch("hob.agent1", path, {"sntbg_ref": "SNTBG-B"})
    world.p.patch("hob.dg", path, {"sntbg_ref": "SNTBG-C"})
    assert world.p.get("hob.dg", f"/api/felling/trees/{later}")["sntbg_ref"] == "SNTBG-C"
