"""Linked documents: state of what a document rests on."""

from app.services import links


def _link(doc_type, requires, **kw):
    return {
        "doc_type": doc_type,
        "requires": requires,
        "legal_ref": "art. 1",
        "title_types": None,
        "optional": False,
        "expired_ok": False,
        "doc_label": doc_type,
        "requires_label": requires,
    } | kw


def _piece(code, status="valide", title=1, ufa=None, aac=None, title_type="CFAD"):
    return {
        "code": code,
        "status": status,
        "reference": code,
        "title_id": title,
        "ufa_id": ufa,
        "aac_id": aac,
        "title_type": title_type,
    }


def _states(piece, catalog, everything):
    return {
        r["code"]: (r["status"], r["satisfied"])
        for r in links.resolve(piece, catalog, everything)["requires"]
    }


def test_a_missing_base_document_is_reported():
    assert _states(_piece("plan"), [_link("plan", "cpaet")], []) == {"cpaet": ("manquant", False)}


def test_only_the_same_title_and_block_count():
    pao = _piece("pao", ufa=4, aac=9)
    catalog = [_link("pao", "plan_gestion")]
    assert _states(pao, catalog, [_piece("plan_gestion", title=2)])["plan_gestion"][1] is False
    assert _states(pao, catalog, [_piece("plan_gestion", ufa=5)])["plan_gestion"][1] is False
    assert _states(pao, catalog, [_piece("plan_gestion", ufa=4)])["plan_gestion"][1] is True


def test_company_documents_support_every_title():
    agrement = _piece("agrement", title=None)
    assert _states(_piece("pi"), [_link("pi", "agrement")], [agrement])["agrement"][1] is True


def test_a_provisional_step_may_expire_but_not_be_rejected():
    catalog = [_link("plan", "cpaet", expired_ok=True)]
    assert _states(_piece("plan"), catalog, [_piece("cpaet", "expire")])["cpaet"][1] is True
    assert _states(_piece("plan"), catalog, [_piece("cpaet", "rejete")])["cpaet"][1] is False


def test_a_link_only_applies_to_its_title_types():
    catalog = [_link("pao", "plan_gestion", title_types=["CFAD", "PFA"])]
    assert _states(_piece("pao", title_type="FC"), catalog, []) == {}


def test_an_optional_document_is_never_an_alert():
    assert _states(_piece("cpaet"), [_link("cpaet", "explo", optional=True)], []) == {
        "explo": ("manquant", True)
    }


def test_the_best_version_counts_and_dependents_are_listed():
    everything = [_piece("base", "rejete"), _piece("base"), _piece("child", "soumis")]
    catalog = [_link("child", "base")]
    assert _states(_piece("child"), catalog, everything)["base"] == ("valide", True)
    linked = links.resolve(_piece("base"), catalog, everything)
    assert [d["code"] for d in linked["required_by"]] == ["child"]
