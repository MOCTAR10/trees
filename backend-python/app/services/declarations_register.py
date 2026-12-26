"""Felling declarations as the Ministry reads them: the list of trees a company intends to fell.

No text gives this list its own authorization. The right to fell comes from the
title and from the authorization of the annual cut block (loi 016/01 art. 14,
121 and 124); the administration verifies the inventoried trees (décret 689/2004
art. 58 and 62). The felling itself belongs to the SNTBG (arrêté 001/2023 art. 6).
The stored statuses ``autorisee`` / ``rejetee`` read « Conforme » / « Non conforme ».
"""

from app.services import authorities, db

AUTHORITY = "Direction Provinciale"


def last_status_sql(code: str) -> str:
    """Result of the latest declaration of a tree: a corrected one replaces the refused one."""
    return (
        "(SELECT ld.status FROM declaration_lines ll"
        " JOIN felling_declarations ld ON ld.id = ll.declaration_id"
        f" WHERE ll.tree_code = {code} ORDER BY ld.id DESC LIMIT 1)"
    )


#: The tree was declared again since: what happened to it belongs to the later declaration.
_REPLACED = (
    "EXISTS (SELECT 1 FROM declaration_lines n"
    " WHERE n.tree_code = l.tree_code AND n.declaration_id > l.declaration_id)"
)

_SELECT = f"""
    SELECT d.*, coalesce(u.organization_id, t.holder_org_id) AS org_id, o.name AS org_name,
           t.title_type || ' · ' || coalesce(t.reference, 'n° ' || t.id) AS title_label,
           v.province_code, a.name AS province_name,
           coalesce(nullif(trim(concat_ws(' ', w.first_name, w.last_name)), ''),
                    w.display_name) AS decided_by_name,
           n.line_count, n.flagged_count, n.felled_count
    FROM felling_declarations d
    LEFT JOIN users u ON u.id = d.company_id
    LEFT JOIN forest_titles t ON t.id = d.title_id
    LEFT JOIN organizations o ON o.id = coalesce(u.organization_id, t.holder_org_id)
    LEFT JOIN v_title_province v ON v.title_id = d.title_id
    LEFT JOIN admin_areas a ON a.code = v.province_code
    LEFT JOIN users w ON w.id = d.decided_by
    LEFT JOIN LATERAL (
        SELECT count(*) AS line_count,
               count(*) FILTER (WHERE l.violations <> '[]'::jsonb) AS flagged_count,
               count(*) FILTER (WHERE r.status IN
                   ('abattu', 'transporte', 'receptionne', 'transforme')
                   AND NOT {_REPLACED}) AS felled_count
        FROM declaration_lines l LEFT JOIN tree_registry r ON r.tree_code = l.tree_code
        WHERE l.declaration_id = d.id
    ) n ON TRUE
"""


def title_name(declaration: dict) -> str:
    kind = declaration["permit_type"]
    kind = "Forêt communautaire" if kind == "foret_communautaire" else kind
    return f"{kind} {declaration['permit_number']}"


async def register(status: str | None = None) -> list[dict]:
    """Every declaration: to verify first (oldest first), then the latest filed."""
    rows = await db.fetch_all(
        f"SELECT * FROM ({_SELECT}) r"
        + (" WHERE r.status = $1" if status else "")
        + " ORDER BY r.status <> 'soumise',"
        " CASE WHEN r.status = 'soumise' THEN r.created_at END, r.created_at DESC, r.id DESC",
        *([status] if status else []),
    )
    return [dict(r) for r in rows]


async def verified(declaration_id: int) -> dict | None:
    """A declaration already verified, as an entry of the queue with the result it received."""
    d = await db.fetch_one(
        f"SELECT * FROM ({_SELECT}) r WHERE r.status <> 'soumise' AND r.id = $1", declaration_id
    )
    if d is None:
        return None
    return {
        **{k: d[k] for k in ("id", "org_name", "created_at", "title_id")},
        **{k: d[k] for k in ("province_code", "province_name")},
        **authorities.competence(AUTHORITY),
        "type": "declarations",
        "label": f"Déclaration n° {d['id']} · {title_name(d)}",
        "authority": AUTHORITY,
        "result": {
            "status": d["status"],
            "finished": False,
            "motif": d["decision_motif"],
            "verified_at": d["decided_at"],
            "verified_by": d["decided_by_name"],
        },
    }


async def trees(declaration_id: int) -> list[dict]:
    """The declared trees, where each one stands, and whether the inventory already had it."""
    rows = await db.fetch_all(
        "SELECT l.tree_code, l.species_scientific_name, l.measured_dbh_cm, l.dme_cm,"
        " l.dme_source, l.violations,"
        f" CASE WHEN NOT {_REPLACED} THEN r.status END AS tree_status,"
        " coalesce(r.created_at < (SELECT min(fd.created_at) FROM declaration_lines fl"
        "   JOIN felling_declarations fd ON fd.id = fl.declaration_id"
        "   WHERE fl.tree_code = l.tree_code), FALSE) AS inventoried"
        " FROM declaration_lines l JOIN felling_declarations d ON d.id = l.declaration_id"
        " LEFT JOIN tree_registry r ON r.tree_code = l.tree_code"
        " WHERE l.declaration_id = $1 ORDER BY l.id",
        declaration_id,
    )
    return [dict(r) for r in rows]


async def last_status(tree_code: str) -> str | None:
    row = await db.fetch_one(f"SELECT {last_status_sql('$1')} AS status", tree_code.strip())
    return row["status"] if row else None


async def permit(aac_id: int | None) -> dict | None:
    """The authorization verified for the annual cut block, the latest to end first."""
    if aac_id is None:
        return None
    return await db.fetch_one(
        "SELECT id, authorization_type, reference, valid_to FROM aac_authorizations"
        " WHERE aac_id = $1 AND status = 'delivre'"
        " ORDER BY valid_to DESC NULLS FIRST, id DESC LIMIT 1",
        aac_id,
    )
