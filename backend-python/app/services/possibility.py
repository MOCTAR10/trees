"""Volume cut in an annual cut block beside its possibility (décret 689/2004 art. 59 to 66).

The volumes are estimated from the diameter: a gap is pointed out « à vérifier », never a fault.
"""

from app.core.log_volume import merchantable_volume_m3
from app.services import db

#: Gap above which the texts ask for an explanation (décret 689/2004 art. 65 and 66).
TOLERANCE_PCT = 20

_SQL = """
    SELECT b.id AS aac_id, b.label, b.campaign_year, b.status, b.possibility_m3,
           t.id AS title_id, t.reference AS title_ref, t.holder_org_id AS org_id, o.name AS org_name,
           r.species_scientific_name, r.measured_dbh_cm, count(*) AS stems, max(r.felled_at) AS last_at,
           count(*) FILTER (WHERE r.felled_at >= $2::date AND r.felled_at < $3::date) AS in_period
    FROM annual_cut_blocks b
    JOIN management_units u ON u.id = b.ufa_id
    JOIN forest_titles t ON t.id = u.title_id
    LEFT JOIN organizations o ON o.id = t.holder_org_id
    JOIN tree_registry r ON r.aac_id = b.id
     AND r.status IN ('abattu', 'transporte', 'receptionne', 'transforme')
    WHERE $1::int IS NULL OR t.holder_org_id = $1
    GROUP BY b.id, t.id, o.name, r.species_scientific_name, r.measured_dbh_cm
"""


async def by_aac(org_id: int | None = None, start=None, end=None) -> list[dict]:
    """Each AAC already cut: trees and volume of the period, total so far, gap to the possibility."""
    blocks: dict[int, dict] = {}
    for r in await db.fetch_all(_SQL, org_id, start, end):
        block = blocks.setdefault(
            r["aac_id"],
            {
                **{
                    k: r[k]
                    for k in (
                        "aac_id",
                        "label",
                        "campaign_year",
                        "status",
                        "possibility_m3",
                        "title_id",
                        "title_ref",
                        "org_id",
                        "org_name",
                    )
                },
                "stems": 0,
                "volume_m3": 0.0,
                "total_stems": 0,
                "total_m3": 0.0,
                "last_at": None,
            },
        )
        each = merchantable_volume_m3(r["measured_dbh_cm"], r["species_scientific_name"])
        block["stems"] += r["in_period"]
        block["volume_m3"] += each * r["in_period"]
        block["total_stems"] += r["stems"]
        block["total_m3"] += each * r["stems"]
        if r["last_at"] and (block["last_at"] is None or r["last_at"] > block["last_at"]):
            block["last_at"] = r["last_at"]
    out = []
    for block in blocks.values():
        possibility = block["possibility_m3"]
        gap = (block["total_m3"] / possibility - 1) * 100 if possibility else None
        out.append(
            {
                **block,
                "volume_m3": round(block["volume_m3"], 3),
                "total_m3": round(block["total_m3"], 3),
                "gap_pct": round(gap, 1) if gap is not None else None,
                "to_check": gap is not None and gap > TOLERANCE_PCT,
            }
        )
    return sorted(out, key=lambda b: (-(b["campaign_year"] or 0), b["label"]))
