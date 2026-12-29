"""Role-based access control tests (DB service mocked in-memory)."""

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import db


def _pw(password: str) -> str:
    return security.hash_password(password)


def _token(user_row: dict) -> str:
    return security.create_access_token(
        user_row["email"],
        user_row["role"],
        user_row["id"],
        get_settings().jwt_secret,
        3600,
    )


def _install_fake_db(monkeypatch, users, residues):
    state = {"next_id": max(users, default=0) + 1}

    async def fetch_one(sql, *args):
        s = " ".join(sql.split()).lower()
        if "update users set" in s:
            set_clause = s.split("set", 1)[1].split(" where ")[0]
            cols = [c.split("=")[0].strip() for c in set_clause.split(",")]
            user = users.get(args[-1])
            if user is None:
                return None
            for col, val in zip(cols, args[:-1], strict=False):
                user[col] = val
            return {k: v for k, v in user.items() if k != "password_hash"}
        if "insert into users" in s:
            uid = state["next_id"]
            state["next_id"] += 1
            row = {
                "id": uid,
                "email": args[0],
                "display_name": args[1],
                "role": args[2],
                "is_active": True,
                "company_id": None,
            }
            users[uid] = row
            return row
        if "from users where lower(email)" in s:
            return next((u for u in users.values() if u["email"] == args[0]), None)
        if "from users where id" in s:
            user = users.get(args[0])
            return {k: v for k, v in user.items() if k != "password_hash"} if user else None
        if "from tree_scans_and_residues" in s and "where id" in s:
            residue = residues.get(args[0])
            return dict(residue) if residue else None
        if "count(*) from users" in s:
            return {
                "users": len(users),
                "scans": 0,
                "residues": len(residues),
                "residues_available": 0,
                "residues_allocated": 0,
                "residues_collected": 0,
                "waste_kg": 0.0,
            }
        return None

    async def fetch_all(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users" in s and "order by id" in s:
            return list(users.values())
        if "from tree_scans_and_residues" in s and "logging_company_id = $1" in s:
            return [r for r in residues.values() if r.get("logging_company_id") == args[0]]
        return []

    async def execute(sql, *args):
        return "OK"

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    monkeypatch.setattr(db, "execute", execute)


def _seed():
    users = {
        1: {
            "id": 1,
            "email": "admin@x",
            "display_name": "Admin",
            "role": "admin",
            "password_hash": _pw("adminpw"),
            "is_active": True,
            "company_id": None,
        },
        2: {
            "id": 2,
            "email": "co@x",
            "display_name": "Co",
            "role": "company",
            "password_hash": _pw("copw"),
            "is_active": True,
            "company_id": None,
        },
        4: {
            "id": 4,
            "email": "field@x",
            "display_name": "Field",
            "role": "operator",
            "password_hash": _pw("fieldpw"),
            "is_active": True,
            "company_id": 2,
        },
    }
    residues = {
        100: {
            "id": 100,
            "species_scientific_name": "Aucoumea klaineana",
            "status": "available",
            "logging_company_id": 2,
        },
        101: {
            "id": 101,
            "species_scientific_name": "Okoume",
            "status": "available",
            "logging_company_id": 999,
        },
    }
    return users, residues


@pytest.fixture
def client():
    return TestClient(app)


def test_login_and_me(client, monkeypatch):
    users, residues = _setup(monkeypatch)
    del residues
    resp = client.post("/api/auth/login", json={"email": "co@x", "password": "copw"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "company"
    assert body["token_type"] == "bearer"

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "co@x"
    assert "password_hash" not in me.json()
    assert users[2]["email"] == "co@x"


def test_login_wrong_password(client, monkeypatch):
    _setup(monkeypatch)
    resp = client.post("/api/auth/login", json={"email": "co@x", "password": "nope"})
    assert resp.status_code == 401


def test_check_email_returns_role(client, monkeypatch):
    _setup(monkeypatch)
    resp = client.post("/api/auth/check-email", json={"email": "co@x"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "company"
    assert body["display_name"]
    assert body["organization"] == "Co"
    assert body["organization_type"] == "company"


def test_check_email_returns_operator_company(client, monkeypatch):
    _setup(monkeypatch)
    resp = client.post("/api/auth/check-email", json={"email": "field@x"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["role"] == "operator"
    assert body["organization"] == "Co"
    assert body["organization_type"] == "company"


def test_check_email_admin_has_no_organization(client, monkeypatch):
    _setup(monkeypatch)
    resp = client.post("/api/auth/check-email", json={"email": "admin@x"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["organization"] is None
    assert body["organization_type"] is None


def test_check_email_names_the_organisation_not_the_manager(client, monkeypatch):
    _setup(monkeypatch)
    from app.api import auth

    real = auth.db.fetch_one

    async def fetch_one(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where lower(email)" in s:
            row = await real(sql, *args)
            return {**row, "organization_id": 40} if row else row
        if "from organizations where id" in s:
            return (
                {"name": "Bois du Haut-Ogooué", "org_type": "entreprise"} if args[0] == 40 else None
            )
        return await real(sql, *args)

    monkeypatch.setattr(auth.db, "fetch_one", fetch_one)
    body = client.post("/api/auth/check-email", json={"email": "co@x"}).json()
    assert body["organization"] == "Bois du Haut-Ogooué"
    assert body["organization_type"] == "company"


def test_check_email_unknown_returns_404(client, monkeypatch):
    _setup(monkeypatch)
    resp = client.post("/api/auth/check-email", json={"email": "ghost@x"})
    assert resp.status_code == 404


def test_requires_authentication(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/admin/stats").status_code == 401


def test_role_forbidden(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[4])
    resp = client.get("/api/admin/stats", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 403


def test_company_lists_only_own_residues(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[2])
    resp = client.get("/api/company/residues", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    ids = [r["id"] for r in resp.json()]
    assert ids == [100]


def test_company_profile_returns_own_name(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[2])
    resp = client.get("/api/company/profile", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json() == {"organization": "Co", "organization_type": "company"}


def test_company_profile_operator_inherits_company(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[4])
    resp = client.get("/api/company/profile", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["organization"] == "Co"


def test_admin_creates_user_and_stats(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[1])
    resp = client.post(
        "/api/admin/users",
        json={
            "email": "New@X.ga",
            "display_name": "Nouveau",
            "password": "secret123",
            "role": "admin",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert resp.json()["role"] == "admin" and resp.json()["email"] == "new@x.ga"

    stats = client.get("/api/admin/stats", headers={"Authorization": f"Bearer {token}"})
    assert stats.status_code == 200
    assert stats.json()["residues"] == 2


def test_admin_deactivates_user(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[1])
    resp = client.patch(
        "/api/admin/users/4",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False
    assert users[4]["is_active"] is False


def test_admin_cannot_deactivate_self(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[1])
    resp = client.patch(
        "/api/admin/users/1",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert users[1]["is_active"] is True


def test_admin_update_unknown_user(client, monkeypatch):
    users, _ = _setup(monkeypatch)
    token = _token(users[1])
    resp = client.patch(
        "/api/admin/users/999",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404


@pytest.mark.parametrize("role", ["wizard", "cooperative"])
def test_admin_update_validates_role(client, monkeypatch, role):
    users, _ = _setup(monkeypatch)
    token = _token(users[1])
    resp = client.patch(
        "/api/admin/users/4",
        json={"role": role},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400


def _setup(monkeypatch):
    users, residues = _seed()
    _install_fake_db(monkeypatch, users, residues)
    return users, residues
