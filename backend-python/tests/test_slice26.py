"""Slice 26 — transformation register (DB mocked)."""

import asyncio
from datetime import date

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import db, mill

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
MILL = {**ADMIN, "id": 2, "email": "mill@x", "role": "company", "organization_id": 20}
USERS = {u["id"]: u for u in (ADMIN, MILL)}


def _auth(user: dict) -> dict:
    token = security.create_access_token(
        user["email"], user["role"], user["id"], get_settings().jwt_secret, 600
    )
    return {"Authorization": f"Bearer {token}"}


class Fake:
    def __init__(self):
        self.trees = {
            "L-1": {"tree_code": "L-1", "status": "receptionne", "custodian_org_id": 20},
            "L-2": {"tree_code": "L-2", "status": "transforme", "custodian_org_id": 20},
            "L-3": {"tree_code": "L-3", "status": "transporte", "custodian_org_id": 20},
            "L-9": {"tree_code": "L-9", "status": "receptionne", "custodian_org_id": 30},
        }
        self.executed: list[tuple[str, tuple]] = []
        self.inputs_m3 = 10.0
        self.outputs_m3 = 3.0

    async def fetch_one(self, sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where id" in s:
            return USERS.get(args[0])
        if "insert into mill_outputs" in s:
            return {
                "id": 1,
                "org_id": args[0],
                "produced_on": args[1] or date.today(),
                "product_type": args[2],
                "species_scientific_name": args[3],
                "volume_m3": args[4],
                "tree_codes": args[5],
                "lot_reference": args[6],
                "destination": args[7],
                "notes": args[8],
                "created_at": "now",
            }
        return None

    async def fetch_all(self, sql, *args):
        s = " ".join(sql.split()).lower()
        if "from tree_registry where tree_code = any" in s:
            return [self.trees[c] for c in args[0] if c in self.trees]
        if "from mill_outputs where" in s and "sum(volume_m3)" in s:
            return [
                {
                    "org_id": 20,
                    "org_name": "Scierie",
                    "output_m3": self.outputs_m3,
                    "input_m3": self.inputs_m3,
                    "last_at": date.today(),
                }
            ]
        return []

    async def execute(self, sql, *args):
        s = " ".join(sql.split()).lower()
        self.executed.append((s, args))
        return "OK"


@pytest.fixture
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setattr(db, "fetch_one", f.fetch_one)
    monkeypatch.setattr(db, "fetch_all", f.fetch_all)
    monkeypatch.setattr(db, "execute", f.execute)
    return f


@pytest.fixture
def client():
    return TestClient(app)


def _lot(codes, **extra):
    return {"product_type": "sciage", "volume_m3": 4.2, "tree_codes": codes, **extra}


def test_lot_transforms_its_received_logs(fake):
    out = asyncio.run(mill.record_output(_lot(["L-1", "L-2", " L-1 "]), MILL, 20))
    assert out["tree_codes"] == ["L-1", "L-2"]
    assert out["transformed"] == ["L-1"]
    events = [a for s, a in fake.executed if s.startswith("insert into custody_events")]
    assert len(events) == 1 and events[0][0] == "L-1" and "Sciages" in events[0][2]


@pytest.mark.parametrize(
    ("codes", "status"),
    [([], 422), (["NOPE"], 404), (["L-9"], 403), (["L-3"], 409)],
)
def test_lot_rules(fake, codes, status):
    with pytest.raises(HTTPException) as err:
        asyncio.run(mill.record_output(_lot(codes), MILL, 20))
    assert err.value.status_code == status


def test_yield_alert_when_outputs_exceed_inputs(fake):
    assert asyncio.run(mill.yield_alerts()) == []
    fake.outputs_m3 = 11.0
    alerts = asyncio.run(mill.yield_alerts())
    assert alerts[0]["yield_pct"] == 110.0 and alerts[0]["alert"]
    fake.inputs_m3 = 0
    fake.outputs_m3 = 1.0
    assert asyncio.run(mill.yield_alerts())[0]["yield_pct"] is None


def test_mill_endpoints_roles(client, fake):
    assert client.get("/api/mill/register", headers=_auth(ADMIN)).status_code == 422
    assert client.get("/api/mill/alerts", headers=_auth(MILL)).status_code == 403
    resp = client.post("/api/mill/outputs", json=_lot(["L-1"]), headers=_auth(ADMIN))
    assert resp.status_code == 403
    resp = client.post("/api/mill/outputs", json=_lot(["L-1"]), headers=_auth(MILL))
    assert resp.status_code == 201, resp.text
