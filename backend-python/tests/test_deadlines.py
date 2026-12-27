"""Slice 24 — legal deadlines, annual statement filing, control PV (DB mocked)."""

import asyncio
from datetime import UTC, date, datetime

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core import security
from app.main import app
from app.services import anomalies, db, deadlines

BASE = {
    "is_active": True,
    "cooperative_id": None,
    "first_name": None,
    "last_name": None,
    "matricule": None,
}
COMPANY = {
    **BASE,
    "id": 2,
    "email": "co@x",
    "display_name": "Co",
    "role": "company",
    "company_id": None,
    "organization_id": 10,
}
OTHER = {**COMPANY, "id": 3, "email": "other@x", "organization_id": 11}
ORPHAN = {**COMPANY, "id": 4, "email": "orphan@x", "organization_id": None}
ADMIN = {
    **BASE,
    "id": 1,
    "email": "admin@x",
    "display_name": "Admin",
    "role": "admin",
    "company_id": None,
    "organization_id": None,
}
USERS = {u["id"]: u for u in (COMPANY, OTHER, ORPHAN, ADMIN)}


def _auth(user: dict) -> dict:
    token = security.create_access_token(
        user["email"], user["role"], user["id"], get_settings().jwt_secret, 600
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def client():
    return TestClient(app)


def test_deadline_arithmetic():
    assert deadlines.statement_due(2025) == date(2026, 3, 31)
    assert deadlines.aac_deadline(datetime(2023, 9, 15, tzinfo=UTC)) == date(2026, 9, 15)
    assert deadlines.aac_deadline(date(2024, 2, 29)) == date(2027, 2, 28)
    assert deadlines.aac_deadline(None) is None


def test_open_aac_past_and_near_the_three_year_limit(monkeypatch):
    today = date(2026, 10, 14)

    async def fetch_all(sql, *args):
        return [
            {
                "id": 1,
                "label": "AAC-A",
                "opened_at": datetime(2023, 9, 1, tzinfo=UTC),
                "org_id": 10,
                "org_name": "SFD",
                "title_id": 5,
                "title_ref": "CFAD-1",
            },
            {
                "id": 2,
                "label": "AAC-B",
                "opened_at": datetime(2023, 12, 1, tzinfo=UTC),
                "org_id": 10,
                "org_name": "SFD",
                "title_id": 5,
                "title_ref": "CFAD-1",
            },
            {
                "id": 3,
                "label": "AAC-C",
                "opened_at": datetime(2025, 6, 1, tzinfo=UTC),
                "org_id": 10,
                "org_name": "SFD",
                "title_id": 5,
                "title_ref": "CFAD-1",
            },
        ]

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    rows = asyncio.run(deadlines.aac_open_too_long(today=today))
    assert [(r["label"], r["overdue"]) for r in rows] == [("AAC-A", True), ("AAC-B", False)]


def test_statement_is_overdue_only_after_31_march(monkeypatch):
    async def fetch_all(sql, *args):
        assert args[0] == 2025
        return [{"org_id": 10, "org_name": "SFD"}]

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    before = asyncio.run(deadlines.statements_missing(today=date(2026, 2, 1)))
    after = asyncio.run(deadlines.statements_missing(today=date(2026, 4, 2)))
    assert before[0]["overdue"] is False and after[0]["overdue"] is True
    assert after[0]["due"] == date(2026, 3, 31)


def test_quarters_logbook_and_answer_delays():
    assert deadlines.last_quarter(date(2026, 12, 27)) == (2026, 3)
    assert deadlines.last_quarter(date(2027, 2, 1)) == (2026, 4)
    assert deadlines.quarter_due(2026, 4) == date(2027, 1, 31)
    assert deadlines.quarter_due(2026, 1) == date(2026, 4, 30)
    assert deadlines.quarter_bounds(2026, 4) == (date(2026, 10, 1), date(2027, 1, 1))
    received = datetime(2026, 12, 31, 9, tzinfo=UTC)
    assert deadlines.answer_due("pao", received) == (date(2027, 2, 28), "Loi 016/01 art. 52")
    assert deadlines.answer_due("plan_gestion", received)[0] == date(2027, 3, 31)
    assert deadlines.answer_due("taxes", received) is None


def test_severity_of_the_deadline_families():
    assert anomalies.TYPES["aac_ouverture_depassee"] == anomalies.HARD
    assert anomalies.TYPES["etat_trimestriel_non_transmis"] == anomalies.WARNING
    assert anomalies.TYPES["etat_annuel_non_transmis"] == anomalies.WARNING


@pytest.fixture
def fake(monkeypatch):
    state = {"filings": {}}

    async def fetch_one(sql, *args):
        s = " ".join(sql.split()).lower()
        if "from users where id" in s:
            return USERS.get(args[0])
        if "select filed_at from statement_filings" in s:
            return state["filings"].get((args[0], args[1]))
        if "insert into statement_filings" in s:
            row = {
                "id": 1,
                "period_year": args[1],
                "stems_felled": args[2],
                "volume_m3": args[3],
                "reference": None,
                "filed_at": datetime.now(UTC),
            }
            state["filings"][(args[0], args[1])] = row
            return row
        return None

    async def fetch_all(sql, *args):
        return []

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    return state


def test_annual_statement_filing(client, fake):
    last = date.today().year - 1

    def file(user, year):
        return client.post(
            "/api/traceability/statements/file", json={"year": year}, headers=_auth(user)
        )

    assert file(COMPANY, date.today().year).status_code == 400
    assert file(ORPHAN, last).status_code == 409
    ok = file(COMPANY, last)
    assert ok.status_code == 201, ok.text
    body = ok.json()
    assert not body.get("reference")
    assert body["due"] == f"{last + 1}-03-31"
    assert body["late"] == (date.today() > date(last + 1, 3, 31))
    again = file(COMPANY, last)
    assert again.status_code == 409 and "déjà transmis" in again.json()["detail"]
