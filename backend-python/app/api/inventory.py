"""Exploitation inventory of an AAC imported from a spreadsheet (Slice 31).

The company downloads the template, uploads the filled file for a preview (every
row checked, nothing written), then confirms: the stems enter the registry
(``inventorie``) tied to the AAC, under the number of each of them.
The Ministry reads the model, the templates and every organisation's imports.
"""

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response

from app.core import inventory_model as model
from app.core.deps import require_roles
from app.services import compliance, inventory_import

router = APIRouter()

XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _company_id(user: dict) -> int | None:
    company_id = user.get("company_id")
    if company_id is None and user["role"] == "company":
        company_id = user["id"]
    return company_id


@router.get("/model")
async def import_model(_user: dict = Depends(require_roles("company", "admin"))):
    """Columns of the inventory file (required, format, example, legal basis)."""
    return model.describe()


@router.get("/template.xlsx")
async def template_xlsx(_user: dict = Depends(require_roles("company", "admin"))):
    """Excel template: « Inventaire » to fill, « Exemple », « Lisez-moi »."""
    return Response(
        content=inventory_import.template_xlsx(),
        media_type=XLSX_TYPE,
        headers={"Content-Disposition": 'attachment; filename="modele_inventaire_aac.xlsx"'},
    )


@router.get("/template.csv")
async def template_csv(_user: dict = Depends(require_roles("company", "admin"))):
    """CSV template (``;`` separator, decimal comma), with one example per destination."""
    return Response(
        content=inventory_import.template_csv(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="modele_inventaire_aac.csv"'},
    )


@router.get("/template.geojson")
async def template_geojson(_user: dict = Depends(require_roles("company", "admin"))):
    """GeoJSON example (RFC 7946): one Point per tree, model columns as properties."""
    return Response(
        content=inventory_import.template_geojson(),
        media_type="application/geo+json",
        headers={"Content-Disposition": 'attachment; filename="modele_inventaire_aac.geojson"'},
    )


async def _checked(aac_id: int, user: dict, file: UploadFile):
    aac = await inventory_import.aac_context(aac_id)
    if aac is None:
        raise HTTPException(status_code=404, detail="AAC introuvable")
    gate = await compliance.inventory_gate(aac_id, user.get("organization_id"))
    if gate is not None:
        raise HTTPException(
            status_code=422,
            detail={
                "message": f"Import refusé — {compliance.GATE_LABELS.get(gate, gate)}",
                "code": gate,
            },
        )
    content = await file.read(model.MAX_FILE_BYTES + 1)
    try:
        return aac, *await inventory_import.analyse(aac, file.filename or "inventaire", content)
    except inventory_import.ImportFileError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.post("/aacs/{aac_id}/preview")
async def preview_import(
    aac_id: int,
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("company")),
):
    """Dry run: every row checked against the registry rules; nothing is written."""
    _aac, result, _rows = await _checked(aac_id, user, file)
    return result


@router.post("/aacs/{aac_id}/import", status_code=201)
async def confirm_import(
    aac_id: int,
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("company")),
):
    """Enter every stem of the file in the registry — refused while a row is in error."""
    aac, result, rows = await _checked(aac_id, user, file)
    if not result["can_confirm"]:
        raise HTTPException(
            status_code=422,
            detail={
                "message": f"Import refusé — {result['summary']['errors']} ligne(s) en erreur",
                "summary": result["summary"],
                "rows": [r for r in result["rows"] if r["level"] == "error"][:200],
            },
        )
    [created] = await inventory_import.confirm_all([(aac, result, rows)], user, _company_id(user))
    return {**result, "import": created}


async def _checked_multi(user: dict, file: UploadFile):
    content = await file.read(model.MAX_FILE_BYTES + 1)
    try:
        return await inventory_import.analyse_multi(
            user.get("organization_id"), file.filename or "inventaire", content
        )
    except inventory_import.ImportFileError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.post("/preview")
async def preview_import_multi(
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("company")),
):
    """Dry run over several AACs of one UFA (reference_aac per row); nothing written."""
    result, _grouped = await _checked_multi(user, file)
    return result


@router.post("/import", status_code=201)
async def confirm_import_multi(
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("company")),
):
    """Enter every stem, AAC by AAC — refused (nothing written) while any row is in error."""
    result, grouped = await _checked_multi(user, file)
    if not result["can_confirm"]:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Import refusé — "
                + (
                    " ; ".join(result["blockers"])
                    or f"{result['summary']['errors']} ligne(s) en erreur"
                ),
                "summary": result["summary"],
                "groups": result["groups"],
                "rows": [r for r in result["rows"] if r["level"] == "error"][:200],
            },
        )
    batches = [(aac, gp, grows) for (aac, grows), gp in zip(grouped, result["groups"], strict=True)]
    created = await inventory_import.confirm_all(batches, user, _company_id(user))
    return {**result, "imports": created}


@router.post("/error-report")
async def error_report(
    file: UploadFile = File(...),
    aac_id: int | None = Query(None),
    user: dict = Depends(require_roles("company")),
):
    """Downloadable workbook of the erroneous rows (line, columns, reason)."""
    if aac_id is not None:
        _aac, result, _rows = await _checked(aac_id, user, file)
    else:
        result, _grouped = await _checked_multi(user, file)
    return Response(
        content=inventory_import.error_report_xlsx(result["rows"]),
        media_type=XLSX_TYPE,
        headers={"Content-Disposition": 'attachment; filename="rapport_erreurs_inventaire.xlsx"'},
    )


@router.get("/imports")
async def list_imports(
    organization_id: int | None = Query(None),
    user: dict = Depends(require_roles("company", "admin")),
):
    """Audit trail of the confirmed imports (the company's own; any for the Ministry)."""
    if user["role"] == "admin":
        return await inventory_import.list_imports(organization_id)
    if user.get("organization_id") is None:
        return []
    return await inventory_import.list_imports(user["organization_id"])
