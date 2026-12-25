"""Proof files: no verification without the uploaded document."""

import asyncio

import pytest
from fastapi import HTTPException

from app.services import db, proofs

pytestmark = pytest.mark.real_proofs

COMPANY = {"id": 5, "role": "company", "organization_id": 7}


def _records(monkeypatch, org_id=7, verified=False, file=None):
    async def fetch_one(sql, *_args):
        if "FROM proof_files" in sql:
            return file
        return {"org_id": org_id, "verified": verified}

    monkeypatch.setattr(db, "fetch_one", fetch_one)


def _refused(coro) -> HTTPException:
    with pytest.raises(HTTPException) as err:
        asyncio.run(coro)
    return err.value


def test_a_record_without_file_is_never_verified(monkeypatch):
    _records(monkeypatch)
    err = _refused(proofs.require_file("document", 1))
    assert err.status_code == 409 and "Aucun document joint" in err.detail


def test_a_record_with_its_file_can_be_verified(monkeypatch):
    _records(monkeypatch, file={"id": 3})
    asyncio.run(proofs.require_file("document", 1))


@pytest.mark.parametrize(
    ("data", "status"),
    [
        (b"", 400),
        (b"MZ\x90 programme", 415),
        (b"<html><script>", 415),
        (b"%PDF-" + b"0" * proofs.MAX_BYTES, 413),
    ],
)
def test_only_a_pdf_or_a_photo_of_reasonable_size_is_accepted(monkeypatch, data, status):
    _records(monkeypatch)
    err = _refused(proofs.attach("document", 1, "piece.pdf", data, COMPANY))
    assert err.status_code == status


def test_a_company_never_reaches_the_file_of_another(monkeypatch):
    _records(monkeypatch, org_id=8)
    assert _refused(proofs.record("study", 1, COMPANY)).status_code == 403
    _records(monkeypatch, file={"org_id": 8, "file_name": "a", "mime_type": "b", "content": b""})
    assert _refused(proofs.content(1, COMPANY)).status_code == 403


def test_a_verified_document_is_not_swapped_silently(monkeypatch):
    _records(monkeypatch, verified=True, file={"id": 3})
    err = _refused(proofs.attach("authorization", 1, "a.pdf", b"%PDF-1.4", COMPANY))
    assert err.status_code == 409
