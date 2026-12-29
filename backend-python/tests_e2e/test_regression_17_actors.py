"""Régression · acteurs : organisations, comptes et mots de passe."""

import time

import pytest

PASSWORD = "Pilote2026!"


def _organisation(world, name, expect=201, **fields):
    if expect == 201:
        number = world.ref(f"REG-{name}-{fields.get('tax_id', '')}")
        fields = {"registration_no": number, **fields}
    out = world.p.call(
        "admin",
        "POST",
        "/api/organizations",
        json={"name": world.label(name), "profile_code": "exploitant_forestier", **fields},
        expect=expect,
    )
    return out["organization"]["id"] if expect == 201 else out


def _account(world, org_id, alias, role="operator", expect=201, **fields):
    return world.p.call(
        "admin",
        "POST",
        f"/api/organizations/{org_id}/accounts",
        json={
            "email": world.email(alias),
            "password": PASSWORD,
            "role": role,
            "first_name": "Essai",
            "last_name": alias,
            **fields,
        },
        expect=expect,
    )


def _login(world, email, password=PASSWORD):
    return world.p.http.post("/api/auth/login", json={"email": email, "password": password})


def test_connexion_sans_tenir_compte_des_majuscules(world):
    """Une adresse saisie avec des majuscules ouvre le même compte."""
    email = world.email("hob.dg").upper()
    assert _login(world, f" {email} ").status_code == 200
    assert world.p.http.post("/api/auth/check-email", json={"email": email}).status_code == 200


def test_une_seule_adresse_par_compte(world):
    """Deux comptes ne partagent pas une adresse, même écrite avec des majuscules."""
    _account(world, world.org["hob"], "hob.dg", email=world.email("hob.dg").upper(), expect=409)


@pytest.mark.parametrize("email", ["pas une adresse", "a@b", ""])
def test_adresse_non_valable_refusee(world, email):
    """Une adresse e-mail qui n'en est pas une est refusée."""
    _account(world, world.org["hob"], "x", email=email, expect=422)


def test_un_agent_se_cree_dans_son_organisation(world):
    """Un agent ou un gestionnaire sans organisation ne peut pas être créé."""
    for role in ("operator", "company"):
        world.p.call(
            "admin",
            "POST",
            "/api/admin/users",
            json={
                "email": world.email("seul"),
                "password": PASSWORD,
                "role": role,
                "display_name": "Seul",
            },
            expect=422,
        )


def test_mot_de_passe_trop_court_refuse_partout(world):
    """Moins de 8 caractères : refusé à la création, au remplacement et au profil."""
    uid = world.user["cfn.agent1"]
    world.p.call(
        "admin",
        "POST",
        "/api/admin/users",
        json={
            "email": world.email("court"),
            "password": "abc",
            "role": "admin",
            "display_name": "C",
        },
        expect=422,
    )
    world.p.call("admin", "PATCH", f"/api/admin/users/{uid}", json={"password": "1"}, expect=422)
    world.p.call(
        "cfn.agent1",
        "POST",
        "/api/auth/password",
        json={"current": PASSWORD, "password": "1"},
        expect=422,
    )


def test_un_compte_ne_devient_pas_ministere(world):
    """Un compte d'organisation ne devient jamais Ministère, ni l'inverse."""
    uid = world.user["cfn.agent1"]
    world.p.call("admin", "PATCH", f"/api/admin/users/{uid}", json={"role": "admin"}, expect=422)
    mef = world.user["mef.dp2"]
    world.p.call("admin", "PATCH", f"/api/admin/users/{mef}", json={"role": "company"}, expect=422)
    world.p.call(
        "admin",
        "PATCH",
        f"/api/admin/users/{mef}",
        json={"organization_id": world.org["hob"]},
        expect=422,
    )


@pytest.mark.parametrize("alias", ["hob.agent2", "gte.dg", "mef.brigade"])
def test_chacun_change_son_mot_de_passe(world, alias):
    """Chacun remplace son mot de passe provisoire ; l'ancien et ses sessions ne servent plus."""
    email, new = world.email(alias), "Nouveau-2026"
    old = _login(world, email).json()["access_token"]
    refused = world.p.http.post(
        "/api/auth/password",
        json={"current": "faux", "password": new},
        headers={"Authorization": f"Bearer {old}"},
    )
    assert refused.status_code == 400
    before = world.p.get(alias, "/api/auth/security")
    assert before["last_login_at"]
    time.sleep(1.1)
    out = world.p.call(
        alias, "POST", "/api/auth/password", json={"current": PASSWORD, "password": new}, expect=200
    )

    def me(token):
        return world.p.http.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert me(old).status_code == 401 and me(out["access_token"]).status_code == 200
    assert "password_changed_at" not in me(out["access_token"]).json()
    changed = world.p.http.get(
        "/api/auth/security", headers={"Authorization": f"Bearer {out['access_token']}"}
    ).json()["password_changed_at"]
    assert changed and changed != before["password_changed_at"]
    assert _login(world, email).status_code == 401
    world.p.patch("admin", f"/api/admin/users/{world.user[alias]}", {"password": PASSWORD})
    world.p.login(alias, email, PASSWORD)


def test_compte_suspendu_l_apprend_a_la_connexion(world):
    """Un compte suspendu lit qu'il est suspendu, pas que son adresse est inconnue."""
    uid = world.user["cfn.agent1"]
    world.p.patch("admin", f"/api/admin/users/{uid}", {"is_active": False})
    r = world.p.http.post("/api/auth/check-email", json={"email": world.email("cfn.agent1")})
    assert r.status_code == 403 and "suspendu" in r.json()["detail"]
    world.p.patch("admin", f"/api/admin/users/{uid}", {"is_active": True})


def test_derniere_connexion_connue_du_ministere(world):
    """Le Ministère voit la dernière connexion de chaque compte, vide s'il n'a jamais servi."""
    made = _account(world, world.org["hob"], "hob.jamais")
    users = {u["id"]: u for u in world.p.get("admin", "/api/admin/users")}
    assert users[world.user["hob.dg"]]["last_login_at"] and not users[made["id"]]["last_login_at"]


def test_corriger_un_compte(world):
    """Le Ministère corrige l'adresse d'un compte ; une adresse déjà prise est refusée."""
    made = _account(world, world.org["hob"], "hob.faute")
    path = f"/api/admin/users/{made['id']}"
    world.p.call("admin", "PATCH", path, json={"email": world.email("hob.dg")}, expect=409)
    world.p.call("admin", "PATCH", path, json={"display_name": "  "}, expect=422)
    out = world.p.patch("admin", path, {"email": world.email("hob.Juste")})
    assert out["email"] == world.email("hob.juste").lower()


def test_agent_devenu_gestionnaire(world):
    """Un agent peut devenir gestionnaire de son organisation : il n'a plus d'employeur."""
    made = _account(world, world.org["hob"], "hob.promu")
    path = f"/api/admin/users/{made['id']}"
    assert made["company_id"]
    assert world.p.patch("admin", path, {"role": "company"})["company_id"] is None
    assert world.p.patch("admin", path, {"role": "operator"})["company_id"]
    world.p.patch("admin", path, {"is_active": False})


def test_organisation_enregistree_une_seule_fois(world):
    """Même nom sans numéro distinct, ou même NIF : l'organisation est déjà enregistrée."""
    _organisation(world, "Bois Écho", tax_id=world.ref("NIF-1"))
    _organisation(world, "bois  echo", expect=409)
    _organisation(world, "Autre Bois", tax_id=world.ref("nif-1").lower(), expect=409)
    _organisation(world, "Bois Écho", tax_id=world.ref("NIF-2"))
    world.p.call(
        "admin",
        "POST",
        "/api/organizations",
        json={"name": "   ", "profile_code": "integre"},
        expect=422,
    )


def test_corriger_la_fiche_d_une_organisation(world):
    """Le Ministère corrige la fiche ; ce qui n'est pas envoyé ne change pas."""
    oid = _organisation(world, "Bois Fiche", phone="01")
    path = f"/api/organizations/{oid}"
    out = world.p.patch("admin", path, {"address": " Libreville ", "email": "Bois@Fiche.GA"})
    org = out["organization"]
    assert (org["address"], org["email"], org["phone"]) == ("Libreville", "bois@fiche.ga", "01")
    world.p.call("admin", "PATCH", path, json={"name": " "}, expect=422)
    world.p.call("admin", "PATCH", path, json={"email": "non"}, expect=422)
    world.p.call("admin", "PATCH", path, json={}, expect=400)
    world.p.call("admin", "PATCH", "/api/organizations/99999999", json={"phone": "1"}, expect=404)
    world.p.call("hob.dg", "PATCH", path, json={"phone": "2"}, expect=403)


def test_changer_de_profil_change_les_pieces_demandees(world):
    """Un nouveau profil demande ses pièces ; une entreprise ne devient pas une communauté."""
    oid = _organisation(world, "Bois Profil")
    path = f"/api/organizations/{oid}"
    out = world.p.patch("admin", path, {"profile_code": "transformateur"})
    asked = {c["doc_type"] for c in out["checklist"]}
    profiles = {p["code"]: p for p in world.p.get("admin", "/api/organizations/profiles")}
    assert asked == {d["code"] for d in profiles["transformateur"]["doc_required"]}
    world.p.call("admin", "PATCH", path, json={"profile_code": "foret_communautaire"}, expect=409)


def test_la_fiche_montre_les_dossiers_en_attente(world):
    """L'annuaire, la fiche et « À traiter » comptent les mêmes dossiers en attente."""
    items = world.p.get("admin", "/api/admin/inbox/items")
    for org in world.p.get("admin", "/api/organizations/directory"):
        if org["id"] not in world.org.values():
            continue
        expected = {(i["type"], i["id"]) for i in items if i["org_id"] == org["id"]}
        sheet = world.p.get("admin", f"/api/organizations/{org['id']}/sheet")
        assert {(i["type"], i["id"]) for i in sheet["pending"]} == expected
        assert org["files_pending"] == len(expected)


def _title(world, org_id, kind, expect):
    return world.p.call(
        "admin",
        "POST",
        "/api/titles/register",
        json={
            "title_type": kind,
            "reference": world.ref(f"ACT-{kind}-{world.code()}"),
            "holder_org_id": org_id,
            "status": "demande",
        },
        expect=expect,
    )


@pytest.mark.parametrize(
    ("org", "kind"), [("gte", "CFAD"), ("sdl", "PFA"), ("cfn", "FC"), ("mas", "CFAD")]
)
def test_titre_hors_de_la_liste_du_profil_refuse(world, org, kind):
    """Un titre que le profil de l'organisation ne permet pas est refusé (409)."""
    assert "n'est pas permis" in str(_title(world, world.org[org], kind, 409))


def test_demande_d_un_titre_non_permis_refusee_a_l_entreprise(world):
    """Un négociant ne demande pas de concession : son profil ne permet aucun titre."""
    body = {"title_type": "CFAD", "reference": world.ref("ACT-NON")}
    world.p.call("gte.dg", "POST", "/api/titles", json=body, expect=409)


def test_pfa_et_pgg_reserves_aux_nationaux(world):
    """Un PFA ou un PGG est refusé à une organisation non nationale (art. 95, 96 et 99), une CFAD non."""
    org = _organisation(world, "Société étrangère", is_national=False)
    for kind in ("PFA", "PGG"):
        assert "nationaux" in str(_title(world, org, kind, 409))
    _title(world, org, "CFAD", 201)


def test_nationalite_non_renseignee_signalee_au_ministere(world):
    """Sans nationalité renseignée, la demande de PFA est reçue et le Ministère est averti."""
    org = _organisation(world, "Société sans nationalité")
    title = _title(world, org, "PFA", 201)["id"]
    page = world.p.get("admin", f"/api/admin/inbox/titles/{title}")
    assert "Nationalité du titulaire non renseignée" in str(page["checks"])
    world.p.patch("admin", f"/api/organizations/{org}", {"is_national": True}, expect=200)
    row = world.p.get("admin", f"/api/organizations/{org}/sheet")
    assert row["is_national"] is True and row["titles"][0]["findings"] == []


def test_titre_non_accorde_si_le_titulaire_n_y_a_plus_droit(world):
    """L'octroi est refusé quand le titulaire est corrigé en « non national » après sa demande."""
    org = _organisation(world, "Société corrigée")
    title = _title(world, org, "PFA", 201)["id"]
    world.p.patch("admin", f"/api/organizations/{org}", {"is_national": False}, expect=200)
    act = {"decision": "actif", "reference": world.ref("ARR-NON"), "issued_at": "2026-01-05"}
    world.p.call("admin", "PATCH", f"/api/titles/{title}", json=act, expect=409)
    refusal = {"decision": "rejete", "motif": "Titulaire non national"}
    world.p.patch("admin", f"/api/titles/{title}", refusal, expect=200)


def test_profil_garde_les_titres_en_cours(world):
    """Une organisation qui détient un titre ne prend pas un profil qui ne le permet pas (409)."""
    path = f"/api/organizations/{world.org['cfn']}"
    out = world.p.call("admin", "PATCH", path, json={"profile_code": "negoce_export"}, expect=409)
    assert "CFAD" in str(out)
