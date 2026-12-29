"""EUDR due diligence at the parcel of origin (RDUE / EUDR art. 9–11).

Gabon is a low-risk country under the EU Deforestation Regulation, but a valid
title is not sufficient: the operator must geolocate the plot(s) of land where
the wood was produced and keep evidence of stakeholder consultation. This module
records a diligence statement (parcel polygon + consultation proof), the
geolocation coverage of the felled stems (already captured per stem in
``tree_registry.geom``) and the *per-log* containment: whether the exact felling
location of each stem (``COALESCE(stump_geom, geom)``) falls inside the declared
parcel polygon.

The Ministry only follows it: no Gabonese text read gives it the validation of a
diligence, which the operator files outside the application.
"""

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from app.api.organizations import require_org
from app.core.deps import require_roles
from app.services import db, pdf_report

router = APIRouter()

_FELLED = "('abattu','transporte','receptionne','transforme')"

_DILIGENCE_SELECT = (
    "SELECT d.id, d.org_id, d.title_id, d.parcel_label, d.consultation_document_id,"
    " d.geolocated_stem_count, d.felled_stem_count, d.inside_parcel_stem_count,"
    " d.outside_parcel_stem_count, d.declared_volume_m3, d.notes,"
    " d.submitted_by, d.created_at,"
    " ST_AsText(d.parcel_geom) AS parcel_wkt,"
    " t.reference AS title_ref, o.name AS org_name"
    " FROM eudr_diligence d"
    " LEFT JOIN forest_titles t ON t.id = d.title_id"
    " LEFT JOIN organizations o ON o.id = d.org_id"
)


class DiligenceIn(BaseModel):
    title_id: int | None = None
    parcel_label: str = Field(..., min_length=1)
    parcel_wkt: str | None = None
    aac_id: int | None = None
    consultation_document_id: int | None = None
    declared_volume_m3: float | None = Field(None, gt=0)
    notes: str | None = None


async def _outline(body: DiligenceIn, org_id: int) -> str | None:
    """Outline of the parcel: the one of an AAC of the company, or the one it typed, checked."""
    if body.aac_id is not None:
        aac = await db.fetch_one(
            "SELECT ST_AsText(b.geom) AS wkt, t.holder_org_id FROM annual_cut_blocks b"
            " JOIN management_units u ON u.id = b.ufa_id"
            " JOIN forest_titles t ON t.id = u.title_id WHERE b.id = $1",
            body.aac_id,
        )
        if aac is None or aac["holder_org_id"] != org_id:
            raise HTTPException(status_code=404, detail="AAC introuvable")
        if aac["wkt"] is None:
            raise HTTPException(status_code=409, detail="Cette AAC n'a pas encore de contour")
        return aac["wkt"]
    wkt = (body.parcel_wkt or "").strip()
    if not wkt:
        return None
    try:
        shape = await db.fetch_one(
            "SELECT ST_GeometryType(g) = 'ST_Polygon' AND ST_IsValid(g)"
            " AND ST_XMin(g) >= -180 AND ST_XMax(g) <= 180 AND ST_YMin(g) >= -90"
            " AND ST_YMax(g) <= 90 AS ok FROM (SELECT ST_GeomFromText($1::text, 4326) AS g) p",
            wkt,
        )
    except asyncpg.PostgresError:
        shape = None
    if shape is None or not shape["ok"]:
        raise HTTPException(
            status_code=422,
            detail="Contour illisible : un polygone WKT est attendu, longitude puis latitude",
        )
    return wkt


@router.post("/diligence", status_code=201)
async def create_diligence(body: DiligenceIn, user: dict = Depends(require_roles("company"))):
    org_id = require_org(user)
    if body.title_id is not None:
        title = await db.fetch_one(
            "SELECT holder_org_id FROM forest_titles WHERE id = $1", body.title_id
        )
        if title is None:
            raise HTTPException(status_code=404, detail="Titre introuvable")
        if title["holder_org_id"] != org_id:
            raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    body.parcel_wkt = await _outline(body, org_id)

    counts = await db.fetch_one(
        "SELECT COUNT(*) AS felled,"
        " COUNT(COALESCE(stump_geom, geom)) AS geolocated,"
        " COUNT(*) FILTER (WHERE COALESCE(stump_geom, geom) IS NOT NULL"
        "   AND $2::text IS NOT NULL"
        "   AND ST_Covers(ST_GeomFromText($2::text, 4326), COALESCE(stump_geom, geom)))"
        "   AS inside"
        " FROM tree_registry WHERE company_id IN (SELECT id FROM users WHERE organization_id = $1)"
        f"  AND ($3::int IS NULL OR title_id = $3) AND status IN {_FELLED}",
        org_id,
        body.parcel_wkt,
        body.title_id,
    )
    felled = int(counts["felled"]) if counts else 0
    geolocated = int(counts["geolocated"]) if counts else 0
    # Containment can only be assessed once a parcel polygon is declared.
    inside = int(counts["inside"]) if counts and body.parcel_wkt else 0
    outside = (geolocated - inside) if body.parcel_wkt else 0

    row = await db.fetch_one(
        """
        INSERT INTO eudr_diligence
            (org_id, title_id, parcel_label, parcel_geom, consultation_document_id,
             geolocated_stem_count, felled_stem_count, inside_parcel_stem_count,
             outside_parcel_stem_count, declared_volume_m3, notes, status, submitted_by)
        VALUES ($1, $2, $3,
                CASE WHEN $4::text IS NULL THEN NULL ELSE ST_GeomFromText($4::text, 4326) END,
                $5, $6, $7, $8, $9, $10, $11, 'soumis', $12)
        RETURNING id, org_id, title_id, parcel_label, consultation_document_id,
                  geolocated_stem_count, felled_stem_count, inside_parcel_stem_count,
                  outside_parcel_stem_count, declared_volume_m3,
                  notes, submitted_by, created_at
        """,
        org_id,
        body.title_id,
        body.parcel_label,
        body.parcel_wkt,
        body.consultation_document_id,
        geolocated,
        felled,
        inside,
        outside,
        body.declared_volume_m3,
        body.notes,
        user["id"],
    )
    return dict(row)


@router.get("/diligence")
async def list_diligence(
    user: dict = Depends(require_roles("company", "admin")),
):
    where: list[str] = []
    args: list = []
    if user["role"] != "admin":
        args.append(require_org(user))
        where.append(f"d.org_id = ${len(args)}")
    clause = (" WHERE " + " AND ".join(where)) if where else ""
    rows = await db.fetch_all(
        f"{_DILIGENCE_SELECT}{clause} ORDER BY d.created_at DESC LIMIT 500", *args
    )
    return [dict(r) for r in rows]


@router.get("/diligence/{diligence_id}")
async def get_diligence(
    diligence_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    row = await db.fetch_one(f"{_DILIGENCE_SELECT} WHERE d.id = $1", diligence_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Diligence introuvable")
    if user["role"] == "company" and row["org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Diligence d'une autre organisation")
    return dict(row)


@router.get("/diligence/{diligence_id}/stems")
async def list_diligence_stems(
    diligence_id: int,
    limit: int = 500,
    user: dict = Depends(require_roles("company", "admin")),
):
    """Per-log geolocation for a diligence: exact felling location + inside flag.

    Each harvested stem is listed with its coordinates — the stump point
    recorded at felling, falling back to the inventory point — and whether that
    point falls inside the declared parcel polygon. The list is derived at read
    from ``tree_registry``; the stored inside/outside counters are the snapshot
    taken when the statement was submitted.
    """
    row = await db.fetch_one(f"{_DILIGENCE_SELECT} WHERE d.id = $1", diligence_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Diligence introuvable")
    if user["role"] == "company" and row["org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Diligence d'une autre organisation")

    limit = max(1, min(limit, 1000))
    rows = await db.fetch_all(
        f"""
        SELECT r.tree_code, r.painted_number, r.species_scientific_name, r.status,
               ST_Y(COALESCE(r.stump_geom, r.geom)) AS latitude,
               ST_X(COALESCE(r.stump_geom, r.geom)) AS longitude,
               CASE WHEN d.parcel_geom IS NOT NULL AND COALESCE(r.stump_geom, r.geom) IS NOT NULL
                    THEN ST_Covers(d.parcel_geom, COALESCE(r.stump_geom, r.geom))
               END AS inside
        FROM eudr_diligence d
        JOIN tree_registry r
          ON (d.title_id IS NULL OR r.title_id = d.title_id)
         AND r.company_id IN (SELECT id FROM users WHERE organization_id = d.org_id)
        WHERE d.id = $1 AND r.status IN {_FELLED}
        ORDER BY r.tree_code
        LIMIT $2
        """,
        diligence_id,
        limit,
    )
    return [dict(r) for r in rows]


@router.get("/diligence/{diligence_id}/pdf")
async def diligence_pdf(
    diligence_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    row = await db.fetch_one(f"{_DILIGENCE_SELECT} WHERE d.id = $1", diligence_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Diligence introuvable")
    if user["role"] == "company" and row["org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Diligence d'une autre organisation")
    data = dict(row)
    pdf = pdf_report.render_diligence_pdf(data, data.get("org_name"))
    return Response(content=pdf, media_type="application/pdf")
