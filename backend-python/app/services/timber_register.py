"""The wood as the Ministry follows it: every tree of the registry, then the file of one tree.

A tree is known by its inventory number (Guide technique national, 4.4.1) within its annual cut
block. The register only reads what was recorded: the inventory, the agent's scan, the felling
and its SNTBG reference, the transport documents, the field controls.
"""

from app.core import df10, species_data
from app.core.inventory_model import KEPT_DESTINATIONS
from app.services import anomalies, custody, db, pdf_report

PDF_LIMIT = 2000

_FELLED = ", ".join(f"'{s}'" for s in sorted(custody.FELLED))
KEPT = ", ".join(f"'{s}'" for s in sorted(KEPT_DESTINATIONS))

#: What the Ministry can single out in the register, whatever the stage.
FLAGS: dict[str, str] = {
    "sans_reference": "needs_ref",
    "annonce": "announced",
    "sans_annonce": "unannounced",
    "sans_photo": "no_photo",
    "a_preserver": "kept",
}

_TREES = f"""
    SELECT r.tree_code, r.painted_number, r.species_scientific_name, r.measured_dbh_cm, r.status,
           r.felled_at, r.updated_at, r.aac_id, r.abandon_code, r.permit_number,
           ST_Y(coalesce(r.stump_geom, r.geom)) AS latitude,
           ST_X(coalesce(r.stump_geom, r.geom)) AS longitude,
           coalesce(r.inventory_destination IN ({KEPT}), FALSE) AS kept,
           coalesce(b.label, r.aac_label) AS aac_label,
           t.id AS title_id, t.title_type, t.reference AS title_reference,
           o.id AS org_id, o.name AS org_name, h.name AS holder_name,
           v.province_code, a.name AS province_name,
           f.sntbg_ref, (r.status IN ({_FELLED}) AND f.sntbg_ref IS NULL) AS needs_ref,
           s.measured_dbh_cm AS scan_dbh_cm, s.created_at AS scanned_at,
           l.event AS last_event, l.happened_at AS last_at, l.received_at AS last_received_at,
           l.actor AS last_actor,
           coalesce((l.happened_at AT TIME ZONE 'Africa/Libreville')::date
                    = (now() AT TIME ZONE 'Africa/Libreville')::date, FALSE) AS today,
           (r.status = 'inventorie' AND coalesce(l.event = 'avant_coupe', FALSE)) AS announced,
           (r.status IN ({_FELLED}) AND NOT EXISTS (
               SELECT 1 FROM custody_events n
               WHERE n.tree_code = r.tree_code AND n.event = 'avant_coupe')) AS unannounced,
           (EXISTS (SELECT 1 FROM custody_events n
                     WHERE n.tree_code = r.tree_code AND n.event = 'avant_coupe')
            AND NOT EXISTS (
               SELECT 1 FROM custody_events n
               JOIN proof_files p ON p.record_type = 'tree_photo' AND p.record_id = n.id
               WHERE n.tree_code = r.tree_code)) AS no_photo
    FROM tree_registry r
    LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
    LEFT JOIN management_units m ON m.id = b.ufa_id
    LEFT JOIN forest_titles t ON t.id = coalesce(m.title_id, r.title_id)
    LEFT JOIN users c ON c.id = r.company_id
    LEFT JOIN organizations o ON o.id = coalesce(t.holder_org_id, c.organization_id)
    LEFT JOIN organizations h ON h.id = r.custodian_org_id
    LEFT JOIN v_title_province v ON v.title_id = t.id
    LEFT JOIN admin_areas a ON a.code = v.province_code
    LEFT JOIN LATERAL (
        SELECT e.sntbg_ref FROM custody_events e
        WHERE e.tree_code = r.tree_code AND e.event = 'abattu'
        ORDER BY e.sntbg_ref IS NULL, e.id DESC LIMIT 1
    ) f ON TRUE
    LEFT JOIN LATERAL (
        SELECT x.measured_dbh_cm, x.created_at FROM tree_scans x
        WHERE x.tree_code = r.tree_code ORDER BY x.created_at DESC, x.id DESC LIMIT 1
    ) s ON TRUE
    LEFT JOIN LATERAL (
        SELECT e.event, coalesce(e.happened_at, e.created_at) AS happened_at,
               e.created_at AS received_at,
               coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
                        u.display_name) AS actor
        FROM custody_events e LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.tree_code = r.tree_code
        ORDER BY coalesce(e.happened_at, e.created_at) DESC, e.id DESC LIMIT 1
    ) l ON TRUE
"""

#: A number is read whole (« 12 » is not « 112 »), or an SNTBG
#: reference, also read whole when it is only digits.
_FOUND = """
    ($1::text IS NULL OR lower(painted_number) = $1 OR lower(tree_code) = $1 OR sntbg_ref ILIKE $2
     OR species_scientific_name ILIKE $3 OR species_scientific_name = $4
     OR aac_label ILIKE $3 OR title_reference ILIKE $3 OR org_name ILIKE $3)
"""

_FILTERED = f"""
    SELECT * FROM ({_TREES}) x
    WHERE {_FOUND}
      AND ($5::text IS NULL OR status = $5)
      AND ($6::text[] IS NULL OR province_code = ANY($6))
      AND ($7::int IS NULL OR org_id = $7)
      AND ($8::int IS NULL OR aac_id = $8)
      AND (NOT $9::boolean OR today)
"""


def common_name(species: str | None) -> str | None:
    """Trade name of a species (« Okoumé »), when the reference has it."""
    profile = species_data.resolve_species(species)
    return profile.common_name_fr if profile else None


def search_terms(query: str | None) -> tuple[str | None, str | None, str | None, str | None]:
    """Whole number, pattern for the reference, pattern for the names, species under a trade name."""
    text = (query or "").strip()
    number = text.lower().removeprefix("n°").strip()
    if not number:
        return None, None, None, None
    escaped = number.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    if number.isdigit():
        return number, number, None, None
    profile = species_data.resolve_species(text)
    return number, pattern, pattern, profile.scientific_name if profile else None


async def _trees(
    query: str | None,
    stage: str | None,
    provinces: list[str] | None,
    org_id: int | None,
    aac_id: int | None,
    flag: str | None,
    today: bool,
    limit: int,
) -> list[dict]:
    rows = await db.fetch_all(
        f"{_FILTERED} AND {FLAGS.get(flag or '', 'TRUE')}"
        " ORDER BY last_at DESC NULLS LAST, updated_at DESC, tree_code LIMIT $10",
        *search_terms(query),
        stage,
        provinces or None,
        org_id,
        aac_id,
        today,
        limit,
    )
    return [{**dict(r), "species_common": common_name(r["species_scientific_name"])} for r in rows]


async def register(
    query: str | None = None,
    stage: str | None = None,
    provinces: list[str] | None = None,
    org_id: int | None = None,
    aac_id: int | None = None,
    flag: str | None = None,
    today: bool = False,
    limit: int = 200,
) -> dict:
    """The trees found, latest movement first, and how all of them are spread.

    ``groups`` counts every tree matching the search before the filters: the screen works out the
    figure beside each filter from it, so a national registry never travels whole.
    """
    groups = await db.fetch_all(
        f"""
        SELECT status, province_code, province_name, org_id, org_name, aac_id, aac_label,
               today, count(*) AS trees,
               count(*) FILTER (WHERE {FLAGS["sans_reference"]}) AS sans_reference,
               count(*) FILTER (WHERE {FLAGS["annonce"]}) AS annonce,
               count(*) FILTER (WHERE {FLAGS["sans_annonce"]}) AS sans_annonce,
               count(*) FILTER (WHERE {FLAGS["sans_photo"]}) AS sans_photo,
               count(*) FILTER (WHERE {FLAGS["a_preserver"]}) AS a_preserver
        FROM ({_TREES}) x WHERE {_FOUND}
        GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
        """,
        *search_terms(query),
    )
    return {
        "groups": [dict(g) for g in groups],
        "items": await _trees(query, stage, provinces, org_id, aac_id, flag, today, limit),
    }


async def positions(limit: int = 3000) -> dict:
    """Trees with a position, latest movement first, and how many stand at each stage."""
    counts = await db.fetch_all(
        "SELECT status, count(*) AS trees FROM tree_registry"
        " WHERE coalesce(stump_geom, geom) IS NOT NULL GROUP BY status"
    )
    rows = await db.fetch_all(
        f"""
        SELECT tree_code, painted_number, species_scientific_name, status, kept,
               aac_label, org_name, latitude, longitude
        FROM ({_TREES}) x WHERE latitude IS NOT NULL
        ORDER BY updated_at DESC, tree_code LIMIT $1
        """,
        limit,
    )
    return {
        "counts": {c["status"]: c["trees"] for c in counts},
        "items": [
            {**dict(r), "species_common": common_name(r["species_scientific_name"])} for r in rows
        ],
    }


async def pdf(
    query: str | None = None,
    stage: str | None = None,
    provinces: list[str] | None = None,
    org_id: int | None = None,
    aac_id: int | None = None,
    flag: str | None = None,
    today: bool = False,
) -> bytes:
    """The trees selected on the screen, as the follow-up PDF."""
    rows = await _trees(query, stage, provinces, org_id, aac_id, flag, today, PDF_LIMIT)
    for row in rows:
        row["abandon_label"] = df10.abandon_code_label(row["abandon_code"])
    names = sorted({r["org_name"] for r in rows if r["org_name"]})
    return pdf_report.render_df10_pdf(rows, org_name=" · ".join(names[:4]) or None)


async def sheet(code: str, user: dict) -> dict | None:
    """One tree from the inventory to the mill, with its scans, documents, controls and anomalies."""
    row = await db.fetch_one(f"SELECT * FROM ({_TREES}) x WHERE tree_code = $1", code)
    if row is None:
        return None
    trail = await custody.lookup(code, user)
    scans = await db.fetch_all(
        """
        SELECT s.id, s.created_at, s.species_scientific_name, s.species_confidence,
               s.measured_dbh_cm, s.dbh_method, s.dbh_uncertainty_cm, s.estimated_height_m,
               s.height_method, s.co2e_kg,
               ST_Y(s.geom) AS latitude, ST_X(s.geom) AS longitude,
               round(ST_Distance(s.geom::geography, r.geom::geography)) AS distance_m,
               COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
                        u.display_name) AS actor
        FROM tree_scans s
        JOIN tree_registry r ON r.tree_code = s.tree_code
        LEFT JOIN users u ON u.id = s.user_id
        WHERE s.tree_code = $1 ORDER BY s.created_at DESC, s.id DESC
        """,
        code,
    )
    transports = await db.fetch_all(
        """
        SELECT d.id, d.reference, d.doc_type, d.status, d.transporter, d.vehicle_ref,
               d.issued_at, d.received_at, d.from_label, src.name AS org_name,
               coalesce(dst.name, d.to_label) AS destination
        FROM transport_documents d
        LEFT JOIN organizations src ON src.id = d.org_id
        LEFT JOIN organizations dst ON dst.id = d.destination_org_id
        WHERE d.tree_codes ? $1 ORDER BY d.id
        """,
        code,
    )
    controls = await db.fetch_all(
        """
        SELECT c.id, c.control_type, c.result, c.notes, c.pv_reference, c.controlled_at,
               u.display_name AS inspector
        FROM field_controls c LEFT JOIN users u ON u.id = c.controlled_by
        WHERE c.tree_code = $1 ORDER BY c.controlled_at DESC
        """,
        code,
    )
    keys = {code, *(f"control-{c['id']}" for c in controls)}
    found = [i for i in await anomalies.collect() if i["subject_key"] in keys]
    return {
        **dict(row),
        "species_common": common_name(row["species_scientific_name"]),
        "abandon_label": df10.abandon_code_label(row["abandon_code"]),
        "hammer_mark": trail["hammer_mark"],
        "latitude": trail["latitude"],
        "longitude": trail["longitude"],
        "history": trail["history"],
        "scans": [dict(s) for s in scans],
        "transports": [dict(d) for d in transports],
        "controls": [dict(c) for c in controls],
        "anomalies": [
            {k: i[k] for k in ("type", "severity", "label", "detail", "review_status")}
            for i in found
        ],
    }
