"""Fellings as they happen, for the Ministry: announced by the scan before the cut, then confirmed.

The figures are facts read from the records (time, position, distance to the inventoried
position); no threshold is applied. The legal record of a felling stays the SNTBG's.
"""

from app.services import db
from app.services.timber_register import KEPT, common_name

_WHEN = "COALESCE(e.happened_at, e.created_at)"
_TODAY = f"({_WHEN} AT TIME ZONE 'Africa/Libreville')::date = (now() AT TIME ZONE 'Africa/Libreville')::date"
_ANNOUNCED = (
    "EXISTS (SELECT 1 FROM custody_events a WHERE a.tree_code = e.tree_code"
    " AND a.event = 'avant_coupe')"
)
_CUT = (
    "EXISTS (SELECT 1 FROM custody_events c WHERE c.tree_code = e.tree_code AND c.event = 'abattu')"
)


async def feed(limit: int) -> dict:
    """Latest state of each tree announced or felled, newest first, with today's figures."""
    rows = await db.fetch_all(
        f"""
        SELECT e.id, e.tree_code, e.event, {_WHEN} AS happened_at, e.created_at AS received_at,
               e.sntbg_ref, {_ANNOUNCED} AS announced,
               r.painted_number, r.status,
               coalesce(r.inventory_destination IN ({KEPT}), FALSE) AS kept, r.species_scientific_name, r.measured_dbh_cm,
               COALESCE(b.label, r.aac_label) AS aac_label,
               coalesce(h.name, o.name) AS org_name, a.name AS province_name,
               ST_Y(e.geom) AS latitude, ST_X(e.geom) AS longitude,
               round(ST_Distance(e.geom::geography, r.geom::geography)) AS distance_m,
               COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
                        u.display_name) AS actor
        FROM custody_events e
        LEFT JOIN tree_registry r ON r.tree_code = e.tree_code
        LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
        LEFT JOIN management_units m ON m.id = b.ufa_id
        LEFT JOIN forest_titles t ON t.id = m.title_id
        LEFT JOIN organizations h ON h.id = t.holder_org_id
        LEFT JOIN v_title_province v ON v.title_id = m.title_id
        LEFT JOIN admin_areas a ON a.code = v.province_code
        LEFT JOIN users u ON u.id = e.actor_id
        LEFT JOIN users c ON c.id = r.company_id
        LEFT JOIN organizations o ON o.id = c.organization_id
        WHERE e.event = 'abattu' OR (e.event = 'avant_coupe' AND NOT {_CUT}
              AND NOT EXISTS (SELECT 1 FROM custody_events n WHERE n.tree_code = e.tree_code
                              AND n.event = 'avant_coupe' AND n.id > e.id))
        ORDER BY {_WHEN} DESC, e.id DESC LIMIT $1
        """,
        limit,
    )
    totals = await db.fetch_one(
        f"""
        SELECT count(DISTINCT e.tree_code) FILTER (WHERE e.event = 'avant_coupe' AND NOT {_CUT})
                   AS announced,
               count(*) FILTER (WHERE e.event = 'abattu') AS felled,
               count(*) FILTER (WHERE e.event = 'abattu' AND NOT {_ANNOUNCED}) AS unannounced,
               count(*) FILTER (WHERE e.event = 'abattu' AND e.sntbg_ref IS NULL) AS without_ref
        FROM custody_events e WHERE e.event IN ('avant_coupe', 'abattu') AND {_TODAY}
        """
    )
    return {
        "today": dict(totals),
        "items": [
            {**dict(r), "species_common": common_name(r["species_scientific_name"])} for r in rows
        ],
    }
