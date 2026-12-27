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


def _tree(code, ref=None):
    return {
        "tree_code": code,
        "species_scientific_name": "Lophira alata",
        "event_id": 4,
        "sntbg_ref": ref,
    }


def test_every_tree_sent_carries_its_painted_number():
    for m in modules.MODULES:
        assert m.query is None or "painted_number" in m.query


@pytest.mark.parametrize(("found", "status"), [(0, "inconnu"), (1, "rapproche"), (2, "ecart")])
def test_a_tree_is_found_by_its_painted_number(monkeypatch, found, status):
    updated = []

    async def fetch_all(_sql, *args):
        assert args == (None, "12", "AAC 1")
        return [_tree(f"GA-{i}") for i in range(found)]

    async def execute(sql, *args):
        if "UPDATE custody_events" in sql:
            updated.append(args)

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    monkeypatch.setattr(db, "execute", execute)
    record = {"key": "K", "painted_number": "12", "aac": "AAC 1", "reference": "S-1"}
    assert asyncio.run(gateway.receive("abattage", [record])) == {status: 1}
    assert updated == ([("GA-0", "S-1")] if found == 1 else [])


def test_a_number_without_its_aac_is_never_guessed(monkeypatch):
    messages = []

    async def execute(_sql, *args):
        messages.append(args)

    monkeypatch.setattr(db, "execute", execute)
    record = {"key": "K", "painted_number": "12", "reference": "S-1"}
    assert asyncio.run(gateway.receive("abattage", [record])) == {"ecart": 1}
    assert len(messages) == 1


def test_a_received_record_never_replaces_our_reference(monkeypatch):
    written = []

    async def fetch_all(_sql, *_args):
        return [_tree("GA-1", "S-0")]

    async def execute(sql, *args):
        written.append((sql, args))

    monkeypatch.setattr(db, "fetch_all", fetch_all)
    monkeypatch.setattr(db, "execute", execute)
    assert asyncio.run(gateway.receive("abattage", BODY["records"])) == {"ecart": 1}
    assert not any("UPDATE custody_events" in sql for sql, _ in written)
