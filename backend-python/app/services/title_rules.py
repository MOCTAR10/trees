"""Areas and sizes the texts fix for a title, and what each type of title goes through.

Areas: loi 016/01 art. 95, 97 and 100; annual cut block under a provisional convention:
décret 689/2004 art. 28. They warn: the Ministry concludes.
"""

from datetime import date

from fastapi import HTTPException

from app.core import fr_format
from app.services import db

CFAD_MIN_HA, CFAD_MAX_HA = 50_000, 200_000
CFAD_HOLDER_MAX_HA = 600_000
PFA_MAX_HA, PFA_IN_CFAD_MAX_HA = 50_000, 15_000
PGG_MAX_TREES = 50
PROVISIONAL_AAC_SHARE = 30

#: An exploration authorization lasts twelve months at most (art. 107).
EXPLORATION_MAX_MONTHS = 12

#: Steps open from each status. A CFAD goes through the exploration and the conventions
#: (art. 106 to 110); a PFA is granted by arrêté (art. 112) and a PGG by a permit (art. 114);
#: a community forest follows its management convention.
_END = {"rejete", "retire"}
_GRANTED_AT_ONCE = {
    "demande": {"actif", "rejete"},
    "exploration": {"actif"} | _END,
    "provisoire": {"actif"} | _END,
    "actif": {"retire"},
}
TRANSITIONS: dict[str, dict[str, set[str]]] = {
    "CFAD": {
        "demande": {"exploration", "rejete"},
        "exploration": _END,
        "provisoire": _END,
        "actif": {"retire"},
    },
    "PFA": _GRANTED_AT_ONCE,
    "PGG": _GRANTED_AT_ONCE,
    "FC": {
        "demande": {"rejete"},
        "exploration": _END,
        "provisoire": _END,
        "actif": {"retire"},
    },
}

#: Status a title may be recorded in by the Ministry.
REGISTRABLE = {
    "CFAD": ("demande", "exploration", "provisoire", "actif"),
    "FC": ("demande", "provisoire", "actif"),
    "PFA": ("demande", "actif"),
    "PGG": ("demande", "actif"),
}

#: Status given by a favourable verification of the request, None when a convention gives it.
GRANTS = {"CFAD": "exploration", "PFA": "actif", "PGG": "actif", "FC": None}

LEGAL_BASIS = {
    "CFAD": "Loi 016/01 art. 97 et 106 à 110",
    "PFA": "Loi 016/01 art. 96, 100 et 112",
    "PGG": "Loi 016/01 art. 95 et 114 · Arrêté 136/MEF du 10 octobre 2011",
    "FC": "Loi 016/01 art. 156 à 162 · Arrêté 0004/2020",
}

#: Titles reserved to nationals, with the article.
NATIONALS_ONLY = {"PFA": "loi 016/01 art. 96 et 99", "PGG": "loi 016/01 art. 95"}
PGG_HOLDER = (
    "Un PGG est délivré aux seules personnes physiques de nationalité gabonaise"
    " (arrêté 136/MEF du 10 octobre 2011 art. 3) : vérifiez l'identité du titulaire"
)


def after_months(start: date, months: int) -> date:
    index = start.month - 1 + months
    year, month = start.year + index // 12, index % 12 + 1
    for day in (start.day, 30, 29, 28):
        try:
            return date(year, month, day)
        except ValueError:
            continue
    raise ValueError(start)


def _ha(value: float) -> str:
    return f"{fr_format.fr_num(value)} ha"


def area_findings(title: dict) -> list[str]:
    """What the area (or the number of trees) of a title opposes to the texts."""
    kind, area = title.get("title_type"), title.get("surface_ha")
    out = []
    if kind == "CFAD" and area is not None and not CFAD_MIN_HA <= area <= CFAD_MAX_HA:
        out.append(f"{_ha(area)} : une CFAD va de 50 000 à 200 000 ha (art. 97)")
    held = title.get("holder_cfad_ha")
    if kind == "CFAD" and held and held > CFAD_HOLDER_MAX_HA:
        out.append(f"{_ha(held)} de CFAD pour ce titulaire : 600 000 ha au plus (art. 97)")
    if kind == "PFA" and area is not None and area > PFA_MAX_HA:
        out.append(f"{_ha(area)} : un PFA ne dépasse pas 50 000 ha (art. 100)")
    elif kind == "PFA" and area is not None and area > PFA_IN_CFAD_MAX_HA:
        out.append(f"{_ha(area)} : 15 000 ha au plus si le PFA est intégré à une CFAD (art. 100)")
    trees = title.get("trees") or 0
    if kind == "PGG" and trees > PGG_MAX_TREES:
        out.append(f"{trees} arbres à abattre : un PGG en compte 50 au plus (art. 95)")
    return out


def holder_refusal(kind: str, holder: dict) -> str | None:
    """Why this organisation may not hold this type of title."""
    if kind not in (holder.get("allowed_title_types") or []):
        profile = holder.get("profile_label")
        return (
            f"Un titre {kind} n'est pas permis pour "
            + (f"le profil « {profile} »" if profile else "une organisation sans profil")
            + f" ({LEGAL_BASIS[kind]}). Si l'activité est autre, le Ministère corrige d'abord"
            " le profil de l'organisation"
        )
    if kind in NATIONALS_ONLY and holder.get("is_national") is False:
        return (
            f"Un {kind} est réservé aux nationaux ({NATIONALS_ONLY[kind]}) :"
            f" {holder['name']} est enregistrée comme non nationale"
        )
    return None


def holder_findings(kind: str, holder: dict) -> list[str]:
    """What the Ministry still has to verify about the holder."""
    out = []
    if kind in NATIONALS_ONLY and holder.get("is_national") is None:
        out.append(
            f"Nationalité du titulaire non renseignée : un {kind} est réservé aux nationaux"
            f" ({NATIONALS_ONLY[kind]})"
        )
    if kind == "PGG":
        out.append(PGG_HOLDER)
    return out


async def holder(org_id: int | None) -> dict | None:
    row = await db.fetch_one(
        "SELECT o.id, o.name, o.is_national, p.label AS profile_label, p.allowed_title_types"
        " FROM organizations o LEFT JOIN org_profiles p ON p.code = o.profile_code"
        " WHERE o.id = $1",
        org_id,
    )
    return dict(row) if row else None


async def check_holder(org_id: int | None, kind: str) -> None:
    """409 when the texts do not let this organisation hold this type of title."""
    who = await holder(org_id)
    refusal = holder_refusal(kind, who) if who else None
    if refusal:
        raise HTTPException(status_code=409, detail=refusal)


def aac_finding(title_status: str, title_ha: float | None, aac_ha: float | None) -> str | None:
    """Under a provisional convention an AAC covers 1/30 of the concession at most."""
    if title_status != "provisoire" or not title_ha or not aac_ha:
        return None
    limit = title_ha / PROVISIONAL_AAC_SHARE
    if aac_ha <= limit:
        return None
    return (
        f"AAC de {_ha(aac_ha)} : {_ha(limit)} au plus sous convention provisoire,"
        " soit 1/30 de la concession (décret 689/2004 art. 28)"
    )


TITLE_SQL = """
    SELECT t.id, t.title_type, t.reference, t.status, t.surface_ha, t.created_at,
           t.holder_org_id AS org_id, o.name AS org_name,
           CASE WHEN t.title_type = 'CFAD' THEN (
               SELECT sum(x.surface_ha) FROM forest_titles x
                WHERE x.holder_org_id = t.holder_org_id AND x.title_type = 'CFAD'
                  AND (x.id = t.id OR x.status IN ('provisoire', 'actif'))) END AS holder_cfad_ha,
           CASE WHEN t.title_type = 'PGG' THEN (
               SELECT count(*) FROM tree_registry r
                 JOIN annual_cut_blocks b ON b.id = r.aac_id
                 JOIN management_units u ON u.id = b.ufa_id
                WHERE u.title_id = t.id
                  AND COALESCE(r.inventory_destination, 'abattre') = 'abattre') END AS trees
    FROM forest_titles t LEFT JOIN organizations o ON o.id = t.holder_org_id
"""


async def irregular_titles() -> list[dict]:
    """Titles in force outside the limits of the texts, with the reasons."""
    rows = await db.fetch_all(
        f"{TITLE_SQL} WHERE t.status IN ('exploration', 'provisoire', 'actif')"
    )
    found = [{**dict(r), "findings": area_findings(dict(r))} for r in rows]
    return [t for t in found if t["findings"]]


async def irregular_aacs() -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT b.id, b.label, b.surface_ha, b.created_at, t.id AS title_id, t.reference AS title_ref,
               t.status AS title_status, t.surface_ha AS title_ha,
               t.holder_org_id AS org_id, o.name AS org_name
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        LEFT JOIN organizations o ON o.id = t.holder_org_id
        WHERE t.status = 'provisoire' AND b.status <> 'ferme'
        """
    )
    found = [
        {**dict(r), "finding": aac_finding(r["title_status"], r["title_ha"], r["surface_ha"])}
        for r in rows
    ]
    return [a for a in found if a["finding"]]
