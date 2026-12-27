"""Slice 21 — unified decisions, field controls, traceability warnings (DB mocked)."""

import asyncio
from datetime import date

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import compliance, db, decisions, ministry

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
COMPANY = {**ADMIN, "id": 2, "email": "co@x", "role": "company"}


def _auth(user: dict = ADMIN) -> dict:
    token = security.create_access_token(
        user["email"], user["role"], user["id"], get_settings().jwt_secret, 600
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def client():
    return TestClient(app)


TREES = {
    "GA-1": {
        "tree_code": "GA-1",
        "status": "abattu",
        "species_scientific_name": None,
        "measured_dbh_cm": 80,
        "marking_type": "qr",
        "hammer_mark": "HM-1",
        "sntbg_ref": "S-1",
        "aac_id": 29,
        "aac_label": "AAC-1",
        "aac_status": "ouvert",
        "org_id": 10,
        "org_name": "SFD",
    },
    "GA-9": {
        "tree_code": "GA-9",
        "status": "transporte",
        "species_scientific_name": None,
        "measured_dbh_cm": 80,
        "marking_type": "qr",
        "hammer_mark": None,
        "aac_id": 29,
        "aac_label": "AAC-1",
        "aac_status": "ouvert",
        "org_id": 10,
        "org_name": "SFD",
    },
}


class Fake:
    def __init__(self):
        self.inserted = []
        self.permit = None
        self.missing_df10 = 0
        self.user = ADMIN

    async def fetch_one(self, sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where id" in s:
            return self.user
        if "from tree_registry r" in s:
            return TREES.get(args[0])
        if "from transport_documents where tree_codes" in s:
            return None
        if "from transport_documents where reference" in s:
            if args[0] != "BRD-1":
                return None
            return {
                "id": 15,
                "doc_type": "bordereau_roulage",
                "status": "emis",
                "reference": args[0],
                "tree_codes": '["GA-1"]',
                "issued_at": None,
                "org_id": 10,
                "aac_id": 29,
                "from_label": None,
                "to_label": None,
                "volume_m3": 4,
            }
        if "insert into field_controls" in s:
            self.inserted.append(args)
            return {
                "id": 1,
                "control_type": args[0],
                "result": args[1],
                "tree_code": args[2],
                "aac_id": args[4],
                "org_id": args[5],
                "controlled_at": "now",
            }
        if "from legal_documents where scope_id" in s:
            return self.permit
        if "count(*) as n from tree_registry" in s:
            return {"n": self.missing_df10}
        return None

    async def fetch_all(self, sql, *args):
        return []

    async def execute(self, sql, *args):
        return "OK"


@pytest.fixture
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setattr(db, "fetch_one", f.fetch_one)
    monkeypatch.setattr(db, "fetch_all", f.fetch_all)
    monkeypatch.setattr(db, "execute", f.execute)

    async def gate(aac_id, org_id, on=None):
        return None

    monkeypatch.setattr(compliance, "authorization_gate", gate)
    return f


def test_lookup_tree_flags_transport_without_slip_and_missing_sntbg_reference(client, fake):
    ok = client.get("/api/controls/lookup?code=GA-1", headers=_auth()).json()
    assert ok["kind"] == "tree" and all(c["level"] == "ok" for c in ok["checks"])
    bad = client.get("/api/controls/lookup?code=GA-9", headers=_auth()).json()
    levels = {c["label"]: c["level"] for c in bad["checks"]}
    missing = "Référence SNTBG de l'abattage absente (arrêté 001/2023 art. 6)"
    assert levels[missing] == "warn"
    assert levels["En transport sans bordereau / feuille de route"] == "ko"
    assert levels["Empreinte du marteau non saisie"] == "warn"


def test_lookup_slip_and_unknown(client, fake):
    slip = client.get("/api/controls/lookup?code=BRD-1", headers=_auth()).json()
    assert slip["kind"] == "transport" and slip["transport"]["tree_codes"] == ["GA-1"]
    unknown = client.get("/api/controls/lookup?code=NOPE", headers=_auth()).json()
    assert unknown["kind"] == "unknown" and unknown["checks"][0]["level"] == "ko"


def test_record_control_requires_findings_and_subject(client, fake):
    def post(body):
        return client.post("/api/controls", json=body, headers=_auth())

    assert (
        post({"control_type": "route", "result": "non_conforme", "tree_code": "GA-9"}).status_code
        == 400
    )
    assert post({"control_type": "marquage", "result": "conforme"}).status_code == 422
    assert post({"control_type": "visa_df10", "result": "conforme"}).status_code == 422
    assert post({"control_type": "transformation", "result": "conforme"}).status_code == 422
    assert (
        post({"control_type": "marquage", "result": "conforme", "tree_code": "XX"}).status_code
        == 404
    )
    ok = post(
        {
            "control_type": "route",
            "result": "non_conforme",
            "tree_code": "GA-9",
            "notes": "Sans bordereau",
            "latitude": -0.5,
            "longitude": 11.2,
        }
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["aac_id"] == 29 and ok.json()["org_id"] == 10


def test_controls_are_ministry_only(client, fake):
    fake.user = COMPANY
    assert client.get("/api/controls/lookup?code=GA-1", headers=_auth(COMPANY)).status_code == 403


def test_decision_detail_and_reason_required(client, fake, monkeypatch):
    async def inbox_items(kind=None, province=None):
        return [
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
        ]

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

    monkeypatch.setattr(ministry, "inbox_items", inbox_items)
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

    async def inbox_items(kind=None, province=None):
        return [{"id": 41, "type": kind}]

    from app.api import taxes

    async def fake_decide(item_id, body, admin):
        calls.append((item_id, body.status, body.motif, admin["id"]))
        return {"id": item_id, "status": body.status}

    monkeypatch.setattr(ministry, "inbox_items", inbox_items)
    monkeypatch.setattr(taxes, "verify_receipt", fake_decide)
    out = asyncio.run(decisions.decide("taxes", 41, False, " Hors AAC ", ADMIN))
    assert out == {"id": 41, "status": "non_conforme"}
    assert calls == [(41, "non_conforme", "Hors AAC", 1)]
    with pytest.raises(HTTPException):
        asyncio.run(decisions.decide("taxes", 41, False, "  ", ADMIN))


def test_controle_non_conforme_is_a_hard_anomaly():
    from app.services import anomalies

    assert anomalies.TYPES["controle_non_conforme"] == anomalies.HARD
