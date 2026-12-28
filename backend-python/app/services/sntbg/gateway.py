"""The Ministry follows the SNTBG: records received, compared, and what is missing.

Nothing is ever sent: the SNTBG reads or writes through the API, with the key it was given.
"""

import hashlib
import json

from fastapi import HTTPException

from app.config import get_settings
from app.services import db
from app.services.sntbg.modules import BY_CODE, MODULES, Module

UNLAWFUL = "Aucune autorisation de l'AAC valable le jour de l'abattage (art. 14)"
LEGAL_REF = "Arrêté n° 001 du 3 octobre 2023, art. 6, 9 et 10"


def _loads(value) -> dict:
    return json.loads(value) if isinstance(value, str) else dict(value or {})


def _module(code: str) -> Module:
    module = BY_CODE.get(code)
    if module is None:
        raise HTTPException(status_code=404, detail="Module SNTBG inconnu")
    return module


def _fingerprint(payload: dict) -> str:
    text = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(text.encode()).hexdigest()


async def _set_felling_reference(tree_code: str, reference: str) -> None:
    await db.execute(
        "UPDATE custody_events SET sntbg_ref = $2 WHERE sntbg_ref IS NULL AND id ="
        " (SELECT id FROM custody_events WHERE tree_code = $1 AND event = 'abattu'"
        "   ORDER BY id DESC LIMIT 1)",
        tree_code,
        reference,
    )


async def _reconcile(module: str, record: dict) -> tuple[str, str | None]:
    """Compare a received record with ours; nothing of ours is changed but a missing reference.

    The SNTBG does not know our codes: a tree is found by its inventory number in
    its AAC (Guide technique national, 4.4.1).
    """
    code, number, aac = record.get("tree_code"), record.get("painted_number"), record.get("aac")
    if not code and not number:
        return "recu", None
    if not code and not aac:
        return "ecart", f"Arbre n° {number} reçu sans son AAC"
    trees = await db.fetch_all(
        "SELECT r.tree_code, r.species_scientific_name, e.id AS event_id, e.sntbg_ref"
        " FROM tree_registry r LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id"
        " LEFT JOIN LATERAL (SELECT c.id, c.sntbg_ref FROM custody_events c"
        "   WHERE c.tree_code = r.tree_code AND c.event = 'abattu' ORDER BY c.id DESC LIMIT 1) e"
        " ON TRUE WHERE CASE WHEN $1::text IS NOT NULL THEN r.tree_code = $1"
        "   ELSE lower(r.painted_number) = lower(trim($2::text))"
        "     AND lower(coalesce(b.label, r.aac_label)) = lower(trim($3::text)) END LIMIT 2",
        code,
        number,
        aac,
    )
    if not trees:
        return "inconnu", "Arbre absent du registre"
    if len(trees) > 1:
        return "ecart", f"Plusieurs arbres portent le n° {number} dans une AAC de ce nom"
    tree = trees[0]
    species = (record.get("data") or {}).get("species")
    ours = tree["species_scientific_name"]
    if species and ours and str(species).strip().lower() != ours.strip().lower():
        return "ecart", f"Essence différente : {species} au SNTBG, {ours} ici"
    if module == "abattage":
        if tree["event_id"] is None:
            return "ecart", "Abattu au SNTBG, abattage non suivi ici"
        reference = record.get("reference")
        if reference and tree["sntbg_ref"] and tree["sntbg_ref"] != reference:
            return "ecart", "Référence SNTBG différente de celle saisie ici"
        if reference:
            await _set_felling_reference(tree["tree_code"], reference)
    return "rapproche", None


async def receive(module_code: str, records: list[dict]) -> dict[str, int]:
    """Records pushed by the SNTBG; the same key received twice replaces the first."""
    module = _module(module_code)
    results: dict[str, int] = {}
    for record in records:
        status, message = await _reconcile(module.code, record)
        await db.execute(
            """
            INSERT INTO sntbg_exchanges
                (direction, module, record_key, payload, fingerprint, status, sntbg_ref, message)
            VALUES ('entrant', $1, $2, $3::jsonb, $4, $5, $6, $7)
            ON CONFLICT (direction, module, record_key) DO UPDATE
            SET payload = EXCLUDED.payload, fingerprint = EXCLUDED.fingerprint,
                status = EXCLUDED.status, sntbg_ref = EXCLUDED.sntbg_ref,
                message = EXCLUDED.message, updated_at = now()
            """,
            module.code,
            record["key"],
            json.dumps(record, ensure_ascii=False),
            _fingerprint(record),
            status,
            record.get("reference"),
            message,
        )
        results[status] = results.get(status, 0) + 1
    return results


def _unlawful(module: Module) -> str:
    return "q.unlawful" if module.checked else "FALSE"


async def overview() -> dict:
    """Each module: records followed, without their SNTBG reference, against the rule, and gaps."""
    rows = await db.fetch_all(
        "SELECT module, status, count(*) AS n, max(updated_at) AS last_at"
        " FROM sntbg_exchanges WHERE direction = 'entrant' GROUP BY 1, 2"
    )
    modules = []
    for m in MODULES:
        followed = with_ref = unlawful = 0
        if m.query is not None:
            count = await db.fetch_one(
                "SELECT count(*) AS n, count(q.sntbg_ref) AS with_ref,"
                f" count(*) FILTER (WHERE {_unlawful(m)}) AS unlawful FROM ({m.query}) q"
            )
            followed, with_ref, unlawful = count["n"], count["with_ref"], count["unlawful"]
        lots = None
        if m.lots is not None:
            lots = dict(
                await db.fetch_one(
                    "SELECT count(*) AS n, coalesce(sum(volume_m3), 0) AS volume_m3"
                    f" FROM mill_outputs WHERE {m.lots}"
                )
            )
        got = {"recu": 0, "rapproche": 0, "ecart": 0, "inconnu": 0}
        own = [r for r in rows if r["module"] == m.code]
        for r in own:
            got[r["status"]] += r["n"]
        modules.append(
            {
                "code": m.code,
                "label": m.label,
                "content": m.content,
                "rule": m.rule,
                "legal_ref": m.legal_ref,
                "followed": followed,
                "at_sntbg": with_ref if m.referenced else got["recu"] + got["rapproche"],
                "without_ref": followed - with_ref if m.referenced else 0,
                "referenced": m.referenced,
                "sntbg_only": m.query is None,
                "unlawful": unlawful,
                "lots": lots,
                "gaps": got["ecart"] + got["inconnu"],
                "last_at": max((r["last_at"] for r in own), default=None),
            }
        )
    return {
        "connected": bool(get_settings().sntbg_inbound_key),
        "legal_ref": LEGAL_REF,
        "modules": modules,
    }


async def records(module_code: str, limit: int = 50) -> list[dict]:
    """What the Ministry must look at first: gaps, then records without their reference."""
    module = _module(module_code)
    received = await db.fetch_all(
        "SELECT record_key, payload, status, sntbg_ref, message FROM sntbg_exchanges"
        " WHERE direction = 'entrant' AND module = $1"
        " ORDER BY status IN ('ecart', 'inconnu') DESC, updated_at DESC, id DESC LIMIT $2",
        module.code,
        limit,
    )
    out = [dict(r) | {"source": "sntbg", "payload": _loads(r["payload"])} for r in received]
    if module.query is not None:
        followed = await db.fetch_all(
            f"SELECT q.key, q.sntbg_ref, q.payload, {_unlawful(module)} AS unlawful"
            f" FROM ({module.query}) q"
            " ORDER BY 4 DESC, q.sntbg_ref IS NULL DESC, q.key LIMIT $1",
            limit,
        )
        for r in followed:
            status = "suivi"
            if module.referenced:
                status = "reference" if r["sntbg_ref"] else "sans_reference"
            if r["unlawful"]:
                status = "sans_autorisation"
            out.append(
                {
                    "source": "foresterie",
                    "record_key": r["key"],
                    "payload": _loads(r["payload"]),
                    "status": status,
                    "sntbg_ref": r["sntbg_ref"],
                    "message": UNLAWFUL if r["unlawful"] else None,
                }
            )
    return out


async def exposed(module_code: str, after: str, limit: int) -> dict:
    """The records of a module the SNTBG may read, page by page (``next`` goes back in ``after``)."""
    module = _module(module_code)
    if module.query is None:
        return {"module": module.code, "records": [], "next": None}
    rows = await db.fetch_all(
        f"SELECT q.key, q.sntbg_ref, q.payload FROM ({module.query}) q"
        " WHERE q.key > $1 ORDER BY q.key LIMIT $2",
        after,
        limit,
    )
    return {
        "module": module.code,
        "records": [
            {"key": r["key"], "reference": r["sntbg_ref"], "data": _loads(r["payload"])}
            for r in rows
        ],
        "next": rows[-1]["key"] if len(rows) == limit else None,
    }
