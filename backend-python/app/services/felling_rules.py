"""What the texts ask of a tree before it is cut, read from the registry.

No text asks for a declaration: the right to fell comes from the authorization of the
annual cut block (loi 016/01 art. 14, 121 and 124), the trees come from its inventory
(art. 60 and 122). The same rules answer the agent before the cut and point out to the
Ministry the trees felled against them.
"""

from app.core import fr_format
from app.core.dme import MAX_DIAMETER_CM
from app.core.inventory_model import KEPT_DESTINATIONS
from app.core.reserved_species import reserved_species_for
from app.core.species_data import resolve_species
from app.services import compliance, db, dme

KEPT = "Arbre à préserver (tige d'avenir, en réserve ou semencier — art. 122)"

_LABELS = {
    "reserved_species": "Essence mise en réserve (art. 124)",
    "outside_aac": "Arbre hors de l'assiette annuelle de coupe",
    "no_measurement": "Diamètre non mesuré : le minimum d'exploitabilité ne peut pas être vérifié (art. 124)",
    "missing_position": "Position GPS de l'arbre manquante",
}

_SELECT = f"""
    SELECT r.tree_code, r.painted_number, r.species_scientific_name, r.measured_dbh_cm, r.inventory_destination,
           r.felled_at, r.aac_id, r.lodged, r.geom IS NOT NULL AS located,
           EXISTS (SELECT 1 FROM transport_documents x
                    WHERE x.is_export AND x.status <> 'brouillon'
                      AND x.tree_codes ? r.tree_code) AS exported,
           COALESCE(NOT ST_Covers(b.geom, COALESCE(r.stump_geom, r.geom)), FALSE) AS outside_aac,
           b.opened_at AS aac_opened_at, t.status AS title_status,
           {compliance.PROVISIONAL_END_SQL} AS provisional_end,
           b.ufa_id, b.label AS aac_label, b.status AS aac_status, b.closed_at AS aac_closed_at,
           EXISTS (SELECT 1 FROM aac_authorizations a
                    WHERE a.aac_id = r.aac_id AND a.status = 'delivre'
                      AND COALESCE(r.felled_at::date, CURRENT_DATE)
                          BETWEEN COALESCE(a.valid_from, '-infinity') AND COALESCE(a.valid_to, 'infinity')
                  ) AS authorised,
           s.scan_dbh_cm, s.scan_uncertainty_cm, s.scanned_at,
           t.id AS title_id, t.reference AS title_ref, o.id AS org_id, o.name AS org_name
    FROM tree_registry r
    LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
    LEFT JOIN management_units m ON m.id = b.ufa_id
    LEFT JOIN forest_titles t ON t.id = m.title_id
    LEFT JOIN users u ON u.id = r.company_id
    LEFT JOIN organizations o ON o.id = COALESCE(t.holder_org_id, u.organization_id)
    LEFT JOIN LATERAL (
        SELECT x.measured_dbh_cm AS scan_dbh_cm, x.dbh_uncertainty_cm AS scan_uncertainty_cm,
               COALESCE(x.scanned_at, x.created_at) AS scanned_at
        FROM tree_scans x WHERE x.tree_code = r.tree_code AND x.measured_dbh_cm IS NOT NULL
        ORDER BY COALESCE(x.scanned_at, x.created_at) DESC, x.id DESC LIMIT 1
    ) s ON TRUE
"""


def findings(tree: dict, ufa_dme: dict[str, dict] | None) -> list[str]:
    """Codes of what the texts oppose to the cut; also sets the DME used."""
    species, dbh = tree.get("species_scientific_name"), tree.get("measured_dbh_cm")
    tree["dme_cm"], tree["dme_source"] = dme.floor_for(species, ufa_dme)
    out = []
    if tree.get("inventory_destination") in KEPT_DESTINATIONS:
        out.append("kept_tree")
    if reserved_species_for(species) is not None:
        out.append("reserved_species")
    if dbh is None:
        out.append("no_measurement")
    elif tree["dme_cm"] is not None and dbh < tree["dme_cm"] and not tree.get("lodged"):
        out.append("below_dme")
    if tree.get("outside_aac"):
        out.append("outside_aac")
    if not tree.get("located"):
        out.append("missing_position")
    return out


def lodged_exception(tree: dict, refusal: str | None) -> bool:
    """Only the minimum diameter opposes the cut: a lodged tree may be felled (art. 125)."""
    return refusal is not None and tree["findings"] == ["below_dme"] and refusal == reason(tree)


def is_cites(species: str | None) -> bool:
    profile = resolve_species(species)
    return bool(profile is not None and profile.cites_appendix)


def reason(tree: dict) -> str | None:
    """French reason why this tree may not be cut, from its findings."""
    code = next(iter(tree["findings"]), None)
    if code is None:
        return None
    if code == "kept_tree":
        return KEPT
    if code == "below_dme":
        return (
            f"Diamètre de {fr_format.fr_num(tree['measured_dbh_cm'], 1)} cm, sous le minimum"
            f" d'exploitabilité de {fr_format.fr_num(tree['dme_cm'], 1)} cm (art. 124)"
        )
    return _LABELS[code]


def scan_doubt(tree: dict) -> str | None:
    """The latest scan is under the DME while the inventory is not: to measure again, never a refusal."""
    scan, dbh, floor = tree.get("scan_dbh_cm"), tree.get("measured_dbh_cm"), tree.get("dme_cm")
    if scan is None or dbh is None or floor is None or not scan < floor <= dbh:
        return None
    margin = tree.get("scan_uncertainty_cm")
    around = f" (± {fr_format.fr_num(margin, 1)} cm)" if margin else ""
    return (
        f"Le dernier scan donne {fr_format.fr_num(scan, 1)} cm{around}, sous le minimum"
        f" d'exploitabilité de {fr_format.fr_num(floor, 1)} cm (art. 124). L'inventaire indique"
        f" {fr_format.fr_num(dbh, 1)} cm."
    )


def oversize(tree: dict) -> str | None:
    """Above two metres (arrêté 117/2004 art. 4): a warning while its scope is to be confirmed."""
    dbh = tree.get("measured_dbh_cm")
    if dbh is None or dbh <= MAX_DIAMETER_CM:
        return None
    return (
        f"Diamètre de {fr_format.fr_num(dbh, 1)} cm : l'arrêté n° 000117/2004 (art. 4) écarte de"
        " l'exploitation les arbres de plus de 2 m de diamètre. Portée à confirmer par le Ministère."
    )


def warning(tree: dict) -> str | None:
    """What the agent is told without the cut being refused."""
    return " ".join(filter(None, (scan_doubt(tree), oversize(tree)))) or None


async def _checked(where: str, *args) -> list[dict]:
    trees = [dict(r) for r in await db.fetch_all(_SELECT + where, *args)]
    matrices: dict[int | None, dict[str, dict]] = {}
    for tree in trees:
        ufa = tree.get("ufa_id")
        if ufa not in matrices:
            matrices[ufa] = await dme.overrides(ufa)
        tree["findings"] = findings(tree, matrices[ufa])
    return trees


async def stems(codes: list[str]) -> dict[str, dict]:
    rows = await _checked(" WHERE r.tree_code = ANY($1::text[])", codes)
    return {t["tree_code"]: t for t in rows}


async def doubtful() -> list[dict]:
    """Trees that may be cut, or were, whose latest scan is under the minimum diameter."""
    rows = await _checked(
        " WHERE s.scan_dbh_cm < r.measured_dbh_cm ORDER BY s.scanned_at DESC, r.tree_code"
    )
    return [t for t in rows if "kept_tree" not in t["findings"] and scan_doubt(t)]


async def felled() -> list[dict]:
    """Every tree already cut, with what the texts opposed to it."""
    return await _checked(
        " WHERE r.status IN ('abattu', 'transporte', 'receptionne', 'transforme')"
        " ORDER BY r.felled_at DESC NULLS LAST, r.tree_code"
    )
