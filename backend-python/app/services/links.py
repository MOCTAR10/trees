"""Linked documents: what each document rests on, and what rests on it.

The links and their legal basis are data (``document_links``); the state of each
linked document is read from ``v_compliance_piece``, whichever table holds it.
A link informs the Ministry, it never blocks the verification by itself.
"""

from app.services import db

#: A provisional step (exploration, provisional convention) that ended normally:
#: the document that follows it was filed, so nothing is left to renew.
FINISHED_STEP_SQL = """(ld.expires_at < CURRENT_DATE AND EXISTS (
    SELECT 1 FROM document_links k JOIN legal_documents nd ON nd.doc_type = k.doc_type
    WHERE k.requires = ld.doc_type AND k.expired_ok
      AND nd.scope_type = ld.scope_type AND nd.scope_id = ld.scope_id
      AND nd.status IN ('soumis', 'complement', 'valide')))"""

_BEST_FIRST = ("valide", "soumis", "complement", "expire", "rejete")
_LEVELS = ("title_id", "ufa_id", "aac_id")

#: Ministry queue -> record type of ``v_compliance_piece``.
QUEUE_PIECE = {
    "documents": "document",
    "authorizations": "authorization",
    "pao": "pao",
    "studies": "study",
}


async def catalogue() -> list[dict]:
    rows = await db.fetch_all(
        "SELECT l.doc_type, l.requires, l.legal_ref, l.title_types, l.optional, l.expired_ok,"
        " a.label AS doc_label, r.label AS requires_label FROM document_links l"
        " JOIN document_types a ON a.code = l.doc_type JOIN document_types r ON r.code = l.requires"
        " ORDER BY l.doc_type, l.optional, r.label"
    )
    return [dict(r) for r in rows]


async def pieces(org_id: int) -> list[dict]:
    rows = await db.fetch_all(
        "SELECT p.*, t.title_type FROM v_compliance_piece p"
        " LEFT JOIN forest_titles t ON t.id = p.title_id WHERE p.org_id = $1",
        org_id,
    )
    return [dict(r) for r in rows]


def _related(piece: dict, other: dict) -> bool:
    """Same title, UFA and AAC wherever both documents carry one."""
    return all(
        piece.get(k) is None or other.get(k) is None or piece[k] == other[k] for k in _LEVELS
    )


def _best(piece: dict, code: str, everything: list[dict]) -> dict | None:
    found = [p for p in everything if p["code"] == code and _related(piece, p)]
    return min(found, key=lambda p: _BEST_FIRST.index(p["status"]), default=None)


def resolve(piece: dict, catalog: list[dict], everything: list[dict]) -> dict:
    """``requires``: the documents this one rests on. ``required_by``: those filed upon it."""
    requires, required_by = [], []
    for link in catalog:
        if link["title_types"] and piece.get("title_type") not in (None, *link["title_types"]):
            continue
        if link["doc_type"] == piece["code"]:
            base = _best(piece, link["requires"], everything)
            status = base["status"] if base else "manquant"
            requires.append(
                {
                    "code": link["requires"],
                    "label": link["requires_label"],
                    "legal_ref": link["legal_ref"],
                    "status": status,
                    "reference": base["reference"] if base else None,
                    "optional": link["optional"],
                    "satisfied": status == "valide"
                    or (status == "expire" and link["expired_ok"])
                    or (status == "manquant" and link["optional"]),
                }
            )
        elif link["requires"] == piece["code"]:
            child = _best(piece, link["doc_type"], everything)
            if child:
                required_by.append(
                    {
                        "code": link["doc_type"],
                        "label": link["doc_label"],
                        "legal_ref": link["legal_ref"],
                        "status": child["status"],
                        "reference": child["reference"],
                    }
                )
    return {"requires": requires, "required_by": required_by}


async def for_record(record_type: str, record_id: int) -> dict | None:
    """Linked documents of one file, or None when no text links it to another."""
    row = await db.fetch_one(
        "SELECT p.*, t.title_type FROM v_compliance_piece p"
        " LEFT JOIN forest_titles t ON t.id = p.title_id"
        " WHERE p.record_type = $1 AND p.record_id = $2",
        record_type,
        record_id,
    )
    if row is None or row.get("org_id") is None:
        return None
    linked = resolve(dict(row), await catalogue(), await pieces(row["org_id"]))
    return linked if linked["requires"] or linked["required_by"] else None


async def for_documents(org_id: int) -> dict[int, dict]:
    """Linked documents of every uploaded document of an organisation, by document id."""
    catalog, everything = await catalogue(), await pieces(org_id)
    return {
        p["record_id"]: resolve(p, catalog, everything)
        for p in everything
        if p["record_type"] == "document"
    }
