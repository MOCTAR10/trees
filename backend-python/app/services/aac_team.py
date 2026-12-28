"""Field work of an annual cut block (AAC): its team and its measuring progress.

The company says which of its agents work on an AAC. It organises the work and gives no
right: an agent who is not on the list may still scan, and the right to cut stays the
authorization of the AAC (art. 14). A tree counts as measured once any scan measured it.
"""

import json

from app.services import db

MEASURED = (
    "EXISTS (SELECT 1 FROM tree_scans ts"
    " WHERE ts.tree_code = r.tree_code AND ts.measured_dbh_cm IS NOT NULL)"
)

_CARD = f"""
    SELECT b.id, b.label, b.status, b.campaign_year, u.label AS ufa_label,
           t.reference AS title_reference,
           (SELECT count(*) FROM tree_registry r WHERE r.aac_id = b.id) AS trees,
           (SELECT count(*) FROM tree_registry r WHERE r.aac_id = b.id AND {MEASURED}) AS measured
    FROM annual_cut_blocks b
    JOIN management_units u ON u.id = b.ufa_id
    JOIN forest_titles t ON t.id = u.title_id
"""


async def blocks_of_agent(user: dict) -> list[dict]:
    """AACs the agent is assigned to, closed ones left out."""
    rows = await db.fetch_all(
        _CARD + " JOIN aac_agents g ON g.aac_id = b.id AND g.user_id = $1"
        " WHERE t.holder_org_id = $2 AND b.status <> 'ferme'"
        " ORDER BY b.campaign_year DESC NULLS LAST, b.label",
        user["id"],
        user.get("organization_id"),
    )
    return [dict(r) for r in rows]


async def blocks_of_company(org_id: int) -> list[dict]:
    """Every AAC of the company with its team."""
    rows = await db.fetch_all(
        _CARD + " WHERE t.holder_org_id = $1 ORDER BY b.campaign_year DESC NULLS LAST, b.label",
        org_id,
    )
    members = await db.fetch_all(
        """
        SELECT g.aac_id, a.id AS user_id, a.display_name
        FROM aac_agents g JOIN users a ON a.id = g.user_id
        WHERE a.organization_id = $1 AND a.is_active
        ORDER BY a.display_name
        """,
        org_id,
    )
    team: dict[int, list[dict]] = {}
    for m in members:
        team.setdefault(m["aac_id"], []).append(
            {"user_id": m["user_id"], "display_name": m["display_name"]}
        )
    return [{**dict(r), "team": team.get(r["id"], [])} for r in rows]


async def block(aac_id: int, org_id: int) -> dict | None:
    """One AAC of the organisation with its outline, None when it is not one of its own."""
    row = await db.fetch_one(
        """
        SELECT b.id, b.label, b.status, b.campaign_year, b.surface_ha, u.label AS ufa_label,
               t.reference AS title_reference, ST_AsGeoJSON(b.geom)::json AS geometry
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE b.id = $1 AND t.holder_org_id = $2
        """,
        aac_id,
        org_id,
    )
    if row is None:
        return None
    out = dict(row)
    if isinstance(out.get("geometry"), str):
        out["geometry"] = json.loads(out["geometry"])
    return out


async def field_view(aac: dict, org_id: int, user_id: int) -> dict:
    """What an agent needs on the ground: the trees, measured or not, and the team."""
    trees = await db.fetch_all(
        f"""
        SELECT r.id, r.tree_code, r.painted_number, r.species_scientific_name, r.status,
               r.measured_dbh_cm,
               ST_Y(COALESCE(r.stump_geom, r.geom)) AS latitude,
               ST_X(COALESCE(r.stump_geom, r.geom)) AS longitude,
               {MEASURED} AS measured,
               EXISTS (SELECT 1 FROM tree_scans ts WHERE ts.tree_code = r.tree_code
                        AND ts.measured_dbh_cm IS NOT NULL AND ts.user_id = $2) AS measured_by_me
        FROM tree_registry r
        WHERE r.aac_id = $1
        ORDER BY measured, r.painted_number NULLS LAST, r.tree_code
        """,
        aac["id"],
        user_id,
    )
    team = await db.fetch_all(
        """
        SELECT a.id AS user_id, a.display_name, a.first_name, a.last_name,
               (SELECT count(*) FROM tree_scans ts JOIN tree_registry r ON r.tree_code = ts.tree_code
                 WHERE r.aac_id = g.aac_id AND ts.user_id = a.id) AS scans
        FROM aac_agents g JOIN users a ON a.id = g.user_id
        WHERE g.aac_id = $1 AND a.organization_id = $2 AND a.is_active
        ORDER BY scans DESC, a.display_name
        """,
        aac["id"],
        org_id,
    )
    rows = [dict(t) for t in trees]
    return {
        **aac,
        "trees": rows,
        "progress": {"measured": sum(1 for t in rows if t["measured"]), "total": len(rows)},
        "team": [dict(m) for m in team],
    }


async def strangers(org_id: int, user_ids: list[int]) -> list[int]:
    """Accounts of the list that are not active field agents of the organisation."""
    rows = await db.fetch_all(
        "SELECT id FROM users WHERE id = ANY($1::int[]) AND organization_id = $2"
        " AND role = 'operator' AND is_active",
        user_ids,
        org_id,
    )
    return sorted(set(user_ids) - {r["id"] for r in rows})


async def set_team(aac_id: int, user_ids: list[int], by: int) -> None:
    """Replace the team; an agent who stays keeps the date of the assignment."""
    async with db.transaction() as conn:
        await conn.execute(
            "DELETE FROM aac_agents WHERE aac_id = $1 AND NOT (user_id = ANY($2::int[]))",
            aac_id,
            user_ids,
        )
        await conn.execute(
            "INSERT INTO aac_agents (aac_id, user_id, assigned_by)"
            " SELECT $1, x, $3 FROM unnest($2::int[]) AS x ON CONFLICT DO NOTHING",
            aac_id,
            user_ids,
            by,
        )
