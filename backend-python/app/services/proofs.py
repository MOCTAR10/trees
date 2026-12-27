"""Proof files: the document a company uploads and the Ministry opens to verify it.

The application issues nothing. An administration delivers a document, the company
uploads it here, the Ministry verifies it: a record without a file is never verified.
"""

import hashlib

from fastapi import HTTPException

from app.services import db

MAX_BYTES = 10 * 1024 * 1024

_SIGNATURES = (
    (b"%PDF-", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)

#: record type -> SQL giving its organisation and whether it is already verified.
_RECORDS = {
    "document": (
        "SELECT ld.status = 'valide' AS verified, x.org_id FROM legal_documents ld"
        " JOIN v_document_owner x ON x.document_id = ld.id WHERE ld.id = $1"
    ),
    "authorization": (
        "SELECT a.status = 'delivre' AS verified, t.holder_org_id AS org_id"
        " FROM aac_authorizations a JOIN annual_cut_blocks b ON b.id = a.aac_id"
        " JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id"
        " WHERE a.id = $1"
    ),
    "pao": (
        "SELECT b.status IN ('autorise', 'ouvert', 'ferme') AS verified,"
        " t.holder_org_id AS org_id FROM annual_cut_blocks b"
        " JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id"
        " WHERE b.id = $1"
    ),
    "study": (
        "SELECT s.status = 'valide' AS verified, t.holder_org_id AS org_id"
        " FROM environmental_studies s JOIN forest_titles t ON t.id = s.title_id WHERE s.id = $1"
    ),
    "certification": (
        "SELECT status IN ('actif', 'suspendu') AS verified, org_id"
        " FROM certifications WHERE id = $1"
    ),
    "title": (
        "SELECT status IN ('exploration', 'provisoire', 'actif') AS verified,"
        " holder_org_id AS org_id FROM forest_titles WHERE id = $1"
    ),
    "aac_felling_log": (
        "SELECT FALSE AS verified, t.holder_org_id AS org_id FROM annual_cut_blocks b"
        " JOIN management_units u ON u.id = b.ufa_id JOIN forest_titles t ON t.id = u.title_id"
        " WHERE b.id = $1"
    ),
    "tax_receipt": (
        "SELECT status IN ('paye', 'non_conforme') AS verified, org_id"
        " FROM tax_receipts WHERE id = $1"
    ),
    "agreement": (
        "SELECT a.status <> 'soumis' AS verified, t.holder_org_id AS org_id"
        " FROM community_agreements a JOIN forest_titles t ON t.id = a.title_id WHERE a.id = $1"
    ),
    "control": "SELECT FALSE AS verified, org_id FROM field_controls WHERE id = $1",
}

RECORD_TYPES = tuple(_RECORDS)

#: Attached by the Ministry, only read by the company; every other record is the reverse.
MINISTRY_RECORDS = ("control",)

#: Ministry queue -> record type carrying the file to verify.
QUEUE_RECORD = {
    "documents": "document",
    "authorizations": "authorization",
    "pao": "pao",
    "studies": "study",
    "certifications": "certification",
    "titles": "title",
    "taxes": "tax_receipt",
    "agreements": "agreement",
}

_COLUMNS = (
    "id, record_type, record_id, org_id, file_name, mime_type, size_bytes, sha256,"
    " created_at, superseded_at"
)


async def record(record_type: str, record_id: int, user: dict) -> dict:
    """The record a file proves, checked against the caller's organisation."""
    row = await db.fetch_one(_RECORDS[record_type], record_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Dossier introuvable")
    if user["role"] != "admin" and (
        row["org_id"] is None or row["org_id"] != user.get("organization_id")
    ):
        raise HTTPException(status_code=403, detail="Dossier d'une autre organisation")
    return dict(row)


async def list_files(record_type: str, record_id: int) -> list[dict]:
    """Every version, the current one first; replaced files stay readable."""
    rows = await db.fetch_all(
        f"SELECT {_COLUMNS} FROM proof_files WHERE record_type = $1 AND record_id = $2"
        " ORDER BY superseded_at IS NOT NULL, created_at DESC, id DESC",
        record_type,
        record_id,
    )
    return [dict(r) for r in rows]


async def has_file(record_type: str, record_id: int) -> bool:
    row = await db.fetch_one(
        "SELECT id FROM proof_files WHERE record_type = $1 AND record_id = $2"
        " AND superseded_at IS NULL LIMIT 1",
        record_type,
        record_id,
    )
    return row is not None


async def require_file(record_type: str, record_id: int) -> None:
    if not await has_file(record_type, record_id):
        raise HTTPException(
            status_code=409,
            detail="Aucun document joint : l'entreprise doit téléverser le document avant sa vérification",
        )


async def _has_felling(aac_id: int) -> bool:
    row = await db.fetch_one(
        "SELECT 1 AS found FROM tree_registry WHERE aac_id = $1"
        " AND status IN ('abattu', 'transporte', 'receptionne', 'transforme') LIMIT 1",
        aac_id,
    )
    return row is not None


async def supersede(record_type: str, record_id: int) -> None:
    """A new submission starts again without the previous version's file."""
    await db.execute(
        "UPDATE proof_files SET superseded_at = now()"
        " WHERE record_type = $1 AND record_id = $2 AND superseded_at IS NULL",
        record_type,
        record_id,
    )


async def attach(record_type: str, record_id: int, name: str, data: bytes, user: dict) -> dict:
    if (user["role"] == "admin") != (record_type in MINISTRY_RECORDS):
        raise HTTPException(
            status_code=403,
            detail="Le procès-verbal est joint par le Ministère, les autres documents par l'entreprise",
        )
    owner = await record(record_type, record_id, user)
    if not data:
        raise HTTPException(status_code=400, detail="Fichier vide")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Fichier trop lourd (10 Mo au plus)")
    mime = next((m for sig, m in _SIGNATURES if data.startswith(sig)), None)
    if mime is None:
        raise HTTPException(status_code=415, detail="Format refusé : PDF, JPEG ou PNG")
    if owner["verified"] and await has_file(record_type, record_id):
        raise HTTPException(
            status_code=409,
            detail="Document déjà vérifié : déposez une nouvelle version du dossier",
        )
    if record_type == "aac_felling_log" and not await _has_felling(record_id):
        raise HTTPException(
            status_code=409,
            detail="Aucun abattage enregistré : le carnet d'abattage se joint après l'abattage (art. 49)",
        )
    clean = "".join(c for c in name.replace("\\", "/").split("/")[-1] if c.isprintable())[-120:]
    async with db.transaction() as conn:
        await conn.execute(
            "UPDATE proof_files SET superseded_at = now()"
            " WHERE record_type = $1 AND record_id = $2 AND superseded_at IS NULL",
            record_type,
            record_id,
        )
        row = await conn.fetchrow(
            "INSERT INTO proof_files (record_type, record_id, org_id, file_name, mime_type,"
            " size_bytes, sha256, content, uploaded_by)"
            f" VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING {_COLUMNS}",
            record_type,
            record_id,
            owner["org_id"],
            clean or "document",
            mime,
            len(data),
            hashlib.sha256(data).hexdigest(),
            data,
            user["id"],
        )
        if record_type == "document":
            await conn.execute(
                "UPDATE legal_documents SET status = 'soumis', verified_by = NULL,"
                " verified_at = NULL, notes = NULL, created_at = now() WHERE id = $1",
                record_id,
            )
    return dict(row)


async def attach_tree_photo(event_id: int, data: bytes, user: dict) -> dict:
    """The live photo of a tree about to be cut: one per announcement, sent again without harm."""
    event = await db.fetch_one(
        "SELECT e.event, e.actor_id, r.custodian_org_id AS org_id, r.painted_number, r.tree_code"
        " FROM custody_events e JOIN tree_registry r ON r.tree_code = e.tree_code WHERE e.id = $1",
        event_id,
    )
    if event is None:
        raise HTTPException(status_code=404, detail="Enregistrement introuvable")
    if event["actor_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Enregistrement d'un autre agent")
    if event["event"] != "avant_coupe":
        raise HTTPException(status_code=409, detail="La photo se joint avant la coupe")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Photo trop lourde (10 Mo au plus)")
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=415, detail="Photo refusée : JPEG attendu")
    digest = hashlib.sha256(data).hexdigest()
    row = await db.fetch_one(
        "INSERT INTO proof_files (record_type, record_id, org_id, file_name, mime_type,"
        " size_bytes, sha256, content, uploaded_by)"
        " VALUES ('tree_photo', $1, $2, $3, 'image/jpeg', $4, $5, $6, $7)"
        " ON CONFLICT (record_id) WHERE record_type = 'tree_photo' DO NOTHING"
        f" RETURNING {_COLUMNS}",
        event_id,
        event["org_id"],
        f"arbre-{event['painted_number'] or event['tree_code']}-avant-coupe.jpg",
        len(data),
        digest,
        data,
        user["id"],
    )
    if row is None:
        row = await db.fetch_one(
            f"SELECT {_COLUMNS} FROM proof_files WHERE record_type = 'tree_photo' AND record_id = $1",
            event_id,
        )
        if row["sha256"] != digest:
            raise HTTPException(status_code=409, detail="Une photo est déjà jointe à cette coupe")
    return dict(row)


async def content(file_id: int, user: dict) -> dict:
    row = await db.fetch_one(
        "SELECT org_id, file_name, mime_type, content FROM proof_files WHERE id = $1", file_id
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Fichier introuvable")
    if user["role"] != "admin" and (
        row["org_id"] is None or row["org_id"] != user.get("organization_id")
    ):
        raise HTTPException(status_code=403, detail="Fichier d'une autre organisation")
    return dict(row)
