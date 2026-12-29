"""Title conventions & attestation de conformité (Slice 10, Loi 016/01; DB mocked).

The convention provisoire (signed after the CPAET) then the convention
définitive (~15 ans) are the legal instruments that confer the right to
harvest; the attestation de conformité is delivered on satisfactory completion. The company uploads each act, the Ministry verifies the document and
that verification records it. This suite covers the order of the acts, the audit
trail and the API scoping.
"""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import db


def _pw(password: str) -> str:
    return security.hash_password(password)


def _token(user: dict) -> str:
    return security.create_access_token(
        user["email"],
        user["role"],
        user["id"],
        get_settings().jwt_secret,
        3600,
    )


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _seed():
    users = {
        1: {
            "id": 1,
            "email": "admin@x",
            "display_name": "Admin",
            "role": "admin",
            "password_hash": _pw("adminpw"),
            "is_active": True,
            "cooperative_id": None,
            "company_id": None,
            "organization_id": None,
        },
        2: {
            "id": 2,
            "email": "co@x",
            "display_name": "Co",
            "role": "company",
            "password_hash": _pw("copw"),
            "is_active": True,
            "cooperative_id": None,
            "company_id": None,
            "organization_id": 10,
        },
        3: {
            "id": 3,
            "email": "other@x",
            "display_name": "Other",
            "role": "company",
            "password_hash": _pw("otherpw"),
            "is_active": True,
            "cooperative_id": None,
            "company_id": None,
            "organization_id": 11,
        },
    }
    state = {
        "organizations": {
            10: {"id": 10, "name": "Bois SA"},
            11: {"id": 11, "name": "Autre SARL"},
        },
        "forest_titles": {
            30: {
                "id": 30,
                "title_type": "CFAD",
                "reference": "T-1",
                "holder_org_id": 10,
                "status": "exploration",
            }
        },
        "conventions": {},
        "documents": {},
        "conv_seq": 900,
    }
    return users, state


def _enrich(state, conv: dict) -> dict:
    title = state["forest_titles"].get(conv["title_id"], {})
    org = state["organizations"].get(title.get("holder_org_id"), {})
    return {
        **conv,
        "title_type": title.get("title_type"),
        "title_ref": title.get("reference"),
        "holder_org_id": title.get("holder_org_id"),
        "org_name": org.get("name"),
    }


def _install_fake_db(monkeypatch, users, state):
    async def fetch_one(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where id" in s:
            user = users.get(args[0])
            if user is None or not user["is_active"]:
                return None
            return {k: v for k, v in user.items() if k != "password_hash"}
        if "from forest_titles where id" in s:
            row = state["forest_titles"].get(args[0])
            return dict(row) if row else None
        if "from legal_documents where id" in s:
            return dict(state["documents"][args[0]])
        if "update legal_documents set status" in s:
            doc = state["documents"][args[3]]
            doc.update(status=args[0], verified_by=args[2])
            return dict(doc)
        if "document_id is distinct from" in s:
            for conv in state["conventions"].values():
                if (conv["title_id"], conv["reference"]) == args[:2] and conv[
                    "document_id"
                ] != args[2]:
                    return {"id": conv["id"]}
            return None
        if "update title_conventions set status" in s:
            conv = state["conventions"][args[3]]
            conv["status"] = args[0]
            conv["decision_motif"] = args[1]
            conv["decided_by"] = args[2]
            return {
                "id": conv["id"],
                "title_id": conv["title_id"],
                "convention_type": conv["convention_type"],
                "status": conv["status"],
                "decision_motif": conv["decision_motif"],
            }
        if "from title_conventions c" in s:
            conv = state["conventions"].get(args[0])
            return _enrich(state, dict(conv)) if conv else None
        return None

    async def fetch_all(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from title_conventions c" in s:
            return [
                _enrich(state, dict(c))
                for c in state["conventions"].values()
                if c["title_id"] == args[0]
            ]
        if "from title_conventions where" in s:
            rows = [
                c
                for c in state["conventions"].values()
                if c["title_id"] == args[0] and c["status"] == "active"
            ]
            return sorted(rows, key=lambda c: c["convention_type"] != "definitive")
        return []

    async def execute(sql, *args):
        s = " ".join(sql.split()).lower()
        if "update forest_titles set status = $1" in s:
            state["forest_titles"][args[2]]["status"] = args[0]
        elif "insert into title_conventions" in s:
            cid = state["conv_seq"]
            state["conv_seq"] += 1
            state["conventions"][cid] = {
                "id": cid,
                "title_id": args[0],
                "convention_type": args[1],
                "reference": args[2],
                "start_date": args[3],
                "end_date": args[4],
                "status": "active",
                "attestation_ref": None,
                "decided_by": args[5],
                "document_id": args[6],
            }
        elif "update title_conventions set attestation_ref" in s:
            state["conventions"][args[4]].update(
                attestation_ref=args[0], attestation_issued_by=args[2]
            )
        elif "update forest_titles set status = 'provisoire'" in s:
            state["forest_titles"][args[0]]["status"] = "provisoire"
        return "OK"

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    monkeypatch.setattr(db, "execute", execute)


@pytest.fixture
def client():
    return TestClient(app)


def _verify(client, state, token, code, reference):
    """A document uploaded on title 30, then declared compliant by the Ministry."""
    doc_id = len(state["documents"]) + 1
    state["documents"][doc_id] = {
        "id": doc_id,
        "scope_type": "title",
        "scope_id": 30,
        "doc_type": code,
        "reference": reference,
        "issued_at": date(2026, 1, 10),
        "expires_at": date(2029, 1, 10),
        "status": "soumis",
    }
    return client.patch(f"/api/documents/{doc_id}", json={"status": "valide"}, headers=_auth(token))


def _conv(state, reference):
    return next(c for c in state["conventions"].values() if c["reference"] == reference)


def test_verified_cpaet_records_the_convention_and_promotes_the_title(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    resp = _verify(client, state, _token(users[1]), "cpaet", "CP-01")
    assert resp.status_code == 200
    assert resp.json()["title_status"] == "provisoire"
    conv = _conv(state, "CP-01")
    assert conv["convention_type"] == "provisoire" and conv["document_id"] == 1
    assert conv["decided_by"] == 1 and conv["end_date"] == date(2029, 1, 10)


def test_definitive_requires_an_active_provisoire(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    resp = _verify(client, state, _token(users[1]), "convention_definitive", "CD-01")
    assert resp.status_code == 409
    assert "provisoire" in resp.json()["detail"]
    assert state["documents"][1]["status"] == "soumis" and not state["conventions"]


def test_definitive_after_provisoire_activates_title_once(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _token(users[1])
    _verify(client, state, admin, "cpaet", "CP-01")
    final = _verify(client, state, admin, "convention_definitive", "CD-01")
    assert final.json()["title_status"] == "actif"
    assert state["forest_titles"][30]["status"] == "actif"
    again = _verify(client, state, admin, "convention_definitive", "CD-02")
    assert again.status_code == 409 and "déjà" in again.json()["detail"]


def test_attestation_requires_a_convention_in_force(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _token(users[1])
    assert _verify(client, state, admin, "attestation_conformite", "ATT-01").status_code == 409
    _verify(client, state, admin, "cpaet", "CP-01")
    assert _verify(client, state, admin, "attestation_conformite", "ATT-02").status_code == 200
    conv = _conv(state, "CP-01")
    assert conv["attestation_ref"] == "ATT-02" and conv["attestation_issued_by"] == 1


def test_a_convention_needs_its_own_reference(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _token(users[1])
    assert _verify(client, state, admin, "cpaet", None).status_code == 409
    _verify(client, state, admin, "cpaet", "REF-1")
    twin = _verify(client, state, admin, "convention_definitive", "REF-1")
    assert twin.status_code == 409 and "référence" in twin.json()["detail"]


def test_a_rejected_title_receives_no_convention(client, monkeypatch):
    users, state = _seed()
    state["forest_titles"][30]["status"] = "rejete"
    _install_fake_db(monkeypatch, users, state)
    assert _verify(client, state, _token(users[1]), "cpaet", "CP-01").status_code == 409


def test_terminate_requires_motif_and_drops_title_to_provisoire(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _token(users[1])
    _verify(client, state, admin, "cpaet", "CP-01")
    _verify(client, state, admin, "convention_definitive", "CD-01")
    conv_id = _conv(state, "CD-01")["id"]

    no_motif = client.patch(
        f"/api/titles/30/conventions/{conv_id}",
        json={"status": "resiliee"},
        headers=_auth(admin),
    )
    assert no_motif.status_code == 400

    terminated = client.patch(
        f"/api/titles/30/conventions/{conv_id}",
        json={"status": "resiliee", "motif": "Obligations non remplies"},
        headers=_auth(admin),
    )
    assert terminated.status_code == 200
    assert terminated.json()["status"] == "resiliee"
    assert terminated.json()["title_status"] == "provisoire"
    assert state["forest_titles"][30]["status"] == "provisoire"


def test_company_reads_own_and_forbidden_on_foreign(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    _verify(client, state, _token(users[1]), "cpaet", "CONV-PROV-01")

    own = client.get("/api/titles/30/conventions", headers=_auth(_token(users[2])))
    assert own.status_code == 200
    assert len(own.json()) == 1
    assert own.json()[0]["reference"] == "CONV-PROV-01"

    denied = client.get("/api/titles/30/conventions", headers=_auth(_token(users[3])))
    assert denied.status_code == 403


def test_company_cannot_write(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    co = _auth(_token(users[2]))
    patch = client.patch(
        "/api/titles/30/conventions/900",
        json={"status": "resiliee", "motif": "x"},
        headers=co,
    )
    assert patch.status_code == 403


def test_unknown_title_is_404(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _auth(_token(users[1]))
    assert client.get("/api/titles/999/conventions", headers=admin).status_code == 404


def test_convention_pdf_is_scoped(client, monkeypatch):
    users, state = _seed()
    _install_fake_db(monkeypatch, users, state)
    admin = _token(users[1])
    _verify(client, state, admin, "cpaet", "CONV-PROV-01")
    conv_id = _conv(state, "CONV-PROV-01")["id"]

    pdf = client.get(f"/api/titles/30/conventions/{conv_id}/pdf", headers=_auth(_token(users[2])))
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")

    forbidden = client.get(
        f"/api/titles/30/conventions/{conv_id}/pdf", headers=_auth(_token(users[3]))
    )
    assert forbidden.status_code == 403
