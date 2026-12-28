"""Slice 21 — unified decisions (DB mocked)."""

import asyncio
from datetime import date

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import db, decisions, ministry

ADMIN = {
    "id": 1,
    "email": "admin@x",
    "display_name": "Admin",
    "role": "admin",
    "is_active": True,
    "cooperative_id": None,
    "company_id": None,
    "organization_id": None,
    "first_name": None,
    "last_name": None,
    "matricule": None,
}


def _auth(user: dict = ADMIN) -> dict:
    token = security.create_access_token(
        user["email"], user["role"], user["id"], get_settings().jwt_secret, 600
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def client():
    return TestClient(app)


def test_decision_detail_and_reason_required(client, monkeypatch):
    async def pending_item(kind, item_id):
        return (
            {
                "id": 7,
                "type": "taxes",
                "label": "Taxe de superficie 2026",
                "org_name": "SFD",
                "created_at": None,
                "authority": "DGI",
                "province_code": "GA-6",
                "province_name": "Ogooué-Ivindo",
            }
            if item_id == 7
            else None
        )

    async def fetch_one(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where id" in s:
            return ADMIN
        if "from tax_receipts r" in s:
            return {
                "tax_type": "superficie",
                "period_year": 2026,
                "amount_fcfa": 900.0,
                "due_amount_fcfa": 1000.0,
                "paid_at": date(2026, 5, 2),
                "claimed_for": date(2026, 5, 1),
            }
        return None

    async def fetch_all(sql, *args):
        return []

    monkeypatch.setattr(ministry, "pending_item", pending_item)
    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    d = client.get("/api/admin/inbox/taxes/7", headers=_auth()).json()
    assert d["approve_label"] == "Conforme" and d["province_name"] == "Ogooué-Ivindo"
    assert [c["level"] for c in d["checks"]] == ["ko", "warn", "warn"] and d["blocking"] is True
    assert client.get("/api/admin/inbox/taxes/8", headers=_auth()).status_code == 404
    assert client.get("/api/admin/inbox/nope/7", headers=_auth()).status_code == 404
    r = client.post("/api/admin/inbox/taxes/7/decision", json={"approve": False}, headers=_auth())
    assert r.status_code == 400


def test_decide_dispatches_to_the_domain_rules(monkeypatch):
    calls = []

    async def pending_item(kind, item_id):
        return {"id": item_id, "type": kind}

    from app.api import taxes

    async def fake_decide(item_id, body, admin):
        calls.append((item_id, body.status, body.motif, admin["id"]))
        return {"id": item_id, "status": body.status}

    monkeypatch.setattr(ministry, "pending_item", pending_item)
    monkeypatch.setattr(taxes, "verify_receipt", fake_decide)
    out = asyncio.run(decisions.decide("taxes", 41, False, " Hors AAC ", ADMIN))
    assert out == {"id": 41, "status": "non_conforme"}
    assert calls == [(41, "non_conforme", "Hors AAC", 1)]
    with pytest.raises(HTTPException):
        asyncio.run(decisions.decide("taxes", 41, False, "  ", ADMIN))
