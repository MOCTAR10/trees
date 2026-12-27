"""Minimum exploitable diameters (DME, loi 016/01 art. 124) applied to a UFA.

* ``ufa``            — the value the Ministry recorded for this UFA (``ufa_dme``)
* ``administrative`` — the national value (arrêté 117/2004, ``app.core.dme``)
* ``unknown``        — the name is not recognised as a tree, the check is skipped

The DME of a UFA may be raised above the administrative one, and lowered only when the
management plan proves a recovery close to 100 % (décret 689/2004 art. 38).
"""

from __future__ import annotations

from app.core.dme import OFFICIAL_DME_CM, TRADE_NAMES, dme_for, species_key
from app.services import db

UFA = "ufa"
ADMINISTRATIVE = "administrative"
UNKNOWN = "unknown"


async def ufa_of_aac(aac_id: int | None) -> int | None:
    """Owning UFA of an annual cut block, or None when unknown/absent."""
    if aac_id is None:
        return None
    row = await db.fetch_one(
        "SELECT ufa_id FROM annual_cut_blocks WHERE id = $1",
        aac_id,
    )
    return row["ufa_id"] if row is not None else None


async def overrides(ufa_id: int | None) -> dict[str, dict]:
    """Official entries registered for a UFA, keyed by scientific name."""
    if ufa_id is None:
        return {}
    rows = await db.fetch_all(
        "SELECT species_scientific_name, dme_cm, source FROM ufa_dme WHERE ufa_id = $1",
        ufa_id,
    )
    return {
        r["species_scientific_name"]: {"dme_cm": float(r["dme_cm"]), "source": r["source"]}
        for r in rows
    }


def floor_for(name: str | None, ufa_dme: dict[str, dict] | None) -> tuple[float | None, str | None]:
    """DME of a stem: the value of its UFA, else the administrative one."""
    dme_cm, source = dme_for(name)
    override = (ufa_dme or {}).get(species_key(name) or "")
    if override is not None:
        return float(override["dme_cm"]), override.get("source") or "DME de l'UFA"
    return dme_cm, source


def _entry(species: str, override: dict | None) -> dict:
    administrative, source = dme_for(species)
    cm = override["dme_cm"] if override else administrative
    return {
        "species_scientific_name": species,
        "trade_name": TRADE_NAMES.get(species),
        "dme_cm": cm,
        "source": override["source"] if override else source,
        "origin": UFA if override else ADMINISTRATIVE,
        "administrative_cm": administrative,
        "below_administrative": administrative is not None and cm < administrative,
    }


async def effective_for_ufa(ufa_id: int) -> list[dict]:
    """The arrêté's list, with the values recorded for this UFA in their place."""
    registered = await overrides(ufa_id)
    names = {**dict.fromkeys(OFFICIAL_DME_CM), **dict.fromkeys(registered)}
    entries = [_entry(species, registered.get(species)) for species in names]
    entries.sort(
        key=lambda e: (e["origin"] != UFA, e["trade_name"] or e["species_scientific_name"])
    )
    return entries


def unjustified(entries: list[dict]) -> list[str]:
    """Species lowered under the administrative DME without a source (décret 689/2004 art. 38)."""
    return [
        f"{e['species_scientific_name']} ({floor:g} cm)"
        for e in entries
        if (floor := dme_for(e["species_scientific_name"])[0]) is not None
        and e["dme_cm"] < floor
        and not (e.get("source") or "").strip()
    ]


async def upsert(ufa_id: int, entries: list[dict], user_id: int | None) -> None:
    """Insert or update official DME entries for a UFA (Ministry only)."""
    for entry in entries:
        name = str(entry["species_scientific_name"]).strip()
        await db.execute(
            "INSERT INTO ufa_dme"
            " (ufa_id, species_scientific_name, dme_cm, source, decided_by, decided_at)"
            " VALUES ($1, $2, $3, $4, $5, now())"
            " ON CONFLICT (ufa_id, species_scientific_name) DO UPDATE SET"
            "   dme_cm = EXCLUDED.dme_cm, source = EXCLUDED.source,"
            "   decided_by = EXCLUDED.decided_by, decided_at = now()",
            ufa_id,
            species_key(name) or name,
            float(entry["dme_cm"]),
            entry.get("source"),
            user_id,
        )


async def remove_override(ufa_id: int, name: str) -> None:
    """Drop a UFA-specific entry so the administrative DME applies again."""
    await db.execute(
        "DELETE FROM ufa_dme WHERE ufa_id = $1 AND species_scientific_name = $2",
        ufa_id,
        species_key(name) or name,
    )
