"""Exploitation inventory imported from a spreadsheet (Slice 31).

A company uploads the inventory of one AAC (``.xlsx`` or ``.csv``, French
Excel: ``;`` separator and decimal comma accepted). Every row is checked with
the registry rules — AAC reference, DME of the UFA, reserved species, CITES,
outside the AAC, missing position, duplicate tree number — before anything is
written; the import is confirmed only when no row is in error, and enters every
stem in the registry (``inventorie``) with its destination: trees to preserve
(« à abattre : non », art. 122) are kept there and can never be
felled. Each confirmed import is recorded (who, when, which file, counts) for
the Ministry.
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import unicodedata
from dataclasses import dataclass, field

from app.core import inventory_model as model
from app.core.reserved_species import reserved_species_for
from app.core.species_data import resolve_species
from app.services import compliance, db, dme

TEXT_MAX = 500
SHEET_NAME = "Inventaire"
_VALUE_ALIASES = {
    "a_abattre": {"o": "oui", "n": "non", "yes": "oui", "no": "non", "1": "oui", "0": "non"},
}


class ImportFileError(ValueError):
    """The file cannot be read as an inventory (format, size, columns)."""

    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


@dataclass
class Row:
    line: int
    raw: dict[str, object]
    values: dict[str, object] = field(default_factory=dict)
    errors: list[dict] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)

    def issue(self, level: str, code: str, column: str | None = None) -> None:
        item = {"code": code, "label": model.ISSUE_LABELS.get(code, code), "column": column}
        (self.errors if level == "error" else self.warnings).append(item)

    @property
    def key(self) -> str:
        return f"#ligne{self.line}"


def normalise(text: object) -> str:
    """Header / list value key: lower case, no accent, ``_`` between words."""
    raw = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", raw.lower()).strip("_")


def _header_map(headers: list[object]) -> tuple[dict[int, str], list[str]]:
    lookup: dict[str, str] = {}
    for col in model.COLUMNS:
        lookup[col.key] = col.key
        for alias in col.aliases:
            lookup[normalise(alias)] = col.key
    mapping: dict[int, str] = {}
    ignored: list[str] = []
    for i, header in enumerate(headers):
        name = normalise(header)
        if not name:
            continue
        key = lookup.get(name) or lookup.get(re.sub(r"_(cm|m)$", "", name))
        if key is None or key in mapping.values():
            ignored.append(str(header))
        else:
            mapping[i] = key
    return mapping, ignored


def file_format(file_name: str, content: bytes) -> str:
    name = (file_name or "").lower()
    if content[:4] == b"PK\x03\x04" or name.endswith(".xlsx"):
        return "xlsx"
    if name.endswith((".xls", ".ods")) or content[:4] == b"\xd0\xcf\x11\xe0":
        raise ImportFileError(
            "Format non pris en charge : enregistrez le tableau en .xlsx ou .csv", 415
        )
    if name.endswith((".geojson", ".json")) or content.lstrip()[:1] in (b"{", b"["):
        return "geojson"
    return "csv"


def _csv_rows(content: bytes) -> list[list[object]]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252", errors="replace")
    first = next((ln for ln in text.splitlines() if ln.strip()), "")
    delimiter = max((";", ",", "\t"), key=first.count)
    return [list(r) for r in csv.reader(io.StringIO(text), delimiter=delimiter)]


def _xlsx_rows(content: bytes) -> list[list[object]]:
    from openpyxl import load_workbook

    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:
        raise ImportFileError("Classeur illisible : enregistrez-le de nouveau en .xlsx") from exc
    try:
        ws = wb[SHEET_NAME] if SHEET_NAME in wb.sheetnames else wb.active
        out: list[list[object]] = []
        for values in ws.iter_rows(values_only=True):
            out.append(list(values))
            if len(out) > model.MAX_ROWS + 50:
                break
        return out
    finally:
        wb.close()


def _geojson_table(content: bytes) -> list[list[object]]:
    """GeoJSON FeatureCollection of Point features -> table keyed by model columns.

    Coordinates are [longitude, latitude] (RFC 7946); properties are matched
    by column key or alias, exactly like spreadsheet headers.
    """
    try:
        data = json.loads(content.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ImportFileError("GeoJSON illisible : fichier JSON invalide") from exc
    features = data.get("features") if isinstance(data, dict) else None
    if not isinstance(features, list):
        raise ImportFileError("GeoJSON illisible : FeatureCollection de points attendue (.geojson)")
    lookup: dict[str, str] = {}
    for col in model.COLUMNS:
        lookup[col.key] = col.key
        for alias in col.aliases:
            lookup[normalise(alias)] = col.key
    table: list[list[object]] = [[c.key for c in model.COLUMNS]]
    for feature in features:
        if not isinstance(feature, dict):
            continue
        values: dict[str, object] = {}
        props = feature.get("properties") or {}
        if isinstance(props, dict):
            for prop, val in props.items():
                key = lookup.get(normalise(prop)) or lookup.get(
                    re.sub(r"_(cm|m)$", "", normalise(prop))
                )
                if key is not None and key not in values:
                    if key == "a_abattre" and isinstance(val, bool):
                        val = "oui" if val else "non"
                    values[key] = val
        geom = feature.get("geometry") or {}
        coords = geom.get("coordinates") if isinstance(geom, dict) else None
        if (
            isinstance(geom, dict)
            and geom.get("type") == "Point"
            and isinstance(coords, list)
            and len(coords) >= 2
            and all(isinstance(c, (int, float)) and not isinstance(c, bool) for c in coords[:2])
        ):
            values["longitude"], values["latitude"] = coords[0], coords[1]
        table.append([values.get(c.key) for c in model.COLUMNS])
    return table


def read_table(file_name: str, content: bytes) -> tuple[str, list[str], list[Row]]:
    """Parse the file into rows keyed by model column. Returns (format, ignored, rows)."""
    if not content:
        raise ImportFileError("Fichier vide")
    if len(content) > model.MAX_FILE_BYTES:
        raise ImportFileError(
            f"Fichier trop volumineux (au plus {model.MAX_FILE_BYTES // (1024 * 1024)} Mo)", 413
        )
    fmt = file_format(file_name, content)
    if fmt == "xlsx":
        table = _xlsx_rows(content)
    elif fmt == "geojson":
        table = _geojson_table(content)
    else:
        table = _csv_rows(content)
    filled = [(i, r) for i, r in enumerate(table, start=1) if any(_blank(v) is False for v in r)]
    if not filled:
        raise ImportFileError("Aucune ligne d'en-tête trouvée")
    _header_line, headers = filled[0]
    mapping, ignored = _header_map(headers)
    missing = [c.key for c in model.COLUMNS if c.required and c.key not in mapping.values()]
    if missing:
        raise ImportFileError("Colonne(s) obligatoire(s) absente(s) : " + ", ".join(missing))
    rows = [
        Row(line, {key: (r[i] if i < len(r) else None) for i, key in mapping.items()})
        for line, r in filled[1:]
    ]
    if not rows:
        raise ImportFileError("Aucune tige dans le fichier")
    if len(rows) > model.MAX_ROWS:
        raise ImportFileError(
            f"Trop de lignes : {model.MAX_ROWS} tiges au plus par fichier — découpez l'AAC en plusieurs fichiers",
            413,
        )
    return fmt, ignored, rows


def _blank(value: object) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def parse_number(value: object) -> float | None:
    """A number typed in Excel or text, decimal comma or point; None if invalid."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    else:
        text = re.sub(r"[\s  ]", "", str(value))
        if "," in text and "." in text:
            text = (
                text.replace(".", "").replace(",", ".")
                if text.rfind(",") > text.rfind(".")
                else text.replace(",", "")
            )
        else:
            text = text.replace(",", ".")
        try:
            number = float(text)
        except ValueError:
            return None
    return number if math.isfinite(number) else None


def _text(value: object) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def check_values(row: Row) -> None:
    """Formats, lists and required values of one row (no database)."""
    for key, col in model.by_key().items():
        raw = row.raw.get(key)
        if _blank(raw):
            if key in ("latitude", "longitude"):
                if not any(e["code"] == "missing_position" for e in row.errors):
                    row.issue("error", "missing_position", key)
            elif col.required:
                row.issue("error", "required", key)
            continue
        if col.kind in ("nombre", "degrés décimaux"):
            number = parse_number(raw)
            if number is None or (col.kind == "nombre" and number <= 0):
                row.issue("error", "invalid_number", key)
                continue
            row.values[key] = number
        elif col.values:
            value = normalise(_text(raw))
            value = _VALUE_ALIASES.get(key, {}).get(value, value)
            if value not in col.values:
                row.issue("error", "invalid_value", key)
                continue
            row.values[key] = value
        else:
            text = _text(raw)
            if len(text) > TEXT_MAX:
                row.issue("error", "too_long", key)
                continue
            row.values[key] = text
    dbh = row.values.get("diametre_cm")
    if dbh is not None and dbh > 400:
        row.issue("error", "invalid_number", "diametre_cm")
    lat, lon = row.values.get("latitude"), row.values.get("longitude")
    if lat is not None and lon is not None and not (-90 <= lat <= 90 and -180 <= lon <= 180):
        row.issue("error", "invalid_position", "latitude")
        del row.values["latitude"]
        del row.values["longitude"]
    answer = row.values.get("a_abattre")
    destination = model.DESTINATION_OF.get(str(answer)) if answer else None
    row.values["destination"] = destination
    species = row.values.get("essence")
    if species:
        profile = resolve_species(str(species))
        if profile is None:
            row.issue("warning", "unknown_species", "essence")
        else:
            row.values["scientific_name"] = profile.scientific_name
            if destination == "abattre" and profile.cites_appendix:
                row.issue("warning", "cites_listed", "essence")
        if destination == "abattre" and reserved_species_for(str(species)) is not None:
            row.issue("error", "reserved_species", "essence")


def same_aac(reference: object, label: str) -> bool:
    """The AAC reference typed in the file names the chosen AAC (case, accents, spacing ignored)."""
    given, own = normalise(reference), normalise(label)
    return bool(given) and (given == own or own.endswith("_" + given))


async def aac_context(aac_id: int) -> dict | None:
    row = await db.fetch_one(
        """
        SELECT b.id, b.label, b.status, b.ufa_id, b.geom IS NOT NULL AS has_geom,
               u.label AS ufa_label, t.id AS title_id, t.reference AS title_reference,
               t.holder_org_id
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE b.id = $1
        """,
        aac_id,
    )
    return dict(row) if row is not None else None


async def aacs_for_org(org_id: int | None) -> list[dict]:
    """Every AAC context of an organisation's titles (multi-AAC import)."""
    if org_id is None:
        return []
    rows = await db.fetch_all(
        """
        SELECT b.id, b.label, b.status, b.ufa_id, b.geom IS NOT NULL AS has_geom,
               u.label AS ufa_label, t.id AS title_id, t.reference AS title_reference,
               t.holder_org_id
        FROM annual_cut_blocks b
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE t.holder_org_id = $1
        ORDER BY b.id
        """,
        org_id,
    )
    return [dict(r) for r in rows]


async def check_rows(aac: dict, rows: list[Row]) -> list[dict]:
    """Registry rules over the whole file; returns the file-level warnings."""
    file_issues: list[dict] = []
    if not aac.get("has_geom"):
        file_issues.append(_file_issue("aac_without_geometry"))
    if aac.get("status") in ("autorise", "ouvert"):
        file_issues.append(_file_issue("aac_open"))
    numbers = [str(r.values["numero_arbre"]) for r in rows if r.values.get("numero_arbre")]
    taken = (
        {
            r["painted_number"]
            for r in await db.fetch_all(
                "SELECT painted_number FROM tree_registry WHERE aac_id = $1"
                " AND painted_number = ANY($2::text[])",
                aac["id"],
                numbers,
            )
        }
        if numbers
        else set()
    )
    seen: set[str] = set()
    for row in rows:
        reference = row.values.get("reference_aac")
        if reference is not None and not same_aac(reference, aac["label"]):
            row.issue("error", "aac_mismatch", "reference_aac")
        number = row.values.get("numero_arbre")
        if number is not None:
            if number in taken or number in seen:
                row.issue("error", "duplicate_number", "numero_arbre")
            seen.add(str(number))
    located = [r for r in rows if "latitude" in r.values and "longitude" in r.values]
    points = [(r.key, r.values["longitude"], r.values["latitude"]) for r in located]
    outside = await compliance.lines_outside_aac(aac["id"], points)
    spatial = await compliance.lines_spatial_context(points)
    ufa_dme = await dme.overrides(aac.get("ufa_id"))
    for row in located:
        if row.key in outside:
            row.issue("error", "outside_aac", "latitude")
        context = spatial.get(row.key) or {}
        if context.get("protected_area"):
            row.issue("warning", "in_protected_area", "latitude")
        if context.get("outside_concession"):
            row.issue("warning", "outside_concession", "latitude")
    for row in rows:
        if row.values.get("destination") != "abattre" or row.values.get("diametre_cm") is None:
            continue
        floor, _source = dme.floor_for(str(row.values.get("essence") or ""), ufa_dme)
        if floor is not None and row.values["diametre_cm"] < floor:
            row.issue("error", "below_dme", "diametre_cm")
            row.values["dme_cm"] = floor
    return file_issues


def _file_issue(code: str, detail: str | None = None) -> dict:
    return {"code": code, "label": model.ISSUE_LABELS.get(code, code), "detail": detail}


def preview(
    aac: dict,
    file_name: str,
    fmt: str,
    ignored: list[str],
    rows: list[Row],
    file_issues: list[dict],
) -> dict:
    if ignored:
        file_issues = [*file_issues, _file_issue("ignored_column", ", ".join(ignored))]
    out_rows = []
    for row in rows:
        level = "error" if row.errors else "warning" if row.warnings else "ok"
        out_rows.append(
            {
                "line": row.line,
                "reference_aac": row.values.get("reference_aac"),
                "numero_arbre": row.values.get("numero_arbre"),
                "essence": row.values.get("essence"),
                "scientific_name": row.values.get("scientific_name"),
                "diametre_cm": row.values.get("diametre_cm"),
                "dme_cm": row.values.get("dme_cm"),
                "destination": row.values.get("destination"),
                "level": level,
                "issues": [{**e, "level": "error"} for e in row.errors]
                + [{**w, "level": "warning"} for w in row.warnings],
            }
        )
    errors = sum(1 for r in out_rows if r["level"] == "error")
    return {
        "aac": {
            "id": aac["id"],
            "label": aac["label"],
            "status": aac["status"],
            "ufa_label": aac["ufa_label"],
            "title_reference": aac["title_reference"],
        },
        "file_name": file_name,
        "format": fmt,
        "model_version": model.MODEL_VERSION,
        "summary": {
            "rows": len(out_rows),
            "ok": sum(1 for r in out_rows if r["level"] == "ok"),
            "warnings": sum(1 for r in out_rows if r["level"] == "warning"),
            "errors": errors,
            "to_fell": sum(1 for r in rows if r.values.get("destination") == "abattre"),
            "kept": sum(1 for r in rows if r.values.get("destination") in model.KEPT_DESTINATIONS),
        },
        "file_issues": file_issues,
        "can_confirm": errors == 0,
        "rows": out_rows,
    }


async def analyse(aac: dict, file_name: str, content: bytes) -> tuple[dict, list[Row]]:
    fmt, ignored, rows = read_table(file_name, content)
    for row in rows:
        check_values(row)
    file_issues = await check_rows(aac, rows)
    return preview(aac, file_name, fmt, ignored, rows, file_issues), rows


async def analyse_multi(
    org_id: int | None, file_name: str, content: bytes
) -> tuple[dict, list[tuple[dict, list[Row]]]]:
    """Preview a file spanning several AACs of one UFA (all-or-nothing import)."""
    fmt, ignored, rows = read_table(file_name, content)
    for row in rows:
        check_values(row)
    contexts = await aacs_for_org(org_id)
    grouped: dict[int, tuple[dict, list[Row]]] = {}
    for row in rows:
        reference = row.values.get("reference_aac")
        named = [c for c in contexts if same_aac(reference, c["label"])]
        exact = [c for c in named if normalise(reference) == normalise(c["label"])]
        match = (exact or named)[0] if len(exact or named) == 1 else None
        if match is None:
            row.issue("error", "ambiguous_aac" if named else "unknown_aac", "reference_aac")
        else:
            grouped.setdefault(match["id"], (match, []))[1].append(row)
    file_issues: list[dict] = []
    blockers: list[str] = []
    if len({c["ufa_id"] for c, _ in grouped.values()}) > 1:
        blockers.append(model.ISSUE_LABELS["mixed_ufa"])
    group_previews: list[dict] = []
    grouped_list: list[tuple[dict, list[Row]]] = []
    for aac, grows in grouped.values():
        group_issues = await check_rows(aac, grows)
        gp = preview(aac, file_name, fmt, ignored if not grouped_list else [], grows, group_issues)
        gp["gate"] = await compliance.inventory_gate(aac["id"], org_id)
        if gp["gate"]:
            gp["can_confirm"] = False
            blockers.append(
                f"{aac['label']} : {compliance.GATE_LABELS.get(gp['gate'], gp['gate'])}"
            )
        file_issues += [
            issue if issue["code"] == "ignored_column" else {**issue, "detail": aac["label"]}
            for issue in gp["file_issues"]
        ]
        group_previews.append(gp)
        grouped_list.append((aac, grows))
    merged_rows = [
        {
            "line": r.line,
            "reference_aac": r.values.get("reference_aac"),
            "numero_arbre": r.values.get("numero_arbre"),
            "essence": r.values.get("essence"),
            "scientific_name": r.values.get("scientific_name"),
            "diametre_cm": r.values.get("diametre_cm"),
            "dme_cm": r.values.get("dme_cm"),
            "destination": r.values.get("destination"),
            "level": "error" if r.errors else "warning" if r.warnings else "ok",
            "issues": [{**e, "level": "error"} for e in r.errors]
            + [{**w, "level": "warning"} for w in r.warnings],
        }
        for r in sorted(rows, key=lambda x: x.line)
    ]
    summary = {
        "rows": len(merged_rows),
        "ok": sum(1 for r in merged_rows if r["level"] == "ok"),
        "warnings": sum(1 for r in merged_rows if r["level"] == "warning"),
        "errors": sum(1 for r in merged_rows if r["level"] == "error"),
        "to_fell": sum(1 for r in rows if r.values.get("destination") == "abattre"),
        "kept": sum(1 for r in rows if r.values.get("destination") in model.KEPT_DESTINATIONS),
        "aacs": len(grouped_list),
    }
    result = {
        "file_name": file_name,
        "format": fmt,
        "model_version": model.MODEL_VERSION,
        "summary": summary,
        "file_issues": file_issues,
        "blockers": blockers,
        "groups": group_previews,
        "can_confirm": bool(grouped_list) and summary["errors"] == 0 and not blockers,
        "rows": merged_rows,
    }
    return result, grouped_list


def error_report_xlsx(out_rows: list[dict]) -> bytes:
    """Workbook of the erroneous preview rows (downloadable correction list)."""
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Erreurs"
    ws.append(
        ["ligne", "reference_aac", "numero_arbre", "essence", "diametre_cm", "destination", "motif"]
    )
    for r in out_rows:
        if r.get("level") != "error":
            continue
        motif = "; ".join(
            str(i.get("label") or i.get("code"))
            for i in r.get("issues", [])
            if i.get("level") == "error"
        )
        ws.append(
            [
                r.get("line"),
                r.get("reference_aac"),
                r.get("numero_arbre"),
                r.get("essence"),
                r.get("diametre_cm"),
                r.get("destination"),
                motif,
            ]
        )
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def template_geojson() -> bytes:
    """Example GeoJSON (RFC 7946): one Point per tree, model columns as properties."""

    def feat(ref, number, species, lon, lat, dbh, fell):
        return {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "reference_aac": ref,
                "numero_arbre": number,
                "essence": species,
                "diametre_cm": dbh,
                "a_abattre": fell,
            },
        }

    data = {
        "type": "FeatureCollection",
        "features": [
            feat("AAC 2026-2", "412", "Okoumé", 13.2145, -0.6912, 87, "oui"),
            feat("AAC 2026-2", "413", "Moabi", 13.2201, -0.688, 120, "non"),
        ],
    }
    return json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")


async def confirm_all(
    batches: list[tuple[dict, dict, list[Row]]], user: dict, company_id: int | None
) -> list[dict]:
    """Enter every (AAC, preview, rows) batch in one transaction: all AACs or none."""
    async with db.transaction() as conn:
        return [
            await _enter(conn, aac, user, company_id, result, rows) for aac, result, rows in batches
        ]


async def _enter(
    conn, aac: dict, user: dict, company_id: int | None, result: dict, rows: list[Row]
) -> dict:
    """Record the import and enter every stem in the registry."""
    summary = result["summary"]
    header = await conn.fetchrow(
        """
        INSERT INTO inventory_imports
            (organization_id, aac_id, title_id, imported_by, file_name, file_format,
             model_version, rows_total, stems_created, to_fell_count, kept_count, warnings_count)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11)
        RETURNING id, created_at
        """,
        user.get("organization_id"),
        aac["id"],
        aac["title_id"],
        user["id"],
        result["file_name"][:255],
        result["format"],
        model.MODEL_VERSION,
        summary["rows"],
        summary["to_fell"],
        summary["kept"],
        summary["warnings"],
    )

    def col(key: str) -> list:
        return [r.values.get(key) for r in rows]

    created = await conn.fetch(
        """
        INSERT INTO tree_registry
            (tree_code, marking_type, geom, species_scientific_name, measured_dbh_cm,
             company_id, status, permit_number, aac_label, aac_id, title_id,
             custodian_org_id, inventory_destination, inventory_import_id, painted_number,
             inventory_notes)
        SELECT 'GA-I' || $1::int || '-' || lpad(r.ord::text, 5, '0'),
               'peinture', ST_SetSRID(ST_MakePoint(r.lon, r.lat), 4326), r.species, r.dbh,
               $2, 'inventorie', $3, $4, $5, $6, $7, r.dest, $1, r.number, r.notes
        FROM unnest($8::float8[], $9::float8[], $10::text[], $11::float8[], $12::text[],
                    $13::text[], $14::text[])
             WITH ORDINALITY AS r(lon, lat, species, dbh, dest, number, notes, ord)
        ORDER BY r.ord
        RETURNING tree_code
        """,
        header["id"],
        company_id,
        aac["title_reference"],
        aac["label"],
        aac["id"],
        aac["title_id"],
        user.get("organization_id"),
        col("longitude"),
        col("latitude"),
        [r.values.get("scientific_name") or r.values.get("essence") for r in rows],
        col("diametre_cm"),
        col("destination"),
        col("numero_arbre"),
        col("observations"),
    )
    return {
        "id": header["id"],
        "created_at": header["created_at"],
        "stems_created": len(created),
        "tree_codes": [r["tree_code"] for r in created],
    }


async def list_imports(org_id: int | None = None) -> list[dict]:
    rows = await db.fetch_all(
        """
        SELECT i.id, i.organization_id, o.name AS organization_name, i.aac_id,
               b.label AS aac_label, i.title_id, t.reference AS title_reference,
               i.imported_by, u.display_name AS imported_by_name, u.email AS imported_by_email,
               i.file_name, i.file_format, i.model_version, i.rows_total, i.stems_created,
               i.to_fell_count, i.kept_count, i.warnings_count, i.created_at
        FROM inventory_imports i
        JOIN organizations o ON o.id = i.organization_id
        LEFT JOIN annual_cut_blocks b ON b.id = i.aac_id
        LEFT JOIN forest_titles t ON t.id = i.title_id
        LEFT JOIN users u ON u.id = i.imported_by
        WHERE ($1::int IS NULL OR i.organization_id = $1)
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT 200
        """,
        org_id,
    )
    return [dict(r) for r in rows]


EXAMPLE_ROWS: tuple[dict[str, object], ...] = (
    {
        "reference_aac": "AAC 2026-2",
        "numero_arbre": "412",
        "essence": "Okoumé",
        "latitude": -0.6912,
        "longitude": 13.2145,
        "diametre_cm": 87.5,
        "a_abattre": "oui",
    },
    {
        "reference_aac": "AAC 2026-2",
        "numero_arbre": "413",
        "essence": "Okoumé",
        "latitude": -0.6915,
        "longitude": 13.2151,
        "diametre_cm": 52,
        "a_abattre": "non",
        "observations": "Tige d'avenir",
    },
    {
        "reference_aac": "AAC 2026-2",
        "numero_arbre": "414",
        "essence": "Moabi",
        "latitude": -0.6921,
        "longitude": 13.2160,
        "diametre_cm": 110,
        "a_abattre": "non",
        "observations": "Essence mise en réserve",
    },
    {
        "reference_aac": "AAC 2026-2",
        "numero_arbre": "415",
        "essence": "Padouk",
        "latitude": -0.6930,
        "longitude": 13.2172,
        "diametre_cm": 74,
        "a_abattre": "non",
        "observations": "Semencier",
    },
)


def _fr_number(value: object) -> str:
    return str(value).replace(".", ",") if isinstance(value, float) else str(value)


def template_csv() -> bytes:
    """``;``-separated template (French Excel), decimal comma, UTF-8 with BOM."""
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";", lineterminator="\r\n")
    writer.writerow([c.key for c in model.COLUMNS])
    for example in EXAMPLE_ROWS:
        writer.writerow([_fr_number(example.get(c.key, "")) for c in model.COLUMNS])
    return ("﻿" + buf.getvalue()).encode("utf-8")


def template_xlsx() -> bytes:
    """Workbook: « Inventaire » (to fill), « Exemple », « Lisez-moi »."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.worksheet.datavalidation import DataValidation

    head_font = Font(bold=True, color="FFFFFF")
    head_fill = PatternFill("solid", fgColor="4B5320")
    keys = [c.key for c in model.COLUMNS]
    wb = Workbook()
    sheet = wb.active
    sheet.title = SHEET_NAME
    example = wb.create_sheet("Exemple")
    for ws in (sheet, example):
        ws.append(keys)
        for cell in ws[1]:
            cell.font, cell.fill = head_font, head_fill
        ws.freeze_panes = "A2"
        for i, col in enumerate(model.COLUMNS, start=1):
            ws.column_dimensions[ws.cell(1, i).column_letter].width = max(12, len(col.key) + 4)
    for row in EXAMPLE_ROWS:
        example.append([row.get(k, None) or None for k in keys])
    last = model.MAX_ROWS + 1
    for i, col in enumerate(model.COLUMNS, start=1):
        if not col.values:
            continue
        letter = sheet.cell(1, i).column_letter
        rule = DataValidation(
            type="list", formula1='"' + ",".join(col.values) + '"', allow_blank=True
        )
        rule.error = "Valeur hors liste : " + ", ".join(col.values)
        sheet.add_data_validation(rule)
        rule.add(f"{letter}2:{letter}{last}")
    readme = wb.create_sheet("Lisez-moi")
    readme.append(["Inventaire d'exploitation d'une AAC — modèle d'import (proposition)"])
    readme["A1"].font = Font(bold=True, size=14)
    readme.append([f"Version du modèle : {model.MODEL_VERSION}"])
    readme.append([model.HELP_TEXT])
    readme.append(
        [
            f"Remplir la feuille « {SHEET_NAME} » : une ligne par tige, {model.MAX_ROWS} tiges au plus"
            f" par fichier ({model.MAX_FILE_BYTES // (1024 * 1024)} Mo). La feuille « Exemple » montre"
            " un arbre à abattre et des arbres à préserver ; elle n'est jamais importée."
        ]
    )
    readme.append([])
    readme.append(
        ["Colonne", "Obligatoire", "Format", "Exemple", "Explication", "Fondement", "Valeurs"]
    )
    for cell in readme[6]:
        cell.font, cell.fill = head_font, head_fill
    for col in model.COLUMNS:
        readme.append(
            [
                col.key,
                "oui" if col.required else "non",
                col.kind,
                col.example,
                col.help,
                col.legal,
                ", ".join(col.values),
            ]
        )
    for letter, width in zip("ABCDEFG", (18, 12, 16, 20, 60, 50, 32), strict=True):
        readme.column_dimensions[letter].width = width
    for row in readme.iter_rows(min_row=7):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
    readme["A3"].alignment = Alignment(wrap_text=True)
    readme["A4"].alignment = Alignment(wrap_text=True)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
