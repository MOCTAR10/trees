"""Right to fell on an annual cut block, and what an organisation still has to settle.

The authorization of the annual cut block opens the right to fell (loi 016/01 art. 14, 121
and 124). Missing documents and unpaid taxes are warnings: they never block.
"""

from datetime import date

from app.services import db, deadlines

#: Title statuses that confer exploitation rights (provisional convention or
#: final convention — frozen decision 7).
EXPLOITABLE_TITLE_STATUSES = ("provisoire", "actif")

#: Blockers of the annual cut block: no felling without an authorization valid that day
#: (art. 14), on a closed AAC or more than 3 years after its opening (art. 48), nor under
#: a title that confers no right or whose provisional convention has ended (art. 109).
AUTHORIZATION_BLOCKERS = frozenset(
    {
        "no_aac",
        "aac_not_held",
        "aac_closed",
        "aac_expired",
        "title_not_exploitable",
        "convention_expired",
        "no_authorization",
        "authorization_pending",
    }
)

#: Read-time status of a legal document: a « valide » piece past its expiry
#: date is « expire » (derived, never stored).
DOC_STATUS_SQL = (
    "CASE WHEN status = 'valide' AND expires_at IS NOT NULL AND expires_at < CURRENT_DATE"
    " THEN 'expire' ELSE status END"
)

#: Declared vs verified (control tower): a proof only counts once verified.
PROOF_STATE_SQL = (
    "CASE WHEN status = 'valide' AND expires_at IS NOT NULL AND expires_at < CURRENT_DATE"
    " THEN 'expiree' WHEN status = 'valide' THEN 'verifiee'"
    " WHEN status = 'complement' THEN 'complement_demande'"
    " WHEN status = 'rejete' THEN 'rejetee' WHEN status = 'expire' THEN 'expiree'"
    " ELSE 'non_verifiee' END"
)

#: The exploitation inventory comes before the PAO and the authorization
#: (art. 62, 121): only these stop an import, never a missing authorization.
INVENTORY_BLOCKERS = frozenset(
    {"no_aac", "aac_not_held", "aac_closed", "aac_expired", "title_not_exploitable"}
)

GATE_LABELS = {
    "no_aac": "Arbre sans AAC enregistrée",
    "aac_not_held": "AAC d'une autre organisation",
    "aac_closed": "AAC fermée",
    "aac_expired": "AAC ouverte depuis plus de 3 ans : elle est définitivement fermée (art. 48)",
    "title_not_exploitable": "Titre sans droit d'exploiter (ni convention provisoire ni définitive)",
    "convention_expired": "Convention provisoire arrivée à son terme (art. 109)",
    "no_authorization": "Aucune autorisation valable à la date de la coupe (art. 14)",
    "authorization_pending": "Autorisation en attente",
}

#: Last day of the provisional convention in force: its own end, 3 years at most (art. 109).
PROVISIONAL_END_SQL = (
    "(SELECT max(LEAST(COALESCE(c.end_date, 'infinity'::date),"
    " COALESCE((c.start_date + interval '3 years')::date, 'infinity'::date)))"
    " FROM title_conventions c WHERE c.title_id = t.id AND c.status = 'active'"
    " AND c.convention_type = 'provisoire')"
)


async def authorization_gate(
    aac_id: int | None, org_id: int | None, on: date | None = None
) -> str | None:
    """Blocker code of an annual cut block on the day of the felling (``on``, else today)."""
    if aac_id is None:
        return "no_aac"
    day = on or date.today()
    holder = await db.fetch_one(
        f"""
        SELECT t.holder_org_id, t.status AS title_status, b.status AS aac_status, b.opened_at, b.closed_at,
               {PROVISIONAL_END_SQL} AS provisional_end
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE b.id = $1
        """,
        aac_id,
    )
    if org_id is not None and (holder is None or holder["holder_org_id"] != org_id):
        return "aac_not_held"
    if holder is not None:
        closed_at = holder.get("closed_at")
        cut_before = on is not None and closed_at is not None and on <= closed_at.date()
        if holder.get("aac_status") == "ferme" and not cut_before:
            return "aac_closed"
        limit = deadlines.aac_deadline(holder.get("opened_at"))
        if limit is not None and day > limit:
            return "aac_expired"
        if holder.get("title_status") not in EXPLOITABLE_TITLE_STATUSES:
            return "title_not_exploitable"
        end = holder.get("provisional_end")
        if holder["title_status"] == "provisoire" and end is not None and day > end:
            return "convention_expired"
    rows = await db.fetch_all(
        "SELECT status, valid_from, valid_to FROM aac_authorizations WHERE aac_id = $1",
        aac_id,
    )
    if not any(r["status"] == "delivre" and _covers(r, day) for r in rows):
        return (
            "authorization_pending"
            if any(r["status"] == "soumis" for r in rows)
            else "no_authorization"
        )
    return None


def _covers(authorization: dict, day: date) -> bool:
    start, end = authorization["valid_from"], authorization["valid_to"]
    return (start is None or start <= day) and (end is None or end >= day)


async def inventory_gate(aac_id: int | None, org_id: int | None) -> str | None:
    """Blocker code for importing an AAC's inventory, or None when allowed."""
    gate = await authorization_gate(aac_id, org_id)
    return gate if gate in INVENTORY_BLOCKERS else None


async def assess_org_warnings(org_id: int | None) -> list[dict]:
    """Documents demanded by the org preset + open tax receipts."""
    if org_id is None:
        return []
    profile = await db.fetch_one(
        """
        SELECT p.code, p.doc_required
        FROM organizations o
        JOIN org_profiles p ON p.code = o.profile_code
        WHERE o.id = $1
        """,
        org_id,
    )
    warnings: list[dict] = []
    required = profile["doc_required"] if profile is not None and profile["doc_required"] else []
    if required:
        held = {
            row["doc_type"]: row["status"]
            for row in await db.fetch_all(
                f"SELECT doc_type, {DOC_STATUS_SQL} AS status FROM legal_documents"
                " WHERE scope_type = 'company' AND scope_id = $1",
                org_id,
            )
        }
        for code in required:
            if held.get(code) != "valide":
                warnings.append(
                    {"kind": "document", "doc_type": code, "status": held.get(code, "manquant")}
                )
    overdue_dues = await db.fetch_all(
        "SELECT id, tax_type, period_year, due_at, amount_fcfa FROM tax_dues"
        " WHERE org_id = $1 AND receipt_id IS NULL"
        " AND due_at IS NOT NULL AND due_at < CURRENT_DATE",
        org_id,
    )
    warnings.extend(
        {
            "kind": "tax",
            "tax_type": r["tax_type"],
            "period_year": r["period_year"],
            "status": "en_retard",
            "due_id": r["id"],
            "due_at": r["due_at"].isoformat() if r.get("due_at") else None,
            "amount_fcfa": r["amount_fcfa"],
        }
        for r in overdue_dues
    )
    return warnings


async def lines_outside_aac(aac_id: int | None, points: list[tuple[str, float, float]]) -> set[str]:
    """Tree codes whose (lon, lat) fall outside the AAC polygon.

    ``points`` are ``(tree_code, longitude, latitude)`` triplets. Returns an
    empty set when the AAC id is absent, no point has coordinates, the AAC is
    unknown, or it carries no geometry — a missing boundary must never be
    mistaken for a violation.
    """
    if aac_id is None or not points:
        return set()
    codes = [p[0] for p in points]
    lons = [p[1] for p in points]
    lats = [p[2] for p in points]
    rows = await db.fetch_all(
        """
        SELECT pts.tree_code
        FROM annual_cut_blocks a,
             unnest($2::text[], $3::float8[], $4::float8[])
                 AS pts(tree_code, lon, lat)
        WHERE a.id = $1
          AND a.geom IS NOT NULL
          AND NOT ST_Covers(a.geom, ST_SetSRID(ST_MakePoint(pts.lon, pts.lat), 4326))
        """,
        aac_id,
        codes,
        lons,
        lats,
    )
    return {r["tree_code"] for r in rows}


async def lines_spatial_context(points: list[tuple[str, float, float]]) -> dict[str, dict]:
    """Protected-area / concession context of each stem.

    ``points`` are ``(tree_code, longitude, latitude)``. A stem is
    ``outside_concession`` only when concession layers are loaded and the point
    lies in no logging concession, no forest title and no annual cut block —
    a missing layer is never mistaken for a violation.
    """
    if not points:
        return {}
    loaded = await db.fetch_one(
        "SELECT count(*) AS n FROM gfw_features WHERE layer = 'logging_concessions'"
    )
    concessions_loaded = bool(loaded and loaded["n"])
    rows = await db.fetch_all(
        """
        SELECT pts.tree_code,
               (SELECT g.name FROM gfw_features g
                 WHERE g.layer = 'protected_areas' AND ST_Covers(g.geom, pt.p)
                 ORDER BY ST_Area(g.geom) LIMIT 1) AS protected_area,
               EXISTS (SELECT 1 FROM gfw_features g
                 WHERE g.layer = 'logging_concessions' AND ST_Covers(g.geom, pt.p)) AS in_concession,
               EXISTS (SELECT 1 FROM forest_titles ft
                 WHERE ft.geom IS NOT NULL AND ST_Covers(ft.geom, pt.p)) AS in_title,
               EXISTS (SELECT 1 FROM annual_cut_blocks a
                 WHERE a.geom IS NOT NULL AND ST_Covers(a.geom, pt.p)) AS in_aac
        FROM unnest($1::text[], $2::float8[], $3::float8[]) AS pts(tree_code, lon, lat),
             LATERAL (SELECT ST_SetSRID(ST_MakePoint(pts.lon, pts.lat), 4326) AS p) AS pt
        """,
        [p[0] for p in points],
        [p[1] for p in points],
        [p[2] for p in points],
    )
    out: dict[str, dict] = {}
    for r in rows:
        allocated = r["in_concession"] or r["in_title"] or r["in_aac"]
        out[r["tree_code"]] = {
            "protected_area": r["protected_area"],
            "outside_concession": concessions_loaded and not allocated,
        }
    return out


async def verified_permit(aac_id: int | None) -> dict | None:
    """The authorization verified for the annual cut block, the latest to end first."""
    if aac_id is None:
        return None
    return await db.fetch_one(
        "SELECT id, authorization_type, reference, valid_to FROM aac_authorizations"
        " WHERE aac_id = $1 AND status = 'delivre'"
        " ORDER BY valid_to DESC NULLS FIRST, id DESC LIMIT 1",
        aac_id,
    )
