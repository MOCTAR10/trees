"""Régression Entreprise · import de l'inventaire d'exploitation d'une AAC."""

import io
import json

from openpyxl import load_workbook

from tests_e2e.helpers import inventory_csv, inventory_rows, inventory_upload


def _geojson(rows: list[dict]) -> bytes:
    def num(value: str) -> float:
        return float(value.replace(",", "."))

    features = [
        {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [num(r["longitude"]), num(r["latitude"])],
            },
            "properties": {
                k: r[k]
                for k in ("reference_aac", "numero_arbre", "essence", "diametre_cm", "a_abattre")
            },
        }
        for r in rows
    ]
    return json.dumps({"type": "FeatureCollection", "features": features}).encode("utf-8")


def test_l_entreprise_telecharge_le_modele_et_lit_le_guide(world):
    """L'entreprise lit le modèle de colonnes et télécharge le modèle Excel et CSV."""
    model = world.p.get("hob.dg", "/api/inventory/model")
    assert model["max_rows"] == 5000 and any(c["key"] == "a_abattre" for c in model["columns"])
    xlsx = world.p.call("hob.dg", "GET", "/api/inventory/template.xlsx", expect=200)
    assert bytes(xlsx).startswith(b"PK")
    csv = world.p.call("hob.dg", "GET", "/api/inventory/template.csv", expect=200)
    assert bytes(csv).decode("utf-8-sig").startswith("reference_aac;numero_arbre;essence")


def test_l_entreprise_importe_son_inventaire_et_imprime_les_plaques(world):
    """L'entreprise prévisualise, confirme l'import, retrouve l'import dans son historique et imprime les plaques du lot."""
    rows = inventory_rows(
        world,
        [("Aucoumea klaineana", 96, "oui"), ("Aucoumea klaineana", 50, "non")],
        start=12,
    )
    preview = inventory_upload(world, rows)
    assert preview["summary"] == {
        "rows": 2,
        "ok": 2,
        "warnings": 0,
        "errors": 0,
        "to_fell": 1,
        "kept": 1,
    }
    out = inventory_upload(world, rows, step="import", expect=201)
    imports = world.p.get("hob.dg", "/api/inventory/imports")
    mine = next(i for i in imports if i["id"] == out["import"]["id"])
    assert (
        mine["stems_created"] == 2
        and mine["kept_count"] == 1
        and mine["file_name"] == "inventaire.csv"
    )
    pdf = world.p.call(
        "hob.dg", "GET", f"/api/inventory/imports/{mine['id']}/plates.pdf", expect=200
    )
    assert bytes(pdf).startswith(b"%PDF")
    other = world.p.call(
        "sdl.dg", "GET", f"/api/inventory/imports/{mine['id']}/plates.pdf", expect=403
    )
    assert other
    assert all(
        i["organization_id"] == world.org["sdl"]
        for i in world.p.get("sdl.dg", "/api/inventory/imports")
    )


def test_l_entreprise_importe_un_geojson_couvrant_plusieurs_aac(world):
    """L'entreprise importe un GeoJSON couvrant deux AAC de la même UFA : un import et un lot de plaques par AAC."""
    example = world.p.call("hob.dg", "GET", "/api/inventory/template.geojson", expect=200)
    example = example if isinstance(example, dict) else json.loads(bytes(example))
    assert example["type"] == "FeatureCollection"
    rows = inventory_rows(world, [("Aucoumea klaineana", 96, "oui")], aac="hob1", start=14)
    rows += inventory_rows(world, [("Aucoumea klaineana", 98, "oui")], aac="hob2", start=14)
    file = {"file": ("inventaire.geojson", _geojson(rows), "application/geo+json")}
    preview = world.p.call("hob.dg", "POST", "/api/inventory/preview", files=file, expect=200)
    assert preview["can_confirm"] and preview["summary"]["aacs"] == 2, preview
    out = world.p.call("hob.dg", "POST", "/api/inventory/import", files=file, expect=201)
    assert [i["stems_created"] for i in out["imports"]] == [1, 1]
    ids = {i["id"] for i in out["imports"]}
    mine = [i for i in world.p.get("hob.dg", "/api/inventory/imports") if i["id"] in ids]
    assert {i["aac_id"] for i in mine} == {world.aac["hob1"], world.aac["hob2"]}
    assert {i["file_format"] for i in mine} == {"geojson"}


def test_l_entreprise_telecharge_le_rapport_d_erreurs(world):
    """Une seule ligne en erreur bloque tout le fichier multi-AAC ; le rapport d'erreurs liste cette ligne."""
    rows = inventory_rows(world, [("Aucoumea klaineana", 96, "oui")], aac="hob1", start=15)
    rows += inventory_rows(world, [("Aucoumea klaineana", 45, "oui")], aac="hob2", start=15)
    file = {"file": ("inventaire.csv", inventory_csv(rows), "text/csv")}
    before = len(world.p.get("hob.dg", "/api/inventory/imports"))
    world.p.call("hob.dg", "POST", "/api/inventory/import", files=file, expect=422)
    assert len(world.p.get("hob.dg", "/api/inventory/imports")) == before
    report = world.p.call("hob.dg", "POST", "/api/inventory/error-report", files=file, expect=200)
    lines = list(load_workbook(io.BytesIO(bytes(report))).active.iter_rows(values_only=True))
    assert len(lines) == 2 and lines[1][0] == 3
