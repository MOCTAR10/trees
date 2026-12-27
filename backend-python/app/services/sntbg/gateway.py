"""Register of the exchanges with the SNTBG: prepare, send, receive, reconcile."""

import hashlib
import json

from fastapi import HTTPException

from app.config import get_settings
from app.services import db
from app.services.sntbg import connector
from app.services.sntbg.modules import BY_CODE, MODULES, Module

LAYOUT = "foresterie-numerique/1"
BATCH = 100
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


async def prepare() -> dict[str, int]:
    """Line up our records for each module; an unchanged record keeps its state.

    A felling or a transport already recorded in the SNTBG is ``connu``: it is never sent
    again, so nothing is entered twice, and a reference received is never lost.
    """
    lined_up = {}
    for module in MODULES:
        if module.query is None:
            continue
        rows = []
        for r in await db.fetch_all(module.query):
            payload = _loads(r["payload"])
            rows.append(
                {
                    "key": r["key"],
                    "payload": payload,
                    "fingerprint": _fingerprint(payload),
                    "sntbg_ref": r["sntbg_ref"],
                }
            )
        data = json.dumps(rows, ensure_ascii=False)
        async with db.transaction() as conn:
            await conn.execute(
                """
                INSERT INTO sntbg_exchanges AS x
                    (direction, module, record_key, payload, fingerprint, status, sntbg_ref)
                SELECT 'sortant', $1, d.key, d.payload, d.fingerprint,
                       CASE WHEN d.sntbg_ref IS NULL THEN 'pret' ELSE 'connu' END, d.sntbg_ref
                FROM jsonb_to_recordset($2::jsonb)
                     AS d(key text, payload jsonb, fingerprint text, sntbg_ref text)
                ON CONFLICT (direction, module, record_key) DO UPDATE
                SET payload = EXCLUDED.payload, fingerprint = EXCLUDED.fingerprint,
                    status = CASE WHEN x.sntbg_ref IS NULL THEN EXCLUDED.status ELSE 'connu' END,
                    sntbg_ref = coalesce(EXCLUDED.sntbg_ref, x.sntbg_ref),
                    message = CASE WHEN EXCLUDED.sntbg_ref IS NULL AND x.sntbg_ref IS NOT NULL
                                   THEN 'Modifié ici après son enregistrement au SNTBG' END,
                    simulated = FALSE, updated_at = now()
                WHERE x.fingerprint <> EXCLUDED.fingerprint
                   OR (EXCLUDED.sntbg_ref IS NOT NULL
                       AND x.sntbg_ref IS DISTINCT FROM EXCLUDED.sntbg_ref)
                """,
                module.code,
                data,
            )
            await conn.execute(
                "DELETE FROM sntbg_exchanges WHERE direction = 'sortant' AND module = $1"
                " AND (simulated OR status IN ('pret', 'connu', 'refuse'))"
                " AND NOT record_key = ANY($2::text[])",
                module.code,
                [r["key"] for r in rows],
            )
        lined_up[module.code] = len(rows)
    return lined_up


async def send(simulate: bool) -> dict:
    """Send what is ready, or play the exchange when no access is configured."""
    live = connector.live()
    if simulate and live is not None:
        raise HTTPException(status_code=409, detail="Passerelle connectée : pas de simulation")
    if not simulate and live is None:
        raise HTTPException(
            status_code=409,
            detail="Passerelle non connectée : l'accès au SNTBG n'est pas configuré",
        )
    link = connector.Simulator() if simulate else live
    rows = await db.fetch_all(
        "SELECT id, module, record_key, payload FROM sntbg_exchanges"
        " WHERE direction = 'sortant' AND (status = 'pret' OR (simulated AND NOT $1::boolean))"
        " ORDER BY id LIMIT $2",
        simulate,
        BATCH,
    )
    sent = refused = 0
    stopped = None
    for r in rows:
        try:
            reference = await link.push(r["module"], r["record_key"], _loads(r["payload"]))
        except connector.Refused as err:
            refused += 1
            await _mark(r["id"], "refuse", False, None, str(err))
            continue
        except connector.Unreachable as err:
            stopped = f"SNTBG injoignable ({err})"
            break
        sent += 1
        await _mark(r["id"], "envoye", link.simulated, reference, None)
        if r["module"] == "abattage" and reference and not link.simulated:
            await _set_felling_reference(r["record_key"], reference)
    left = await db.fetch_one(
        "SELECT count(*) AS n FROM sntbg_exchanges WHERE direction = 'sortant' AND status = 'pret'"
    )
    return {
        "simulated": simulate,
        "sent": sent,
        "refused": refused,
        "remaining": left["n"],
        "stopped": stopped,
    }


async def _mark(
    exchange_id: int, status: str, simulated: bool, reference: str | None, message: str | None
) -> None:
    await db.execute(
        "UPDATE sntbg_exchanges SET status = $2, simulated = $3, sntbg_ref = $4, message = $5,"
        " updated_at = now() WHERE id = $1",
        exchange_id,
        status,
        simulated,
        reference,
        message,
    )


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

    The SNTBG does not know our codes: a tree is found by the number painted on its trunk in
    its AAC (loi 016/01, art. 122).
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
        return "inconnu", "Arbre absent de notre registre"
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


async def overview() -> dict:
    rows = await db.fetch_all(
        "SELECT module, direction, status, simulated, count(*) AS n, max(updated_at) AS last_at"
        " FROM sntbg_exchanges GROUP BY 1, 2, 3, 4"
    )
    modules = []
    for m in MODULES:
        own = [r for r in rows if r["module"] == m.code]
        out = {"pret": 0, "connu": 0, "envoye": 0, "simule": 0, "refuse": 0}
        got = {"recu": 0, "rapproche": 0, "ecart": 0, "inconnu": 0}
        for r in own:
            if r["direction"] == "sortant":
                out["simule" if r["simulated"] else r["status"]] += r["n"]
            else:
                got[r["status"]] += r["n"]
        modules.append(
            {
                "code": m.code,
                "label": m.label,
                "content": m.content,
                "sends": m.query is not None,
                "outgoing": out,
                "incoming": got,
                "last_at": max((r["last_at"] for r in own), default=None),
            }
        )
    return {
        "connected": connector.live() is not None,
        "inbound_ready": bool(get_settings().sntbg_inbound_key),
        "layout": LAYOUT,
        "legal_ref": LEGAL_REF,
        "modules": modules,
    }


async def records(module_code: str, limit: int = 50) -> list[dict]:
    module = _module(module_code)
    rows = await db.fetch_all(
        "SELECT id, direction, record_key, payload, status, simulated, sntbg_ref, message,"
        " updated_at FROM sntbg_exchanges WHERE module = $1"
        " ORDER BY status IN ('refuse', 'ecart', 'inconnu') DESC, updated_at DESC, id DESC LIMIT $2",
        module.code,
        limit,
    )
    return [dict(r) | {"payload": _loads(r["payload"])} for r in rows]
