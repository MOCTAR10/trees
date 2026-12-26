"""SNTBG gateway: the connector, the access of the SNTBG and what is never sent."""

import asyncio

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.services import db
from app.services.sntbg import connector, gateway, modules

BODY = {"records": [{"key": "K-1", "tree_code": "GA-1", "reference": "S-1"}]}


def _answer(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(
        connector.httpx,
        "AsyncClient",
        lambda **kw: real(transport=httpx.MockTransport(handler), **kw),
    )
    return asyncio.run(connector.Http("https://sntbg.test/api/", "T").push("abattage", "GA-1", {}))


def test_the_nine_modules_of_the_order_are_there():
    assert [m.code for m in modules.MODULES] == [
        "inventaire",
        "abattage",
        "carnet_chantier",
        "transformation",
        "transport",
        "stocks",
        "colisage",
        "empotage",
        "controle",
    ]
    assert {m.code for m in modules.MODULES if m.query is None} == {
        "stocks",
        "colisage",
        "empotage",
    }


def test_the_connector_returns_the_reference(monkeypatch):
    seen = {}

    def handler(request):
        seen.update(url=str(request.url), auth=request.headers["Authorization"])
        return httpx.Response(201, json={"reference": "SN-9"})

    assert _answer(monkeypatch, handler) == "SN-9"
    assert seen == {"url": "https://sntbg.test/api/abattage", "auth": "Bearer T"}


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (422, connector.Refused),
        (401, connector.Unreachable),
        (500, connector.Unreachable),
        (302, connector.Unreachable),
    ],
)
def test_a_refusal_is_not_an_outage(monkeypatch, status, error):
    with pytest.raises(error):
        _answer(monkeypatch, lambda _r: httpx.Response(status, text="non"))


def test_not_connected_without_a_secure_address_and_a_token(monkeypatch):
    settings = get_settings()
    for url, token in (("", ""), ("http://sntbg.test", "T"), ("https://sntbg.test", "")):
        monkeypatch.setattr(settings, "sntbg_base_url", url)
        monkeypatch.setattr(settings, "sntbg_token", token)
        assert connector.live() is None
    with pytest.raises(HTTPException) as err:
        asyncio.run(gateway.send(simulate=False))
    assert err.value.status_code == 409


def test_the_entry_point_needs_the_key_given_to_the_sntbg(monkeypatch):
    client = TestClient(app)
    monkeypatch.setattr(get_settings(), "sntbg_inbound_key", "")
    assert client.post("/api/sntbg/inbound/abattage", json=BODY).status_code == 503
    monkeypatch.setattr(get_settings(), "sntbg_inbound_key", "secret")
    for headers in ({}, {"X-SNTBG-Key": "autre"}):
        r = client.post("/api/sntbg/inbound/abattage", json=BODY, headers=headers)
        assert r.status_code == 401


def test_a_received_record_never_replaces_our_reference(monkeypatch):
    written = []

    async def fetch_one(_sql, *_args):
        return {"species_scientific_name": "Lophira alata", "event_id": 4, "sntbg_ref": "S-0"}

    async def execute(sql, *args):
        written.append((sql, args))

    monkeypatch.setattr(db, "fetch_one", fetch_one)
    monkeypatch.setattr(db, "execute", execute)
    assert asyncio.run(gateway.receive("abattage", BODY["records"])) == {"ecart": 1}
    assert not any("UPDATE custody_events" in sql for sql, _ in written)
