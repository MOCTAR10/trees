"""Shared test configuration.

get_settings() is lru_cached process-wide, so a value read in one test would
leak into the next and defeat monkeypatch.setenv. Reset it around every test.
"""

import pytest

from app.config import get_settings
from app.services import forest_watch, gee, proofs, soilgrids


def pytest_configure(config):
    config.addinivalue_line("markers", "real_proofs: exercise the real proof-file rules")


@pytest.fixture(autouse=True)
def _reset_settings_cache(monkeypatch):
    # A developer .env may enable the scanner AI; tests never load real models.
    monkeypatch.setenv("AI_MODELS_ENABLED", "false")
    monkeypatch.setenv("SCAN_MEDIA_DIR", "")
    monkeypatch.setenv("GFW_API_KEY", "")
    get_settings.cache_clear()
    soilgrids.clear_cache()
    gee.clear_cache()
    forest_watch.clear_cache()
    yield
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def _records_carry_their_file(request, monkeypatch):
    """The in-memory databases know no proof file: tests/test_proofs.py covers the rule."""
    if request.node.get_closest_marker("real_proofs"):
        return

    async def yes(*_args):
        return True

    async def none(*_args):
        return []

    monkeypatch.setattr(proofs, "has_file", yes)
    monkeypatch.setattr(proofs, "supersede", none)
    monkeypatch.setattr(proofs, "list_files", none)
