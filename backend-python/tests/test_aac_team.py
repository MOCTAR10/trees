"""Team and progress of an AAC (DB mocked)."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import aac_team, db
from tests.test_home_projects import COMPANY, OPERATOR, USERS, _auth

AGENT = {**OPERATOR, "id": 5, "organization_id": 12}


@pytest.fixture
def client(monkeypatch):
    saved = {}

    async def fetch_one(sql, *args):
        q = " ".join(sql.split()).lower()
        if "from users where id" in q:
            return {**USERS, 5: AGENT}.get(args[0])
        if "st_asgeojson" in q and args == (25, 12):
            return {
                "id": 25,
                "label": "AAC 1",
                "geometry": '{"type": "Polygon", "coordinates": []}',
            }
        return None

    async def fetch_all(sql, *args):
        q = " ".join(sql.split()).lower()
        if "from users where id = any" in q:
            return [{"id": i} for i in args[0] if i == 5]
        if "r.painted_number" in q:
            return [{"id": 1, "measured": True}, {"id": 2, "measured": False}]
        if "g.aac_id, a.id" in q:
            return [{"aac_id": 25, "user_id": 5, "display_name": "Nzé Obiang"}]
        if "from annual_cut_blocks b" in q:
            return [{"id": 25, "label": "AAC 1"}, {"id": 26, "label": "AAC 2"}]
        return []

    async def set_team(aac_id, user_ids, by):
        saved.update(aac=aac_id, ids=user_ids, by=by)

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "fetch_all", fetch_all)
    monkeypatch.setattr(aac_team, "set_team", set_team)
    c = TestClient(app)
    c.saved = saved
    return c


def test_company_sees_each_block_with_its_team(client):
    first, second = client.get("/api/aac", headers=_auth(COMPANY)).json()
    assert [m["user_id"] for m in first["team"]] == [5] and second["team"] == []


def test_account_without_organisation_has_no_block(client):
    assert client.get("/api/aac", headers=_auth(OPERATOR)).json() == []
    assert client.get("/api/aac/25", headers=_auth(OPERATOR)).status_code == 404


def test_field_view_counts_measured_trees(client):
    body = client.get("/api/aac/25", headers=_auth(AGENT)).json()
    assert body["geometry"]["type"] == "Polygon"
    assert body["progress"] == {"measured": 1, "total": 2}
    assert client.get("/api/aac/99", headers=_auth(AGENT)).status_code == 404


def test_team_takes_only_agents_of_the_company(client):
    put = lambda ids, who: client.put(  # noqa: E731
        "/api/aac/25/team", json={"user_ids": ids}, headers=_auth(who)
    )
    assert put([5, 5], COMPANY).status_code == 200
    assert client.saved == {"aac": 25, "ids": [5], "by": 2}
    assert put([5, 4], COMPANY).status_code == 422
    assert put([5], AGENT).status_code == 403
