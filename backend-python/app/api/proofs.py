"""Files proving a record: uploaded by the company, opened by the Ministry.

The report of a field control goes the other way: attached by the Ministry, read by the company.
"""

from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Response, UploadFile

from app.core.deps import require_roles
from app.services import proofs

router = APIRouter()

RecordType = Literal[
    "document",
    "authorization",
    "pao",
    "study",
    "certification",
    "title",
    "aac_felling_log",
    "control",
    "tax_receipt",
    "agreement",
]


@router.get("/content/{file_id}")
async def read_file(file_id: int, user: dict = Depends(require_roles("company", "admin"))):
    f = await proofs.content(file_id, user)
    return Response(
        content=bytes(f["content"]),
        media_type=f["mime_type"],
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(f['file_name'])}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{record_type}/{record_id}")
async def list_files(
    record_type: RecordType,
    record_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    await proofs.record(record_type, record_id, user)
    return await proofs.list_files(record_type, record_id)


@router.post("/{record_type}/{record_id}", status_code=201)
async def attach_file(
    record_type: RecordType,
    record_id: int,
    file: UploadFile = File(..., description="PDF, JPEG ou PNG, 10 Mo au plus"),
    user: dict = Depends(require_roles("company", "admin")),
):
    data = await file.read(proofs.MAX_BYTES + 1)
    return await proofs.attach(record_type, record_id, file.filename or "document", data, user)
