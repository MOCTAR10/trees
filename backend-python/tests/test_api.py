"""API endpoint tests (service layer mocked, no DB)."""

import io

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import species_rank


def _png(color=(90, 60, 30)) -> bytes:
    """Tiny valid PNG."""
    import struct
    import zlib

    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c))

    width = height = 8
    raw = b""
    for _ in range(height):
        raw += b"\x00" + bytes(color) * width
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


@pytest.fixture
def client():
    return TestClient(app)


def test_health(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_v1_rejects_oversized_image(client, monkeypatch):
    from app.api import v1
    from app.config import Settings

    monkeypatch.setattr(v1, "get_settings", lambda: Settings(max_image_bytes=32))
    resp = client.post(
        "/api/v1/process-scan",
        data={"latitude": "0.4162", "longitude": "9.4541"},
        files={
            "trunk_image": ("trunk.png", io.BytesIO(b"x" * 64), "image/png"),
            "leaf_image": ("leaf.png", io.BytesIO(_png()), "image/png"),
            "habitat_image": ("habitat.png", io.BytesIO(_png()), "image/png"),
        },
    )
    assert resp.status_code == 413


class _FakeMeasure:
    dbh_cm = 62.5
    method = "yolo_ar_hybrid"
    confidence = 0.93


class _FakePlantNet:
    scientific_name = "Aucoumea klaineana"
    score = 0.917


def test_v1_process_scan(client, monkeypatch):
    from app.api import v1

    async def fake_identify(**kwargs):
        return _FakePlantNet()

    async def fake_validate(name, lat, lon):
        return {"valid": True, "reason": "ok", "taxon": {"usage_key": 1}, "occurrences": 12}

    async def fake_soil(lat, lon):
        return {"clay_pct": 45.0, "sand_pct": 30.0, "soc_pct": 1.8, "soil_class": "clay"}

    async def fake_fcd(lat, lon):
        return {"fcd": 0.62, "source": "mock", "competition_level": None}

    async def fake_narrative(system_prompt, user_prompt, **kwargs):
        return "Cet arbre témoigne de la forêt dense humide du Gabon..."

    async def fake_forestry_rag(**kwargs):
        return []

    async def fake_execute(sql, *args):
        return "INSERT 0 1"

    monkeypatch.setattr(
        v1,
        "plantnet",
        type(
            "M",
            (),
            {
                "identify": staticmethod(fake_identify),
                "identify_regional": staticmethod(fake_identify),
            },
        )(),
    )
    monkeypatch.setattr(
        species_rank,
        "gbif",
        type("G", (), {"validate_species_for_location": staticmethod(fake_validate)})(),
    )
    monkeypatch.setattr(v1, "soilgrids", type("S", (), {"fetch_soil": staticmethod(fake_soil)})())
    monkeypatch.setattr(v1, "gee", type("E", (), {"canopy_density": staticmethod(fake_fcd)})())
    monkeypatch.setattr(v1.groq_llm, "chat_text", fake_narrative)
    monkeypatch.setattr(v1.rag, "query_forestry", fake_forestry_rag)
    monkeypatch.setattr(v1.db, "execute", fake_execute)
    monkeypatch.setattr(v1, "measure_dbh", lambda img, depth_m, focal_px: _FakeMeasure())

    resp = client.post(
        "/api/v1/process-scan",
        data={
            "latitude": "0.4162",
            "longitude": "9.4541",
            "ar_depth_m": "1.30",
            "focal_px": "2200",
        },
        files={
            "trunk_image": ("trunk.png", io.BytesIO(_png()), "image/png"),
            "leaf_image": ("leaf.png", io.BytesIO(_png((60, 140, 50))), "image/png"),
            "habitat_image": ("habitat.png", io.BytesIO(_png()), "image/png"),
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["species_scientific_name"] == "Aucoumea klaineana"
    assert body["measured_dbh_cm"] == 62.5
    assert body["dbh_method"] == "yolo_ar_hybrid"
    assert body["estimated_height_m"] is not None
    assert body["estimated_age_years"] is not None
    assert body["soil_type"] == "clay"
    assert body["canopy_density_fcd"] == 0.62
    assert body["species_common_name_fr"] == "Okoumé"
    assert body["narrative_fr"] is not None


class _FakeResidues:
    species = "Aucoumea klaineana"
    dbh_cm = 62.5
    height_m = 32.7
    total_agb_kg = 3800.0
    total_bgb_kg = 760.0
    weight_branches_fine_kg = 120.0
    weight_branches_thick_kg = 340.0
    weight_bark_kg = 190.0
    weight_foliar_kg = 160.0
    volume_stump_m3 = 0.45
    weight_stump_kg = 315.0
    weight_roots_kg = 150.0
    volume_sawdust_m3 = 0.12
    total_waste_biomass_kg = 1275.0

    def to_dict(self):
        return {"species": self.species, "total_waste_biomass_kg": self.total_waste_biomass_kg}


def test_v2_process_scan(client, monkeypatch):
    from app.api import v2

    async def fake_rag_query(**kwargs):
        return []

    async def fake_chat_json(system_prompt, user_prompt, **kwargs):
        return {
            "analysis_summary": {},
            "residue_breakdown": {
                "canopy_and_branches": {
                    "mass_kg": 460,
                    "primary_recommendation": "Pyrolyse en biochar (fertilisant) ou briquelettes de bois",
                    "technical_protocol_summary": "Pyrolyse lente à 400-500 C, refroidissement AGR réduit les émissions de CO2 de 90%",
                },
                "bark_and_organic_liquids": {
                    "mass_kg": 190,
                    "primary_recommendation": "Extraction de tanins pour colle industrielle",
                    "industrial_use_case": "Colle bois sans formaldéhyde pour panneaux agglomérés",
                },
                "stump_and_roots": {
                    "volume_m3": 0.45,
                    "artisan_or_pharmaceutical_value": "Bois sculpté pour mobilier, extraits racinaires médicinaux",
                },
            },
            "win_win_synergy_plan": {
                "logging_company_csr_benefits": {
                    "fsc_criteria_met": "Principe 5: utilisation durable des ressources forestières",
                    "gabon_law_016_compliance": "Art. 251: transformation locale des bois sur le territoire",
                    "fire_hazard_reduction_index": "Reduction de 70% du risque d'incendie local",
                },
                "community_impact_plan": {
                    "local_economic_value_creation_estimate": "Creation de 3-5 emplois locaux",
                },
            },
            "carbon_offset_metadata": {"avoided_methane_emissions_co2eq_kg": 0},
        }

    async def fake_execute(sql, *args):
        return "INSERT 0 1"

    monkeypatch.setattr(v2, "compute_residues", lambda **kwargs: _FakeResidues())
    monkeypatch.setattr(v2.rag, "query_circular_economy", fake_rag_query)
    monkeypatch.setattr(v2.groq_llm, "chat_json", fake_chat_json)
    monkeypatch.setattr(v2.db, "execute", fake_execute)

    resp = client.post(
        "/api/v2/process-scan",
        json={
            "species_scientific_name": "Aucoumea klaineana",
            "measured_dbh_cm": 62.5,
            "latitude": 0.4162,
            "longitude": 9.4541,
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()

    # Engine values passed through untouched
    assert body["residue_engine"]["total_waste_biomass_kg"] == 1275.0
    plan = body["valorization_plan"]
    # Deterministic invariants enforced over LLM output
    assert plan["analysis_summary"]["dbh_cm"] == 62.5
    assert plan["analysis_summary"]["total_waste_biomass_kg"] == 1275.0
    # 1275 kg * 0.05 CH4/kg * 28 GWP = 1785 kg CO2eq
    assert plan["carbon_offset_metadata"]["avoided_methane_emissions_co2eq_kg"] == 1785.0
    impact = plan["win_win_synergy_plan"]["community_impact_plan"]
    assert impact == {"local_economic_value_creation_estimate": "Creation de 3-5 emplois locaux"}
    assert "matched_cooperatives" not in body
    # No RAG chunks in this fake -> no references
    assert plan["references"] is None


def test_v2_references_from_rag(client, monkeypatch):
    """Retrieved RAG chunks are surfaced as deduplicated citations."""
    import types

    from app.api import v2
    from tests.test_golden_regression import install_v2_fakes

    install_v2_fakes(monkeypatch)

    async def fake_rag(**kwargs):
        return [
            types.SimpleNamespace(
                id="proto_x",
                content="protocol",
                doc_type="protocol",
                score=0.8,
                source="knowledge/protocols/residue_protocols.json",
                metadata={"legal_framework_reference": "loi_016_01"},
            ),
            types.SimpleNamespace(
                id="legal_y",
                content="legal",
                doc_type="protocol",
                score=0.7,
                source="knowledge/legal/frameworks.json",
                metadata={},
            ),
        ]

    monkeypatch.setattr(v2.rag, "query_circular_economy", fake_rag)

    resp = client.post(
        "/api/v2/process-scan",
        json={
            "species_scientific_name": "Aucoumea klaineana",
            "measured_dbh_cm": 62.5,
            "latitude": 0.4162,
            "longitude": 9.4541,
        },
    )
    assert resp.status_code == 200, resp.text
    refs = resp.json()["valorization_plan"]["references"]
    assert "knowledge/protocols/residue_protocols.json [loi_016_01]" in refs
    assert "knowledge/legal/frameworks.json" in refs


def test_select_views_priority_and_cap():
    from app.api.v1 import _norm_organ, _select_views

    assert _norm_organ("Écorce") == "bark"
    assert _norm_organ("whole") == "auto"
    assert _norm_organ(None) == "auto"

    views = [{"organ": "bark", "sharpness": 100.0} for _ in range(4)]
    views += [
        {"organ": "leaf", "sharpness": 50.0},
        {"organ": "flower", "sharpness": 10.0},
    ]
    organs = [v["organ"] for v in _select_views(views)]
    assert len(organs) == 5
    assert organs[0] == "flower"
    assert organs.count("leaf") == 1
    assert organs.count("bark") == 3


def test_v1_multi_view_uses_best_five(client, monkeypatch):
    from app.api import v1

    captured = {}
    persisted = {}

    async def fake_identify(images, organs, **kwargs):
        captured["count"] = len(images)
        captured["organs"] = list(organs)
        return _FakePlantNet()

    async def fake_validate(name, lat, lon):
        return {"valid": True, "reason": "ok", "taxon": {}, "occurrences": 5}

    async def fake_soil(lat, lon):
        return {"soil_class": "clay"}

    async def fake_fcd(lat, lon):
        return {"fcd": 0.5, "source": "mock", "competition_level": None}

    async def fake_narrative(system_prompt, user_prompt, **kwargs):
        return "narratif"

    async def fake_rag(**kwargs):
        return []

    async def fake_execute(sql, *args):
        persisted["args"] = args
        return "INSERT 0 1"

    monkeypatch.setattr(
        v1,
        "plantnet",
        type(
            "M",
            (),
            {
                "identify": staticmethod(fake_identify),
                "identify_regional": staticmethod(fake_identify),
            },
        )(),
    )
    monkeypatch.setattr(
        species_rank,
        "gbif",
        type("G", (), {"validate_species_for_location": staticmethod(fake_validate)})(),
    )
    monkeypatch.setattr(v1, "soilgrids", type("S", (), {"fetch_soil": staticmethod(fake_soil)})())
    monkeypatch.setattr(v1, "gee", type("E", (), {"canopy_density": staticmethod(fake_fcd)})())
    monkeypatch.setattr(v1.groq_llm, "chat_text", fake_narrative)
    monkeypatch.setattr(v1.rag, "query_forestry", fake_rag)
    monkeypatch.setattr(v1.db, "execute", fake_execute)
    monkeypatch.setattr(v1, "measure_dbh", lambda img, depth_m, focal_px: _FakeMeasure())

    files = [
        ("images", ("whole0.png", io.BytesIO(_png()), "image/png")),
        ("images", ("bark1.png", io.BytesIO(_png()), "image/png")),
        ("images", ("bark2.png", io.BytesIO(_png()), "image/png")),
        ("images", ("bark3.png", io.BytesIO(_png()), "image/png")),
        ("images", ("leaf1.png", io.BytesIO(_png((60, 140, 50))), "image/png")),
        ("images", ("leaf2.png", io.BytesIO(_png((60, 140, 50))), "image/png")),
        ("images", ("flower.png", io.BytesIO(_png((200, 120, 180))), "image/png")),
        ("organs", (None, "whole")),
        ("organs", (None, "bark")),
        ("organs", (None, "bark")),
        ("organs", (None, "bark")),
        ("organs", (None, "leaf")),
        ("organs", (None, "leaf")),
        ("organs", (None, "flower")),
        ("azimuths", (None, "0")),
        ("azimuths", (None, "-1")),
        ("azimuths", (None, "-1")),
        ("azimuths", (None, "-1")),
        ("azimuths", (None, "-1")),
        ("azimuths", (None, "-1")),
        ("azimuths", (None, "-1")),
        ("latitude", (None, "0.4162")),
        ("longitude", (None, "9.4541")),
        ("ar_depth_m", (None, "1.30")),
        ("focal_px", (None, "2200")),
        ("scanned_at", (None, "2026-12-01T08:00:00Z")),
    ]
    resp = client.post("/api/v1/process-scan", files=files)
    assert resp.status_code == 200, resp.text
    assert captured["count"] == 5
    assert "flower" in captured["organs"]
    assert "bark" in captured["organs"]
    # Multiple bark views are combined (median) for DBH.
    assert resp.json()["dbh_method"] == "multi_view_median"
    # Per-organ image refs + view metadata persisted as JSON payloads.
    assert '"bark"' in persisted["args"][-4]
    assert '"azimuth"' in persisted["args"][-3]
    assert persisted["args"][-2] is None
    # A scan made without network keeps the time of the phone.
    assert persisted["args"][-1].isoformat() == "2026-12-01T08:00:00+00:00"


def test_v1_requires_at_least_one_image(client):
    resp = client.post(
        "/api/v1/process-scan",
        data={"latitude": "0.4162", "longitude": "9.4541"},
    )
    assert resp.status_code == 400


def test_v2_links_registered_tree_code(client, monkeypatch):
    import types

    from app.api import v2
    from tests.test_golden_regression import install_v2_fakes

    install_v2_fakes(monkeypatch)

    # Golden fakes use a slim residues double without persist fields.
    full_residues = types.SimpleNamespace(
        species="Aucoumea klaineana",
        dbh_cm=62.5,
        height_m=32.7,
        total_agb_kg=3800.0,
        total_bgb_kg=760.0,
        volume_branches_m3=1.2,
        weight_branches_fine_kg=120.0,
        weight_branches_thick_kg=340.0,
        weight_bark_kg=190.0,
        weight_foliar_kg=160.0,
        volume_stump_m3=0.45,
        weight_stump_kg=315.0,
        weight_roots_kg=150.0,
        volume_sawdust_m3=0.12,
        total_waste_biomass_kg=1275.0,
        to_dict=lambda: {"species": "Aucoumea klaineana", "total_waste_biomass_kg": 1275.0},
    )
    monkeypatch.setattr(v2, "compute_residues", lambda **kwargs: full_residues)

    async def fake_fetch_one(sql, *args):
        if "from tree_registry" in " ".join(sql.split()).lower():
            if args[0] == "GA-2026-0001":
                return {"tree_code": "GA-2026-0001", "company_id": None}
            return None
        return None

    persisted = {}

    async def fake_execute(sql, *args):
        persisted["args"] = args
        return "INSERT 0 1"

    monkeypatch.setattr(v2.db, "fetch_one", fake_fetch_one)
    monkeypatch.setattr(v2.db, "execute", fake_execute)

    base = {
        "species_scientific_name": "Aucoumea klaineana",
        "measured_dbh_cm": 62.5,
        "latitude": 0.4162,
        "longitude": 9.4541,
    }
    resp = client.post("/api/v2/process-scan", json={**base, "tree_code": "GA-2026-0001"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["tree_code"] == "GA-2026-0001"
    assert persisted["args"][-1] == "GA-2026-0001"

    missing = client.post("/api/v2/process-scan", json={**base, "tree_code": "GA-NOPE"})
    assert missing.status_code == 404

    plain = client.post("/api/v2/process-scan", json=base)
    assert plain.status_code == 200, plain.text
    assert plain.json()["tree_code"] is None
