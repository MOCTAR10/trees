"""The nine modules of the SNTBG (arrêté 001/2023 art. 6): the rule and the records followed.

Field names are ours: the SNTBG has not published its own. A tree always travels with the
inventory number (Guide technique national, 4.4.1) and its AAC: ``tree_code`` is only ours.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Module:
    code: str
    label: str
    content: str
    #: What the texts require, and where.
    rule: str
    legal_ref: str
    #: SQL giving ``key``, ``payload`` and ``sntbg_ref``; None: the data only exists in the SNTBG.
    query: str | None = None
    #: The record must carry its SNTBG reference.
    referenced: bool = False
    #: The query also gives ``unlawful``: the record breaks the rule of the module.
    checked: bool = False
    #: Lots of our register a record received will be compared with (``mill_outputs`` filter).
    lots: str | None = None


_PLACE = """
    LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
    LEFT JOIN management_units u ON u.id = b.ufa_id
    LEFT JOIN forest_titles t ON t.id = u.title_id
    LEFT JOIN organizations o ON o.id = t.holder_org_id
"""
_PLACE_FIELDS = "'operator', o.name, 'title', t.reference, 'ufa', u.label, 'aac', b.label"


def _trees(codes: str) -> str:
    """The logs of a lot or a slip, by the number of each tree and its AAC."""
    return f"""(SELECT jsonb_agg(jsonb_build_object('painted_number', x.painted_number,
                 'aac', coalesce(xb.label, x.aac_label), 'species', x.species_scientific_name)
                 ORDER BY x.tree_code)
               FROM tree_registry x LEFT JOIN annual_cut_blocks xb ON xb.id = x.aac_id
               WHERE {codes} ? x.tree_code)"""


MODULES: tuple[Module, ...] = (
    Module(
        "inventaire",
        "Inventaire",
        "Arbres inventoriés : essence, diamètre, position, AAC",
        "Chaque arbre numéroté dans son AAC",
        "Décret 689/2004, art. 19 ; Guide technique national, 4.4.1 ; arrêté n° 001/2023, art. 6",
        f"""
        SELECT r.tree_code AS key, NULL::text AS sntbg_ref, jsonb_build_object(
                 'tree_code', r.tree_code, 'painted_number', r.painted_number,
                 'species', r.species_scientific_name, 'dbh_cm', r.measured_dbh_cm,
                 'latitude', ST_Y(r.geom), 'longitude', ST_X(r.geom),
                 'to_fell', r.inventory_destination IS NULL OR r.inventory_destination = 'abattre',
                 {_PLACE_FIELDS}) AS payload
        FROM tree_registry r {_PLACE} WHERE r.aac_id IS NOT NULL
        """,
    ),
    Module(
        "abattage",
        "Abattage",
        "Arbres abattus : date, position de la souche, marteau, autorisation",
        "Coupe autorisée et enregistrée",
        "Loi 016/01, art. 14 ; arrêté n° 001/2023, art. 6",
        f"""
        SELECT r.tree_code AS key, e.sntbg_ref,
               NOT EXISTS (SELECT 1 FROM aac_authorizations a
                 WHERE a.aac_id = r.aac_id AND a.status = 'delivre'
                   AND (r.felled_at IS NULL
                        OR r.felled_at::date BETWEEN coalesce(a.valid_from, '-infinity'::date)
                                                 AND coalesce(a.valid_to, 'infinity'::date))
               ) AS unlawful,
               jsonb_build_object(
                 'tree_code', r.tree_code, 'painted_number', r.painted_number,
                 'species', r.species_scientific_name,
                 'dbh_cm', r.measured_dbh_cm, 'felled_at', r.felled_at,
                 'stump_latitude', ST_Y(r.stump_geom), 'stump_longitude', ST_X(r.stump_geom),
                 'hammer_mark', r.hammer_mark,
                 'authorization', (SELECT a.reference FROM aac_authorizations a
                    WHERE a.aac_id = r.aac_id AND a.status = 'delivre'
                    ORDER BY a.valid_to DESC NULLS FIRST, a.id DESC LIMIT 1),
                 {_PLACE_FIELDS}) AS payload
        FROM tree_registry r
        JOIN LATERAL (SELECT c.sntbg_ref FROM custody_events c WHERE c.tree_code = r.tree_code
                       AND c.event = 'abattu' ORDER BY c.id DESC LIMIT 1) e ON TRUE
        {_PLACE}
        """,
        referenced=True,
        checked=True,
    ),
    Module(
        "carnet_chantier",
        "Carnet de chantier",
        "Grumes abattues ou abandonnées, avec le motif d'abandon",
        "Un carnet par AAC, coté et paraphé",
        "Loi 016/01, art. 130 à 133 ; arrêté n° 001/2023, art. 6",
        f"""
        SELECT r.tree_code AS key, NULL::text AS sntbg_ref, jsonb_build_object(
                 'tree_code', r.tree_code, 'painted_number', r.painted_number,
                 'species', r.species_scientific_name,
                 'felled_at', r.felled_at, 'hammer_mark', r.hammer_mark,
                 'abandon_code', r.abandon_code, {_PLACE_FIELDS}) AS payload
        FROM tree_registry r {_PLACE}
        WHERE r.felled_at IS NOT NULL OR r.abandon_code IS NOT NULL
        """,
    ),
    Module(
        "transformation",
        "Unité de transformation",
        "Lots produits et grumes consommées",
        "Production enregistrée dans le SNTBG",
        "Arrêté n° 001/2023, art. 6",
        f"""
        SELECT 'LOT-' || m.id AS key, NULL::text AS sntbg_ref, jsonb_build_object(
                 'lot', m.lot_reference, 'operator', o.name, 'produced_on', m.produced_on,
                 'product', m.product_type, 'species', m.species_scientific_name,
                 'volume_m3', m.volume_m3, 'tree_codes', to_jsonb(m.tree_codes),
                 'trees', {_trees("to_jsonb(m.tree_codes)")}) AS payload
        FROM mill_outputs m JOIN organizations o ON o.id = m.org_id
        """,
    ),
    Module(
        "transport",
        "Transport",
        "Bordereaux : grumes, origine, destination, réception",
        "Un bordereau pour tout transport de grumes",
        "Loi 016/01, art. 135 ; arrêté n° 001/2023, art. 6",
        f"""
        SELECT 'TRP-' || d.id AS key, d.reference AS sntbg_ref, jsonb_build_object(
                 'type', d.doc_type, 'reference', d.reference, 'operator', o.name,
                 'from', d.from_label, 'to', coalesce(dst.name, d.to_label),
                 'vehicle', d.vehicle_ref, 'issued_at', d.issued_at,
                 'received_at', d.received_at, 'volume_m3', d.volume_m3,
                 'tree_codes', d.tree_codes, 'trees', {_trees("d.tree_codes")}) AS payload
        FROM transport_documents d
        LEFT JOIN organizations o ON o.id = d.org_id
        LEFT JOIN organizations dst ON dst.id = d.destination_org_id
        WHERE d.status IN ('emis', 'receptionne')
        """,
        referenced=True,
    ),
    Module(
        "stocks",
        "Gestion des stocks",
        "Grumes abattues ou reçues, pas encore transformées",
        "Stocks enregistrés dans le SNTBG",
        "Arrêté n° 001/2023, art. 6",
        f"""
        SELECT r.tree_code AS key, NULL::text AS sntbg_ref, jsonb_build_object(
                 'tree_code', r.tree_code, 'painted_number', r.painted_number,
                 'species', r.species_scientific_name, 'dbh_cm', r.measured_dbh_cm,
                 'felled_at', r.felled_at, 'place', r.status, 'stock_holder', h.name,
                 {_PLACE_FIELDS}) AS payload
        FROM tree_registry r {_PLACE} LEFT JOIN organizations h ON h.id = r.custodian_org_id
        WHERE r.status IN ('abattu', 'receptionne') AND r.abandon_code IS NULL
        """,
    ),
    Module(
        "colisage",
        "Colisage",
        "Colis constitués à partir des produits",
        "Colis enregistrés dans le SNTBG",
        "Arrêté n° 001/2023, art. 6",
        lots="TRUE",
    ),
    Module(
        "empotage",
        "Empotage",
        "Conteneurs chargés pour l'export",
        "Conteneurs enregistrés dans le SNTBG",
        "Arrêté n° 001/2023, art. 6",
        lots="destination = 'export'",
    ),
    Module(
        "controle",
        "Contrôle",
        "Contrôles faits sur le terrain et leur résultat",
        "Contrôles enregistrés dans le SNTBG",
        "Arrêté n° 001/2023, art. 6",
    ),
)

BY_CODE = {m.code: m for m in MODULES}
