"""Chain of custody of a log: who holds it, what may happen next, its history.

Status chain (loi 016/01): an inventoried tree is cut under the authorization of its annual
cut block (``abattu``, art. 14, 121 and 124), moves only with an official transport document
(``transporte`` then ``receptionne``, art. 135), then ``transforme`` by the organization that
received it.
"""

from datetime import date

from app.core.inventory_model import KEPT_DESTINATIONS
from app.services import compliance, db, felling_rules

CHAIN = ("inventorie", "abattu", "transporte", "receptionne", "transforme")

#: Statuses of a log already cut.
FELLED = frozenset(CHAIN[CHAIN.index("abattu") :])

EVENT_REQUIRES: dict[str, tuple[str, ...]] = {
    "abattu": ("inventorie",),
    "transforme": ("receptionne",),
}

STATUS_LABELS: dict[str, str] = {
    "inventorie": "Inventorié",
    "abattu": "Abattu",
    "transporte": "En transport",
    "receptionne": "Réceptionné",
    "transforme": "Transformé",
}

_REFUSALS: dict[str, str] = {
    "abattu": "Arbre déjà abattu.",
    "transforme": "Transformation refusée : la grume doit d'abord être réceptionnée"
    " à l'usine avec son bordereau.",
}

_ROUTED = {
    "transporte": "Le transport s'enregistre en émettant un bordereau de roulage"
    " (art. 135), pas grume par grume.",
    "receptionne": "La réception s'enregistre sur le bordereau, par l'organisation destinataire.",
}


def refusal(event: str, status: str) -> str | None:
    """French reason why ``event`` cannot apply to a log at ``status``, or None."""
    if event in _ROUTED:
        return _ROUTED[event]
    required = EVENT_REQUIRES.get(event)
    if required is None or status in required:
        return None
    return f"{_REFUSALS[event]} Statut actuel : {STATUS_LABELS.get(status, status)}."


async def felling_refusal(
    tree: dict, before_cut: bool = True, on: date | None = None
) -> str | None:
    """French reason why this tree may not be cut now, or None.

    ``before_cut`` also reads the tree itself (diameter, species, position). Once the tree
    is on the ground its felling is recorded all the same, and the Ministry sees the anomaly.
    ``on`` is the day of the cut: a record kept without network is judged on that day.
    """
    if tree.get("inventory_destination") in KEPT_DESTINATIONS:
        return felling_rules.KEPT
    reason = refusal("abattu", tree["status"])
    if reason is not None:
        return reason
    gate = await compliance.authorization_gate(tree.get("aac_id"), tree.get("custodian_org_id"), on)
    if gate is not None:
        return compliance.GATE_LABELS.get(gate, gate)
    if not before_cut:
        return None
    stem = (await felling_rules.stems([tree["tree_code"]])).get(tree["tree_code"])
    return felling_rules.reason(stem) if stem else None


async def add_refusals(trees: list[dict]) -> None:
    """The same answer for a whole list: agents keep it on the phone for the forest."""
    stems = await felling_rules.stems([t["tree_code"] for t in trees])
    gates: dict[tuple, str | None] = {}
    for tree in trees:
        key = (tree.get("aac_id"), tree.get("custodian_org_id"))
        if key not in gates:
            gate = await compliance.authorization_gate(*key)
            gates[key] = gate and compliance.GATE_LABELS.get(gate, gate)
        stem = stems.get(tree["tree_code"])
        kept = tree.get("inventory_destination") in KEPT_DESTINATIONS
        tree["felling_refusal"] = (
            felling_rules.KEPT if kept else gates[key] or (stem and felling_rules.reason(stem))
        )
        tree["lodged_allowed"] = bool(
            stem and felling_rules.lodged_exception(stem, tree["felling_refusal"])
        )
        tree["scan_dbh_cm"] = stem.get("scan_dbh_cm") if stem else None
        tree["felling_warning"] = (
            felling_rules.warning(stem) if stem and tree["felling_refusal"] is None else None
        )


def holds(user: dict, tree: dict) -> bool:
    """The caller's organization currently holds the log (legacy owner as fallback)."""
    org_id = user.get("organization_id")
    if tree.get("custodian_org_id") is not None:
        return org_id is not None and tree["custodian_org_id"] == org_id
    owner = user.get("company_id")
    if owner is None and user.get("role") == "company":
        owner = user["id"]
    return owner is not None and tree.get("company_id") == owner


def next_event(tree: dict) -> str | None:
    status = tree.get("status")
    return next((e for e, req in EVENT_REQUIRES.items() if status in req), None)


async def acting_user(user: dict) -> dict:
    """The caller with its organization, resolved through the employer for field agents."""
    if user.get("organization_id") is not None or user.get("company_id") is None:
        return user
    row = await db.fetch_one("SELECT organization_id FROM users WHERE id = $1", user["company_id"])
    org_id = row["organization_id"] if row is not None else None
    return {**user, "organization_id": org_id}


async def lookup(code: str, user: dict) -> dict | None:
    """A log with its holder, history, open transport document and next action."""
    user = await acting_user(user)
    tree = await db.fetch_one(
        """
        SELECT r.tree_code, r.painted_number, r.status, r.species_scientific_name, r.measured_dbh_cm,
               r.marking_type, r.hammer_mark, r.felled_at,
               r.company_id, r.custodian_org_id, r.aac_id, r.inventory_destination,
               COALESCE(r.aac_label, (SELECT b.label FROM annual_cut_blocks b WHERE b.id = r.aac_id)) AS aac_label,
               ST_Y(r.geom) AS latitude, ST_X(r.geom) AS longitude,
               o.name AS custodian_name
        FROM tree_registry r
        LEFT JOIN organizations o ON o.id = r.custodian_org_id
        WHERE r.tree_code = $1
        """,
        code,
    )
    if tree is None:
        return None
    out = dict(tree)
    events = await db.fetch_all(
        """
        SELECT e.event, COALESCE(e.happened_at, e.created_at) AS created_at, e.note, e.sntbg_ref, e.transport_document_id,
               COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''),
                        u.display_name, u.email) AS actor,
               ST_Y(e.geom) AS latitude, ST_X(e.geom) AS longitude,
               round(ST_Distance(e.geom::geography, r.geom::geography)) AS distance_m,
               (SELECT f.id FROM proof_files f
                 WHERE f.record_type = 'tree_photo' AND f.record_id = e.id) AS photo_id
        FROM custody_events e
        LEFT JOIN tree_registry r ON r.tree_code = e.tree_code
        LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.tree_code = $1
        ORDER BY COALESCE(e.happened_at, e.created_at), e.id
        """,
        code,
    )
    doc = await db.fetch_one(
        """
        SELECT d.id, d.reference, d.doc_type, d.status, d.org_id, d.destination_org_id,
               dst.name AS destination_name, d.to_label
        FROM transport_documents d
        LEFT JOIN organizations dst ON dst.id = d.destination_org_id
        WHERE d.tree_codes ? $1 AND d.status IN ('brouillon', 'emis')
        ORDER BY d.id DESC LIMIT 1
        """,
        code,
    )
    is_holder = user.get("role") != "admin" and holds(user, out)
    nxt = next_event(out) if is_holder else None
    out["status_label"] = STATUS_LABELS.get(out["status"], out["status"])
    out["history"] = [dict(e) for e in events]
    out["sntbg_ref"] = next(
        (e.get("sntbg_ref") for e in reversed(out["history"]) if e["event"] == "abattu"), None
    )
    out["transport"] = dict(doc) if doc is not None else None
    out["is_holder"] = is_holder
    out["next_event"] = nxt
    out["felling_refusal"] = (
        await felling_refusal(out) if is_holder and out["status"] not in FELLED else None
    )
    out["felling_warning"] = out["scan_dbh_cm"] = None
    out["lodged_allowed"] = False
    if nxt == "abattu":
        stem = (await felling_rules.stems([code])).get(code)
        if stem and out["felling_refusal"] is not None:
            out["lodged_allowed"] = felling_rules.lodged_exception(stem, out["felling_refusal"])
        elif stem:
            out["felling_warning"] = felling_rules.warning(stem)
            out["scan_dbh_cm"] = stem.get("scan_dbh_cm")
    can_receive = (
        doc is not None
        and doc["status"] == "emis"
        and user.get("organization_id") is not None
        and user.get("organization_id") == (doc["destination_org_id"] or doc["org_id"])
    )
    out["can_receive"] = bool(can_receive)
    return out


async def nearby(
    user: dict,
    latitude: float | None,
    longitude: float | None,
    query: str | None,
    status: str | None,
    limit: int,
) -> list[dict]:
    """Trees around a point, or matching a tree number or an SNTBG reference.

    The position proposes, the number marked on the trunk decides (marking: loi 016/01 art. 122).
    """
    user = await acting_user(user)
    owner = user.get("company_id")
    if owner is None and user.get("role") == "company":
        owner = user["id"]
    located = latitude is not None and longitude is not None
    point = "ST_SetSRID(ST_MakePoint($2::float8, $1::float8), 4326)"
    wanted = (query or "").strip()
    rows = await db.fetch_all(
        f"""
        SELECT r.tree_code, r.painted_number, r.species_scientific_name, r.measured_dbh_cm,
               r.status, COALESCE(b.label, r.aac_label) AS aac_label, r.aac_id,
               o.name AS org_name, ST_Y(r.geom) AS latitude, ST_X(r.geom) AS longitude,
               round(ST_Distance(r.geom::geography, {point}::geography)) AS distance_m
        FROM tree_registry r
        LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
        LEFT JOIN organizations o ON o.id = r.custodian_org_id
        WHERE ($3::text = '' OR starts_with(upper(r.painted_number), upper($3))
               OR strpos(upper(r.tree_code), upper($3)) > 0
               OR EXISTS (SELECT 1 FROM custody_events e
                           WHERE e.tree_code = r.tree_code AND e.sntbg_ref = $3))
          AND ($4::text IS NULL OR r.status = $4)
          AND ($5::boolean OR r.custodian_org_id = $6
               OR (r.custodian_org_id IS NULL AND r.company_id = $7))
        ORDER BY {"upper(r.painted_number) = upper($3) DESC NULLS LAST, " if wanted else ""}
                 {f"r.geom <-> {point}, " if located else ""}r.id DESC
        LIMIT $8
        """,
        latitude,
        longitude,
        wanted,
        status,
        user.get("role") == "admin",
        user.get("organization_id"),
        owner,
        limit,
    )
    trees = [dict(r) for r in rows]
    if located:
        trees.sort(
            key=lambda r: (
                bool(wanted) and (r["painted_number"] or "").upper() != wanted.upper(),
                float("inf") if r["distance_m"] is None else r["distance_m"],
            )
        )
    return trees
