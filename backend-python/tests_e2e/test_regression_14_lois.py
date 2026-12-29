"""Régression · règles des textes contrôlées par l'audit du 27 décembre 2026."""

from datetime import date, timedelta

from tests_e2e.helpers import (
    authorised_trees,
    detail,
    fell,
    felled_trees,
    file_act,
    inventoried,
    line,
)
from tools.pilot_client import sql

OKOUME = "Aucoumea klaineana"


def _day(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


def _found(world, kind: str, key: str) -> dict | None:
    rows = world.p.get("admin", f"/api/anomalies?type={kind}")
    return next((a for a in rows if a["subject_key"] == key), None)


def _register(world, kind: str, status: str, surface: float, org: str = "cfn") -> int:
    return world.p.post(
        "admin",
        "/api/titles/register",
        {
            "title_type": kind,
            "reference": world.ref(f"LOI-{kind}-{world.code()}"),
            "holder_org_id": world.org[org],
            "status": status,
            "surface_ha": surface,
        },
        expect=201,
    )["id"]


def _request(world, kind: str, surface: float) -> int:
    """A request filed by the company with its document."""
    body = {
        "title_type": kind,
        "reference": world.ref(f"DEM-{kind}-{world.code()}"),
        "surface_ha": surface,
    }
    return world.p.post("cfn.dg", "/api/titles", body, expect=201)["id"]


def _aac(world, ufa: int, **more) -> int:
    return world.p.post(
        "admin",
        f"/api/titles/units/{ufa}/aacs",
        {"label": world.ref(f"LOI-{world.code()}"), "campaign_year": 2026, **more},
        expect=201,
    )["id"]


def test_dme_de_l_arrete_117_2004(world):
    """Le DME vient de l'arrêté 117/2004 : Padouk 80, Sapelli 90, 70 cm pour une essence non citée."""
    rows = world.p.get("admin", f"/api/titles/units/{world.ufa['cfn']}/dme")
    rows = rows.get("entries", rows) if isinstance(rows, dict) else rows
    by = {r["species_scientific_name"]: r for r in rows}
    assert by["Pterocarpus soyauxii"]["dme_cm"] == 80
    assert by["Entandrophragma cylindricum"]["dme_cm"] == 90
    assert "000117/2004" in by["Pterocarpus soyauxii"]["source"]


def test_dme_abaisse_seulement_avec_sa_source(world):
    """Un DME d'UFA sous celui de l'arrêté exige sa source, le plan d'aménagement (409)."""
    path = f"/api/titles/units/{world.ufa['cfn']}/dme"
    entry = {"species_scientific_name": "Pterocarpus soyauxii", "dme_cm": 70}
    out = world.p.call("admin", "PUT", path, json={"entries": [entry]}, expect=409)
    assert "80 cm" in detail(out)
    world.p.call(
        "admin", "PUT", path, json={"entries": [{**entry, "source": "Plan d'aménagement"}]}
    )
    world.p.call("admin", "DELETE", f"{path}/Pterocarpus soyauxii", expect=200)


def test_l_essia_n_est_pas_une_essence_reservee(world):
    """L'Afo réservé est Poga oleosa : l'Essia peut être coupé, Poga oleosa non."""
    essia = inventoried(world, [line(world, "Petersianthus macrocarpus", 85)])[0]
    afo = inventoried(world, [line(world, "Poga oleosa", 95)])[0]
    get = "/api/felling/trees/"
    assert world.p.get("hob.dg", get + essia)["felling_refusal"] is None
    assert "réserv" in world.p.get("hob.dg", get + afo)["felling_refusal"].lower()


def test_exploration_de_douze_mois_au_plus(world):
    """L'autorisation d'exploration porte ses dates et dure 12 mois au plus (art. 107)."""
    title = _request(world, "CFAD", 60_000)
    path = f"/api/titles/{title}"
    step = {"decision": "exploration", "valid_from": "2026-01-01"}
    world.p.patch("admin", path, {"decision": "exploration"}, expect=400)
    world.p.patch("admin", path, {**step, "valid_to": "2027-02-01"}, expect=409)
    world.p.patch("admin", path, {**step, "valid_to": "2026-12-31"})


def test_un_pfa_est_accorde_par_arrete(world):
    """Un PFA passe de la demande à l'octroi avec le numéro et la date de son arrêté (art. 112)."""
    title = _request(world, "PFA", 12_000)
    path = f"/api/titles/{title}"
    world.p.patch("admin", path, {"decision": "exploration"}, expect=409)
    world.p.patch("admin", path, {"decision": "actif"}, expect=400)
    act = {"decision": "actif", "reference": world.ref("ARR-PFA"), "issued_at": _day(-3)}
    assert world.p.patch("admin", path, act)["status"] == "actif"


def test_etape_absente_pour_ce_type_de_titre(world):
    """Un PGG n'a pas de convention provisoire : il ne peut pas y être enregistré (400)."""
    body = {
        "title_type": "PGG",
        "reference": world.ref(f"LOI-PGG-{world.code()}"),
        "holder_org_id": world.org["cfn"],
        "status": "provisoire",
    }
    world.p.post("admin", "/api/titles/register", body, expect=400)


def test_superficies_hors_des_textes(world):
    """CFAD de moins de 50 000 ha (art. 97) et AAC de plus de 1/30 sous convention provisoire : signalées."""
    title = _register(world, "CFAD", "provisoire", 30_000)
    assert "art. 97" in _found(world, "superficie_hors_limites", f"superficie:{title}")["detail"]
    ufa = world.p.post(
        "admin", f"/api/titles/{title}/units", {"label": world.ref("UFA LOI")}, expect=201
    )["id"]
    aac = _aac(world, ufa, surface_ha=1_500)
    found = _found(world, "superficie_hors_limites", f"superficie-aac:{aac}")
    assert "1/30" in found["detail"]


def test_convention_provisoire_echue(world):
    """Une convention provisoire arrivée à son terme arrête la coupe et est signalée grave (art. 109)."""
    title = _register(world, "CFAD", "provisoire", 60_000)
    file_act(world, title, "cpaet", f"CPAET-{title}")
    key = f"title:{title}"
    assert _found(world, "convention_provisoire_echue", key) is None
    sql(
        [
            (
                "UPDATE title_conventions SET end_date = CURRENT_DATE - 1 WHERE title_id = $1",
                (title,),
            )
        ]
    )
    assert _found(world, "convention_provisoire_echue", key)["severity"] == "hard"


def test_trois_aac_ouvertes_au_plus(world):
    """Une UFA n'a pas plus de trois AAC ouvertes en même temps."""
    title = _register(world, "CFAD", "provisoire", 90_000)
    file_act(world, title, "cpaet", f"CPAET-{title}")
    ufa = world.p.post(
        "admin", f"/api/titles/{title}/units", {"label": world.ref("UFA 3 AAC")}, expect=201
    )["id"]
    for n in range(4):
        aac = _aac(world, ufa)
        path = f"/api/titles/aacs/{aac}"
        pao = {"action": "soumettre_pao", "pao_reference": world.ref(f"PAO3-{n}")}
        world.p.patch("cfn.dg", path, pao)
        world.p.patch("admin", path, {"action": "autoriser"})
        permit = world.p.post(
            "cfn.dg",
            f"{path}/authorizations",
            {"authorization_type": "permis_annuel_operations", "reference": world.ref(f"P3-{n}")},
            expect=201,
        )["id"]
        world.p.patch("admin", f"/api/titles/authorizations/{permit}", {"decision": "delivre"})
        world.p.patch(
            "admin", path, {"action": "ouvrir", "on": _day(0)}, expect=200 if n < 3 else 409
        )


def test_refus_d_un_pao_motive_et_lu_par_l_entreprise(world):
    """Le refus d'un PAO est motivé (art. 52) ; l'entreprise lit le motif."""
    aac = _aac(world, world.ufa["hob"])
    path = f"/api/titles/aacs/{aac}"
    world.p.patch(
        "hob.dg", path, {"action": "soumettre_pao", "pao_reference": world.ref("PAO-NON")}
    )
    world.p.patch("admin", path, {"action": "rejeter"}, expect=400)
    world.p.patch("admin", path, {"action": "rejeter", "motif": "Carte absente"})
    decisions = world.p.get("hob.dg", "/api/company/space")["decisions"]
    assert any(d["kind"] == "pao" and d["motif"] == "Carte absente" for d in decisions)


def test_delai_de_reponse_au_pao(world):
    """Un PAO à vérifier porte la date limite de réponse, deux mois après son dépôt (art. 52)."""
    items = world.p.get("admin", "/api/admin/inbox/items?type=pao")
    mine = next(i for i in items if i["id"] == world.aac["hob2"])
    assert mine["answer_due"] and "art. 52" in mine["answer_ref"]


def test_dates_reelles_d_une_aac(world):
    """L'ouverture et la fermeture d'une AAC portent leur date réelle, jamais future (400)."""
    path = f"/api/titles/aacs/{world.aac['hob1']}"
    world.p.patch("admin", path, {"action": "fermer", "on": _day(2)}, expect=400)
    world.p.patch("admin", path, {"action": "fermer"}, expect=400)


def test_coupe_jugee_au_jour_de_l_abattage(world):
    """Le droit de couper est jugé le jour de l'abattage : avant l'ouverture de l'AAC, il est refusé."""
    code = authorised_trees(world)[0]
    fell(world, code, expect=409, happened_at=f"{_day(-230)}T09:00:00+01:00")
    fell(world, code, happened_at=f"{_day(-2)}T09:00:00+01:00")


def test_arbre_de_plus_de_deux_metres(world):
    """Un arbre de plus de 2 m de diamètre avertit l'agent et le Ministère, sans refus."""
    code = authorised_trees(world, dbh=212)[0]
    tree = world.p.get("hob.agent1", f"/api/felling/trees/{code}")
    assert tree["felling_refusal"] is None and "2 m" in tree["felling_warning"]
    fell(world, code)
    assert _found(world, "diametre_hors_norme", code)["severity"] == "warning"


def test_grume_abandonnee_apres_la_coupe(world):
    """Une grume au sol s'abandonne avec son motif (art. 130) et ne part plus en transport (409)."""
    code = felled_trees(world)[0]
    world.p.patch("hob.agent1", f"/api/traceability/df10/{code}", {"abandon_code": "creux"})
    slip = {"doc_type": "bordereau_roulage", "tree_codes": [code], "reference": f"SPECIMEN-{code}"}
    world.p.post("hob.dg", "/api/transport/documents", slip, expect=409)


def test_grume_non_evacuee_apres_six_mois(world):
    """Une grume restée en forêt plus de 6 mois est signalée (art. 134), pas si elle est abandonnée."""
    codes = felled_trees(world, 2)
    sql(
        [
            (
                "UPDATE tree_registry SET felled_at = now() - interval '7 months'"
                " WHERE tree_code = ANY($1::text[])",
                (codes,),
            )
        ]
    )
    world.p.patch("hob.agent1", f"/api/traceability/df10/{codes[1]}", {"abandon_code": "creux"})
    assert _found(world, "grume_non_evacuee", codes[0])
    assert _found(world, "grume_non_evacuee", codes[1]) is None


def test_abattage_dans_une_aire_protegee(world):
    """Une coupe dans un parc est grave (art. 70), à moins de 5 km elle est signalée (art. 78)."""
    inside, near = felled_trees(world, 2)
    name = f"Parc {world.ns}"
    try:
        sql(
            [
                (
                    "UPDATE tree_registry SET geom = ST_SetSRID(ST_MakePoint($2, 1.9), 4326),"
                    " stump_geom = NULL WHERE tree_code = $1",
                    (code, lon),
                )
                for code, lon in ((inside, 9.55), (near, 9.63))
            ]
            + [
                (
                    "INSERT INTO gfw_features (layer, source_id, name, attrs, geom) VALUES"
                    " ('protected_areas', $1, $1, '{\"desig\": \"National Park\"}'::jsonb,"
                    " ST_Multi(ST_MakeEnvelope(9.5, 1.85, 9.6, 1.95, 4326)))",
                    (name,),
                )
            ]
        )
        assert _found(world, "aire_protegee", inside)["severity"] == "hard"
        assert "km" in _found(world, "zone_tampon_parc", near)["detail"]
    finally:
        sql([("DELETE FROM gfw_features WHERE name = $1", (name,))])


def test_volume_au_dessus_de_la_possibilite(world):
    """Un volume estimé de plus de 20 % au-dessus de la possibilité de l'AAC est à vérifier (art. 65 et 66)."""
    felled_trees(world)
    aac, key = world.aac["hob1"], f"possibilite:{world.aac['hob1']}"
    before = sql([("SELECT possibility_m3 FROM annual_cut_blocks WHERE id = $1", (aac,))])
    update = "UPDATE annual_cut_blocks SET possibility_m3 = $2::float8 WHERE id = $1"
    sql([(update, (aac, 1.0))])
    try:
        found = _found(world, "possibilite_depassee", key)
        assert found["severity"] == "warning" and "estimés" in found["detail"]
    finally:
        rows = before[0] if isinstance(before[0], list) else before
        sql([(update, (aac, rows[0]["possibility_m3"]))])


def test_etat_trimestriel_transmis_une_seule_fois(world):
    """Un trimestre clos se transmet une fois (art. 136) ; un trimestre en cours est refusé (400)."""
    today = date.today()
    quarter, year = (today.month - 1) // 3, today.year
    if quarter == 0:
        quarter, year = 4, year - 1
    body = {"year": year, "quarter": quarter}
    path = "/api/traceability/statements/file"
    sent = world.p.post("hob.dg", path, body, expect=201)
    assert sent["quarter"] == quarter
    world.p.post("hob.dg", path, body, expect=409)
    running = {"year": today.year, "quarter": (today.month - 1) // 3 + 1}
    world.p.post("hob.dg", path, running, expect=400)
    filed = world.p.get("admin", f"/api/traceability/filings?year={year}")
    assert any(f["quarter"] == quarter and f["org_id"] == world.org["hob"] for f in filed)


def test_etat_trimestriel_rappele_a_l_entreprise(world):
    """L'entreprise qui a coupé au trimestre passé voit l'état à transmettre et son échéance (art. 136)."""
    code = inventoried(world, [line(world, OKOUME, 95, "cfn1", 6)], "cfn.dg", "cfn1")[0]
    fell(world, code, "cfn.agent1")
    today = date.today()
    first = date(today.year, 3 * ((today.month - 1) // 3) + 1, 1)
    sql(
        [
            (
                "UPDATE tree_registry SET felled_at = $2::date WHERE tree_code = $1",
                (code, first - timedelta(days=10)),
            )
        ]
    )
    todo = world.p.get("cfn.dg", "/api/company/space")["todo"]
    assert next(t for t in todo if t["kind"] == "quarter")["quarter"] in (1, 2, 3, 4)
    late = _found_for(world, "etat_trimestriel_non_transmis", "cfn")
    assert bool(late) is (today > first + timedelta(days=30))


def _found_for(world, kind: str, org: str) -> list[dict]:
    rows = world.p.get("admin", f"/api/anomalies?type={kind}")
    return [a for a in rows if a["org_id"] == world.org[org]]
