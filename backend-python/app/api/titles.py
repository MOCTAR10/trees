"""Forest titles, UFA, AAC and harvest authorizations (Loi 016/01).

Title lifecycle, by type (``services/title_rules.py``): CFAD demande → exploration →
provisoire (CPAET) → actif (convention définitive); PFA and PGG demande → actif; FC by its
management convention. Every date is read on the document, never made on the day of the click.
Annual operations (company-driven on its own title): prepare → soumettre PAO
(soumis) → autoriser (PAO conforme) → permis annuel téléversé et vérifié → ouvrir → fermer.
"""

from datetime import UTC, date, datetime, time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from app.api.organizations import require_org
from app.core.deps import require_roles
from app.services import conventions, db, dme, pdf_report, proofs, title_rules

router = APIRouter()

_AAC_STATUSES = ("prepare", "soumis", "autorise", "ouvert", "ferme")


#: Forest domain of each title type (Loi 016/01): concessions and associated
#: permits lie in the permanent domain, gré-à-gré permits and community forests
#: in the rural domain — the default when no zone is given (*à valider par le métier*).
TITLE_ZONES = {"CFAD": "permanent", "PFA": "permanent", "PGG": "rural", "FC": "rural"}


class TitleIn(BaseModel):
    title_type: Literal["CFAD", "PFA", "PGG", "FC"]
    reference: str | None = None
    zone: Literal["permanent", "rural"] | None = None
    surface_ha: float | None = Field(None, gt=0)

    def resolved_zone(self) -> str:
        return self.zone or TITLE_ZONES[self.title_type]


class TitleDecisionIn(BaseModel):
    decision: Literal["exploration", "provisoire", "actif", "rejete", "retire"]
    motif: str | None = None
    #: Read on the act: number and date of the grant, or first and last day of the exploration.
    reference: str | None = None
    issued_at: date | None = None
    valid_from: date | None = None
    valid_to: date | None = None


class UnitIn(BaseModel):
    label: str = Field(..., min_length=1)
    surface_ha: float | None = Field(None, gt=0)
    plan_amenagement_ref: str | None = None


class AacIn(BaseModel):
    label: str = Field(..., min_length=1)
    campaign_year: int | None = Field(None, ge=2000, le=2100)
    surface_ha: float | None = Field(None, gt=0)
    possibility_m3: float | None = Field(None, gt=0)
    origin: Literal["plan_amenagement", "cpaet_provisoire"] = "plan_amenagement"


class AacActionIn(BaseModel):
    action: Literal["soumettre_pao", "autoriser", "ouvrir", "fermer", "rejeter"]
    pao_reference: str | None = None
    motif: str | None = None
    #: Real day the AAC was opened or closed.
    on: date | None = None


class AuthorizationIn(BaseModel):
    authorization_type: Literal[
        "certificat_assiette", "permis_annuel_operations", "certificat_vente_coupe", "cae"
    ] = "permis_annuel_operations"
    reference: str | None = None
    issued_at: date | None = None
    valid_from: date | None = None
    valid_to: date | None = None
    plan_document_id: int | None = None


class AuthorizationDecisionIn(BaseModel):
    decision: Literal["delivre", "rejete"]
    motif: str | None = None


class DmeEntryIn(BaseModel):
    species_scientific_name: str = Field(..., min_length=1)
    dme_cm: float = Field(..., gt=0, le=400)
    source: str | None = None


class UfaDmeIn(BaseModel):
    entries: list[DmeEntryIn] = Field(..., min_length=1, max_length=500)


class ConventionDecisionIn(BaseModel):
    status: Literal["active", "expiree", "resiliee"]
    motif: str | None = None


class StudyIn(BaseModel):
    study_type: Literal["ppf", "eie"]
    reference: str = Field(..., min_length=1)
    authority: str | None = None
    conducted_at: date | None = None
    valid_from: date | None = None
    valid_to: date | None = None


class StudyDecisionIn(BaseModel):
    decision: Literal["valide", "rejete"]
    motif: str | None = None


# An environmental study whose validity has lapsed is shown as expired
# without mutating the stored row (same read-time derivation as certifications).
_STUDY_STATUS_EXPR = (
    "CASE WHEN s.status = 'valide' AND s.valid_to IS NOT NULL"
    " AND s.valid_to < CURRENT_DATE THEN 'expire' ELSE s.status END"
)

_STUDY_SELECT = (
    "SELECT s.id, s.title_id, s.study_type, s.reference, s.authority, s.conducted_at,"
    " s.valid_from, s.valid_to, s.certificate_ref, s.certificate_issued_at,"
    " s.certificate_issued_by, s.certificate_document_id, s.decision_motif, s.submitted_by, s.decided_by, s.decided_at,"
    f" {_STUDY_STATUS_EXPR} AS status,"
    " t.title_type, t.reference AS title_ref, t.holder_org_id, o.name AS org_name"
    " FROM environmental_studies s"
    " JOIN forest_titles t ON t.id = s.title_id"
    " LEFT JOIN organizations o ON o.id = t.holder_org_id"
)

_CONVENTION_SELECT = (
    "SELECT c.id, c.title_id, c.convention_type, c.reference, c.signed_at, c.start_date,"
    " c.end_date, c.surface_ha, c.status, c.attestation_ref, c.attestation_issued_at,"
    " c.attestation_issued_by, c.document_id, c.attestation_document_id, c.decision_motif, c.decided_by, c.decided_at, c.created_at,"
    " t.title_type, t.reference AS title_ref, t.holder_org_id, o.name AS org_name"
    " FROM title_conventions c"
    " JOIN forest_titles t ON t.id = c.title_id"
    " LEFT JOIN organizations o ON o.id = t.holder_org_id"
)

_AUTH_SELECT = (
    "SELECT aa.id, aa.aac_id, aa.authorization_type, aa.reference, aa.issued_by,"
    " aa.issued_at, aa.valid_from, aa.valid_to, aa.verified_at, aa.plan_document_id, aa.status, aa.decision_motif,"
    " aa.created_at, a.label AS aac_label, t.id AS title_id, t.reference AS title_ref,"
    " t.holder_org_id, o.name AS org_name"
    " FROM aac_authorizations aa"
    " JOIN annual_cut_blocks a ON a.id = aa.aac_id"
    " JOIN management_units u ON u.id = a.ufa_id"
    " JOIN forest_titles t ON t.id = u.title_id"
    " LEFT JOIN organizations o ON o.id = t.holder_org_id"
)


async def _owner_of_aac(aac_id: int) -> tuple[int, dict] | None:
    row = await db.fetch_one(
        "SELECT a.id, a.status, a.pao_reference, a.ufa_id, a.opened_at, t.holder_org_id"
        " FROM annual_cut_blocks a"
        " JOIN management_units u ON u.id = a.ufa_id"
        " JOIN forest_titles t ON t.id = u.title_id"
        " WHERE a.id = $1",
        aac_id,
    )
    if row is None:
        return None
    return row["holder_org_id"], dict(row)


async def _owner_of_ufa(ufa_id: int) -> tuple[int, dict] | None:
    row = await db.fetch_one(
        "SELECT u.id, u.title_id, u.label, u.surface_ha, t.holder_org_id"
        " FROM management_units u"
        " JOIN forest_titles t ON t.id = u.title_id"
        " WHERE u.id = $1",
        ufa_id,
    )
    if row is None:
        return None
    return row["holder_org_id"], dict(row)


@router.post("", status_code=201)
async def request_title(body: TitleIn, user: dict = Depends(require_roles("company"))):
    org_id = require_org(user)
    await title_rules.check_holder(org_id, body.title_type)
    row = await db.fetch_one(
        """
        INSERT INTO forest_titles (title_type, reference, holder_org_id, zone, surface_ha,
                                   status, created_by)
        VALUES ($1, $2, $3, $4, $5, 'demande', $6)
        RETURNING id, title_type, reference, status, created_at
        """,
        body.title_type,
        body.reference,
        org_id,
        body.resolved_zone(),
        body.surface_ha,
        user["id"],
    )
    return dict(row)


class TitleRegisterIn(TitleIn):
    holder_org_id: int
    status: Literal["demande", "exploration", "provisoire", "actif"] = "actif"
    province_code: str | None = None
    grant_ref: str | None = None
    grant_date: date | None = None


class TitleProvinceIn(BaseModel):
    province_code: str | None = None


@router.post("/register", status_code=201)
async def register_title(body: TitleRegisterIn, admin: dict = Depends(require_roles("admin"))):
    """The Ministry records a title itself (existing title, attribution by decree…)."""
    org = await db.fetch_one("SELECT id FROM organizations WHERE id = $1", body.holder_org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation introuvable")
    if body.province_code and not await db.fetch_one(
        "SELECT code FROM admin_areas WHERE code = $1", body.province_code
    ):
        raise HTTPException(status_code=404, detail="Province inconnue")
    if body.status not in title_rules.REGISTRABLE[body.title_type]:
        raise HTTPException(
            status_code=400,
            detail=f"Un titre {body.title_type} ne passe pas par l'étape « {body.status} »"
            f" ({title_rules.LEGAL_BASIS[body.title_type]})",
        )
    await title_rules.check_holder(body.holder_org_id, body.title_type)
    row = await db.fetch_one(
        """
        INSERT INTO forest_titles (title_type, reference, holder_org_id, zone, surface_ha, status,
                                   created_by, decided_by, decided_at, province_code, grant_ref,
                                   grant_date)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $7, now(), $8, $9, $10)
        RETURNING id, title_type, reference, status, holder_org_id, province_code, created_at
        """,
        body.title_type,
        body.reference,
        body.holder_org_id,
        body.resolved_zone(),
        body.surface_ha,
        body.status,
        admin["id"],
        body.province_code,
        body.grant_ref,
        body.grant_date,
    )
    return dict(row)


@router.post("/{title_id}/province")
async def set_title_province(
    title_id: int, body: TitleProvinceIn, _admin: dict = Depends(require_roles("admin"))
):
    """Set (or clear, to fall back on the geometry) the province of a title."""
    if body.province_code and not await db.fetch_one(
        "SELECT code FROM admin_areas WHERE code = $1", body.province_code
    ):
        raise HTTPException(status_code=404, detail="Province inconnue")
    row = await db.fetch_one(
        "UPDATE forest_titles SET province_code = $2 WHERE id = $1 RETURNING id, province_code",
        title_id,
        body.province_code,
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    return dict(row)


@router.get("")
async def list_titles(user: dict = Depends(require_roles("company", "admin"))):
    if user["role"] == "admin":
        org_id_filter = ""
        org_id = None
    else:
        org_id_filter = " WHERE holder_org_id = $1"
        org_id = require_org(user)
    rows = await db.fetch_all(
        "SELECT id, title_type, reference, holder_org_id, zone, surface_ha, status,"
        " exploration_start, exploration_end, cpaet_start, cpaet_end,"
        " pa_approved_at, grant_ref, grant_date, created_at"
        f" FROM forest_titles{org_id_filter} ORDER BY created_at DESC",
        *([org_id] if org_id is not None else []),
    )
    return [dict(r) for r in rows]


@router.get("/{title_id}")
async def get_title(title_id: int, user: dict = Depends(require_roles("company", "admin"))):
    row = await db.fetch_one("SELECT * FROM forest_titles WHERE id = $1", title_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if user["role"] == "company" and row["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    return dict(row)


@router.get("/{title_id}/units")
async def list_units(
    title_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    title = await db.fetch_one("SELECT holder_org_id FROM forest_titles WHERE id = $1", title_id)
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if user["role"] == "company" and title["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    rows = await db.fetch_all(
        "SELECT id, title_id, label, surface_ha, plan_amenagement_ref,"
        " pa_approved_at, pa_expiry, plan_gestion_ref, rotation_years, created_at"
        " FROM management_units WHERE title_id = $1 ORDER BY label",
        title_id,
    )
    return [dict(r) for r in rows]


def _exploration_dates(body: TitleDecisionIn) -> tuple[date, date]:
    """Dates read on the exploration authorization, twelve months apart at most (art. 107)."""
    start, end = body.valid_from, body.valid_to
    if start is None or end is None:
        raise HTTPException(
            status_code=400,
            detail="Indiquez les dates de début et de fin lues sur l'autorisation d'exploration",
        )
    if end < start:
        raise HTTPException(status_code=400, detail="La date de fin précède la date de début")
    if end > title_rules.after_months(start, title_rules.EXPLORATION_MAX_MONTHS):
        raise HTTPException(
            status_code=409,
            detail="Une autorisation d'exploration dure 12 mois au plus (loi 016/01 art. 107)",
        )
    return start, end


@router.patch("/{title_id}")
async def decide_title(
    title_id: int,
    body: TitleDecisionIn,
    admin: dict = Depends(require_roles("admin")),
):
    current = await db.fetch_one("SELECT * FROM forest_titles WHERE id = $1", title_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if (
        body.decision in ("provisoire", "actif")
        and current["title_type"] in conventions.TITLES_WITH_CONVENTION
        and current["status"] in ("exploration", "provisoire")
    ):
        raise HTTPException(
            status_code=409,
            detail="Le titre change de statut quand le Ministère vérifie la convention"
            " téléversée par l'entreprise",
        )
    allowed = title_rules.TRANSITIONS[current["title_type"]].get(current["status"], set())
    if body.decision not in allowed:
        raise HTTPException(
            status_code=409,
            detail=f"Transition {current['status']} → {body.decision} impossible",
        )
    if body.decision in ("rejete", "retire") and not (body.motif or "").strip():
        raise HTTPException(status_code=400, detail="Motif obligatoire pour un rejet ou un retrait")
    if body.decision not in ("rejete", "retire"):
        await title_rules.check_holder(current["holder_org_id"], current["title_type"])
    sets = ["status = $1", "decided_by = $2", "decided_at = now()", "decision_motif = $3"]
    values: list = [body.decision, admin["id"], body.motif]
    if body.decision == "exploration":
        await proofs.require_file("title", title_id)
        start, end = _exploration_dates(body)
        sets.extend(["exploration_start = $4", "exploration_end = $5"])
        values.extend([start, end])
    elif body.decision == "actif":
        await proofs.require_file("title", title_id)
        if not (body.reference or "").strip() or body.issued_at is None:
            raise HTTPException(
                status_code=400, detail="Indiquez le numéro et la date lus sur l'acte d'attribution"
            )
        if body.issued_at > date.today():
            raise HTTPException(status_code=400, detail="La date de l'acte est dans le futur")
        sets.extend(["grant_ref = $4", "grant_date = $5"])
        values.extend([body.reference.strip(), body.issued_at])
    values.append(title_id)
    row = await db.fetch_one(
        f"UPDATE forest_titles SET {', '.join(sets)} WHERE id = ${len(values)}"
        " RETURNING id, title_type, reference, status",
        *values,
    )
    return dict(row)


@router.post("/{title_id}/units", status_code=201)
async def create_unit(
    title_id: int,
    body: UnitIn,
    admin: dict = Depends(require_roles("admin")),
):
    title = await db.fetch_one("SELECT id FROM forest_titles WHERE id = $1", title_id)
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    row = await db.fetch_one(
        """
        INSERT INTO management_units (title_id, label, surface_ha, plan_amenagement_ref)
        VALUES ($1, $2, $3, $4)
        RETURNING id, title_id, label
        """,
        title_id,
        body.label,
        body.surface_ha,
        body.plan_amenagement_ref,
    )
    return dict(row)


@router.post("/units/{ufa_id}/aacs", status_code=201)
async def create_aac(
    ufa_id: int,
    body: AacIn,
    admin: dict = Depends(require_roles("admin")),
):
    ufa = await db.fetch_one("SELECT id FROM management_units WHERE id = $1", ufa_id)
    if ufa is None:
        raise HTTPException(status_code=404, detail="UFA introuvable")
    row = await db.fetch_one(
        """
        INSERT INTO annual_cut_blocks
            (ufa_id, label, campaign_year, surface_ha, possibility_m3, origin, status)
        VALUES ($1, $2, $3, $4, $5, $6, 'prepare')
        RETURNING id, ufa_id, label, status
        """,
        ufa_id,
        body.label,
        body.campaign_year,
        body.surface_ha,
        body.possibility_m3,
        body.origin,
    )
    return dict(row)


@router.get("/units/{ufa_id}/aacs")
async def list_aacs(
    ufa_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    rows = await db.fetch_all(
        "SELECT id, ufa_id, label, campaign_year, surface_ha, possibility_m3, origin, status,"
        " pao_reference, pao_submitted_at, pao_decision, pao_motif"
        " FROM annual_cut_blocks WHERE ufa_id = $1"
        " ORDER BY campaign_year NULLS LAST, label",
        ufa_id,
    )
    out = [dict(r) for r in rows]
    if user["role"] == "company":
        org_id = require_org(user)
        owned = await db.fetch_one(
            "SELECT t.holder_org_id FROM management_units u JOIN forest_titles t ON t.id = u.title_id"
            " WHERE u.id = $1",
            ufa_id,
        )
        if owned is None or owned["holder_org_id"] != org_id:
            raise HTTPException(status_code=403, detail="UFA d'une autre organisation")
    return out


def _dme_payload(ufa: dict, entries: list[dict]) -> dict:
    return {
        "ufa_id": ufa["id"],
        "title_id": ufa["title_id"],
        "label": ufa["label"],
        "entries": entries,
    }


@router.get("/units/{ufa_id}/dme")
async def list_ufa_dme(
    ufa_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    """Effective DME matrix for a UFA: the values of the UFA over the administrative ones."""
    owner = await _owner_of_ufa(ufa_id)
    if owner is None:
        raise HTTPException(status_code=404, detail="UFA introuvable")
    if user["role"] == "company" and owner[0] != require_org(user):
        raise HTTPException(status_code=403, detail="UFA d'une autre organisation")
    return _dme_payload(owner[1], await dme.effective_for_ufa(ufa_id))


@router.put("/units/{ufa_id}/dme")
async def set_ufa_dme(
    ufa_id: int,
    body: UfaDmeIn,
    admin: dict = Depends(require_roles("admin")),
):
    """Fix the official DME for one or several species of a UFA (art. 124)."""
    owner = await _owner_of_ufa(ufa_id)
    if owner is None:
        raise HTTPException(status_code=404, detail="UFA introuvable")
    entries = [entry.model_dump() for entry in body.entries]
    lowered = dme.unjustified(entries)
    if lowered:
        raise HTTPException(
            status_code=409,
            detail=f"Sous le DME administratif : {', '.join(lowered)}. Citez le plan d'aménagement"
            " qui justifie une reconstitution voisine de 100 % (décret 689/2004 art. 38)",
        )
    await dme.upsert(ufa_id, entries, admin["id"])
    return _dme_payload(owner[1], await dme.effective_for_ufa(ufa_id))


@router.delete("/units/{ufa_id}/dme/{species}")
async def clear_ufa_dme(
    ufa_id: int,
    species: str,
    admin: dict = Depends(require_roles("admin")),
):
    """Drop a UFA-specific DME so the administrative one applies again."""
    owner = await _owner_of_ufa(ufa_id)
    if owner is None:
        raise HTTPException(status_code=404, detail="UFA introuvable")
    await dme.remove_override(ufa_id, species)
    return _dme_payload(owner[1], await dme.effective_for_ufa(ufa_id))


async def _require_verified_authorization(aac_id: int) -> None:
    """The company uploads the permit it received; the AAC opens once it is verified."""
    row = await db.fetch_one(
        "SELECT id FROM aac_authorizations WHERE aac_id = $1 AND status = 'delivre'"
        " AND (valid_to IS NULL OR valid_to >= CURRENT_DATE) LIMIT 1",
        aac_id,
    )
    if row is None:
        raise HTTPException(
            status_code=409,
            detail="L'AAC s'ouvre après vérification de l'autorisation de mise en exploitation (AME)"
            " téléversée par l'entreprise",
        )


#: Annual cut blocks open at the same time in a UFA (décret 689/2004 art. 41).
_MAX_OPEN_AAC = 3


def _real_day(on: date | None, aac: dict, action: str) -> datetime:
    """The day the AAC was really opened or closed, given by the Ministry."""
    if on is None:
        what = "d'ouverture" if action == "ouvrir" else "de fermeture"
        raise HTTPException(status_code=400, detail=f"Indiquez la date réelle {what} de l'AAC")
    if on > date.today():
        raise HTTPException(status_code=400, detail="Cette date est dans le futur")
    opened = aac.get("opened_at")
    if action == "fermer" and opened is not None and on < opened.date():
        raise HTTPException(status_code=400, detail="La fermeture précède l'ouverture de l'AAC")
    return datetime.combine(on, time(12), UTC)


async def _require_open_slot(ufa_id: int) -> None:
    row = await db.fetch_one(
        "SELECT count(*) AS n FROM annual_cut_blocks WHERE ufa_id = $1 AND status = 'ouvert'",
        ufa_id,
    )
    if row is not None and row["n"] >= _MAX_OPEN_AAC:
        raise HTTPException(
            status_code=409,
            detail="Trois AAC sont déjà ouvertes dans cette UFA : fermez-en une d'abord"
            " (décret 689/2004 art. 41)",
        )


@router.patch("/aacs/{aac_id}")
async def act_on_aac(
    aac_id: int,
    body: AacActionIn,
    user: dict = Depends(require_roles("company", "admin")),
):
    owned = await _owner_of_aac(aac_id)
    if owned is None:
        raise HTTPException(status_code=404, detail="AAC introuvable")
    owner_org_id, aac = owned
    if user["role"] == "admin":
        can = {
            "autoriser": aac["status"] == "soumis",
            "ouvrir": aac["status"] == "autorise",
            "fermer": aac["status"] == "ouvert",
            "rejeter": aac["status"] == "soumis",
        }
        if body.action not in can or not can[body.action]:
            raise HTTPException(
                status_code=409,
                detail=f"Action '{body.action}' impossible sur l'AAC {aac['status']}",
            )
    else:
        org_id = require_org(user)
        if owner_org_id != org_id:
            raise HTTPException(status_code=403, detail="AAC d'une autre organisation")
        if body.action != "soumettre_pao" or aac["status"] != "prepare":
            raise HTTPException(
                status_code=409,
                detail="Une entreprise ne peut que soumettre un PAO sur une AAC 'prepare'",
            )
        if not body.pao_reference:
            raise HTTPException(status_code=400, detail="pao_reference requis")

    motif = (body.motif or "").strip() or None
    if body.action == "soumettre_pao":
        row = await db.fetch_one(
            "UPDATE annual_cut_blocks SET status = 'soumis', pao_reference = $1, pao_submitted_at = now()"
            " WHERE id = $2 RETURNING id, status, pao_reference",
            body.pao_reference,
            aac_id,
        )
    elif body.action == "autoriser":
        await proofs.require_file("pao", aac_id)
        row = await db.fetch_one(
            "UPDATE annual_cut_blocks SET status = 'autorise', pao_decision = 'autorise',"
            " pao_motif = $2, pao_decided_at = now(), pao_decided_by = $3"
            " WHERE id = $1 RETURNING id, status",
            aac_id,
            motif,
            user["id"],
        )
    elif body.action == "rejeter":
        if motif is None:
            raise HTTPException(
                status_code=400, detail="Le rejet d'un PAO doit être motivé (loi 016/01 art. 52)"
            )
        await proofs.supersede("pao", aac_id)
        row = await db.fetch_one(
            "UPDATE annual_cut_blocks SET status = 'prepare', pao_reference = NULL,"
            " pao_decision = 'rejete', pao_motif = $2, pao_decided_at = now(), pao_decided_by = $3"
            " WHERE id = $1 RETURNING id, status, pao_motif",
            aac_id,
            motif,
            user["id"],
        )
    else:
        day = _real_day(body.on, aac, body.action)
        if body.action == "ouvrir":
            await _require_verified_authorization(aac_id)
            await _require_open_slot(aac["ufa_id"])
        new_status, stamp = {"ouvrir": ("ouvert", "opened_at"), "fermer": ("ferme", "closed_at")}[
            body.action
        ]
        row = await db.fetch_one(
            f"UPDATE annual_cut_blocks SET status = '{new_status}', {stamp} = $2 WHERE id = $1"
            f" RETURNING id, status, {stamp}",
            aac_id,
            day,
        )
    return dict(row)


# ───────────────────────── Autorisation d'exploiter ─────────────────────────
# The four TTP authorizations (certificat d'assiette, PAO, certificat de vente
# de coupe, CAE) that let a company legally harvest an AAC (art. 14). The company
# uploads the one it received (soumis); the Ministry verifies it.


async def _owner_of_authorization(auth_id: int) -> tuple[int, dict] | None:
    row = await db.fetch_one(f"{_AUTH_SELECT} WHERE aa.id = $1", auth_id)
    if row is None:
        return None
    return row["holder_org_id"], dict(row)


@router.get("/aacs/{aac_id}/authorizations")
async def list_authorizations(
    aac_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    owned = await _owner_of_aac(aac_id)
    if owned is None:
        raise HTTPException(status_code=404, detail="AAC introuvable")
    owner_org_id, _ = owned
    if user["role"] == "company" and owner_org_id != require_org(user):
        raise HTTPException(status_code=403, detail="AAC d'une autre organisation")
    rows = await db.fetch_all(
        f"{_AUTH_SELECT} WHERE aa.aac_id = $1 ORDER BY aa.created_at DESC",
        aac_id,
    )
    return [dict(r) for r in rows]


@router.post("/aacs/{aac_id}/authorizations", status_code=201)
async def request_authorization(
    aac_id: int,
    body: AuthorizationIn,
    user: dict = Depends(require_roles("company")),
):
    org_id = require_org(user)
    owned = await _owner_of_aac(aac_id)
    if owned is None:
        raise HTTPException(status_code=404, detail="AAC introuvable")
    if owned[0] != org_id:
        raise HTTPException(status_code=403, detail="AAC d'une autre organisation")
    if not (body.reference or "").strip():
        raise HTTPException(status_code=400, detail="La référence de l'autorisation est requise")
    if body.valid_from and body.valid_to and body.valid_to < body.valid_from:
        raise HTTPException(status_code=400, detail="La date de fin précède la date de début")
    row = await db.fetch_one(
        """
        INSERT INTO aac_authorizations
            (aac_id, authorization_type, reference, valid_from, valid_to,
             plan_document_id, issued_at, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'soumis')
        RETURNING id, aac_id, authorization_type, reference, issued_at, valid_from, valid_to,
                  plan_document_id, status, decision_motif, created_at
        """,
        aac_id,
        body.authorization_type,
        body.reference,
        body.valid_from,
        body.valid_to,
        body.plan_document_id,
        body.issued_at,
    )
    return dict(row)


@router.patch("/authorizations/{auth_id}")
async def decide_authorization(
    auth_id: int,
    body: AuthorizationDecisionIn,
    admin: dict = Depends(require_roles("admin")),
):
    if body.decision == "rejete" and not body.motif:
        raise HTTPException(status_code=400, detail="Motif de rejet requis")
    current = await db.fetch_one(f"{_AUTH_SELECT} WHERE aa.id = $1", auth_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Autorisation introuvable")
    if body.decision == "delivre":
        await proofs.require_file("authorization", auth_id)
    row = await db.fetch_one(
        "UPDATE aac_authorizations SET status = $1, decision_motif = $2,"
        " verified_by = $3, verified_at = now()"
        " WHERE id = $4 RETURNING id, aac_id, status, decision_motif, issued_at, verified_at",
        body.decision,
        body.motif,
        admin["id"],
        auth_id,
    )
    return dict(row)


@router.get("/authorizations/{auth_id}/pdf")
async def authorization_pdf(
    auth_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    current = await _owner_of_authorization(auth_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Autorisation introuvable")
    if user["role"] == "company" and current[0] != require_org(user):
        raise HTTPException(status_code=403, detail="Autorisation d'une autre organisation")
    data = current[1]
    pdf = pdf_report.render_authorization_pdf(data, data.get("org_name"))
    return Response(content=pdf, media_type="application/pdf")


# ───────────────── Conventions & attestation de conformité ─────────────────
# The acts that confer the right to harvest (Loi 016/01 art. 106 to 110). They
# are delivered outside the application, uploaded by the company and recorded by
# ``services/conventions.py`` when the Ministry verifies the document. Here: read,
# summary sheet, and closing by the Ministry.


async def _owner_of_convention(title_id: int, convention_id: int) -> dict | None:
    row = await db.fetch_one(
        f"{_CONVENTION_SELECT} WHERE c.id = $1 AND c.title_id = $2",
        convention_id,
        title_id,
    )
    return dict(row) if row else None


@router.get("/{title_id}/conventions")
async def list_conventions(
    title_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    title = await db.fetch_one(
        "SELECT id, holder_org_id FROM forest_titles WHERE id = $1", title_id
    )
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if user["role"] == "company" and title["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    rows = await db.fetch_all(
        f"{_CONVENTION_SELECT} WHERE c.title_id = $1 ORDER BY c.created_at DESC",
        title_id,
    )
    return [dict(r) for r in rows]


@router.patch("/{title_id}/conventions/{convention_id}")
async def decide_convention(
    title_id: int,
    convention_id: int,
    body: ConventionDecisionIn,
    admin: dict = Depends(require_roles("admin")),
):
    if body.status in ("expiree", "resiliee") and not body.motif:
        raise HTTPException(status_code=400, detail="Motif requis pour clore une convention")
    current = await _owner_of_convention(title_id, convention_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Convention introuvable")
    row = await db.fetch_one(
        "UPDATE title_conventions SET status = $1, decision_motif = $2, decided_by = $3,"
        " decided_at = now() WHERE id = $4"
        " RETURNING id, title_id, convention_type, status, decision_motif",
        body.status,
        body.motif,
        admin["id"],
        convention_id,
    )
    result = dict(row)
    # A convention définitive that stops being in force drops the title back
    # to provisoire; the provisoire convention governs again.
    if current["convention_type"] == "definitive" and body.status != "active":
        title = await db.fetch_one("SELECT status FROM forest_titles WHERE id = $1", title_id)
        if title is not None and title["status"] == "actif":
            await db.execute(
                "UPDATE forest_titles SET status = 'provisoire' WHERE id = $1", title_id
            )
            result["title_status"] = "provisoire"
    return result


@router.get("/{title_id}/conventions/{convention_id}/pdf")
async def convention_pdf(
    title_id: int,
    convention_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    current = await _owner_of_convention(title_id, convention_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Convention introuvable")
    if user["role"] == "company" and current["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Convention d'une autre organisation")
    pdf = pdf_report.render_convention_pdf(current, current.get("org_name"))
    return Response(content=pdf, media_type="application/pdf")


# ───────────────────── Études environnementales (PPF / EIE) ─────────────────
# An environmental assessment is a precondition to producing a concession: the
# operator deposits a PPF (Plan de Protection de la Faune, DGFAP) or an EIE
# (Étude d'Impact Environnemental, DGE, Loi 007/2014) for a title; the Ministry
# approves it (or rejects it, motivated) and issues the certificat de
# conformité once the study is validated. A validated study lapses to 'expire'
# once valid_to has passed (derived at read, like certifications and tax dues).


async def _owner_of_study(title_id: int, study_id: int) -> dict | None:
    row = await db.fetch_one(
        f"{_STUDY_SELECT} WHERE s.id = $1 AND s.title_id = $2", study_id, title_id
    )
    if row is None:
        return None
    return dict(row)


@router.get("/{title_id}/studies")
async def list_studies(
    title_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    title = await db.fetch_one("SELECT holder_org_id FROM forest_titles WHERE id = $1", title_id)
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if user["role"] == "company" and title["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    rows = await db.fetch_all(
        f"{_STUDY_SELECT} WHERE s.title_id = $1 ORDER BY s.created_at DESC",
        title_id,
    )
    return [dict(r) for r in rows]


@router.post("/{title_id}/studies", status_code=201)
async def deposit_study(
    title_id: int,
    body: StudyIn,
    user: dict = Depends(require_roles("company")),
):
    org_id = require_org(user)
    title = await db.fetch_one("SELECT holder_org_id FROM forest_titles WHERE id = $1", title_id)
    if title is None:
        raise HTTPException(status_code=404, detail="Titre introuvable")
    if title["holder_org_id"] != org_id:
        raise HTTPException(status_code=403, detail="Titre d'une autre organisation")
    row = await db.fetch_one(
        """
        INSERT INTO environmental_studies
            (title_id, study_type, reference, authority, conducted_at, valid_from,
             valid_to, status, submitted_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'soumis', $8)
        RETURNING id, title_id, study_type, reference, authority, conducted_at,
                  valid_from, valid_to, status, certificate_ref, decision_motif, created_at
        """,
        title_id,
        body.study_type,
        body.reference,
        body.authority,
        body.conducted_at,
        body.valid_from,
        body.valid_to,
        user["id"],
    )
    return dict(row)


@router.patch("/{title_id}/studies/{study_id}")
async def decide_study(
    title_id: int,
    study_id: int,
    body: StudyDecisionIn,
    admin: dict = Depends(require_roles("admin")),
):
    if body.decision == "rejete" and not body.motif:
        raise HTTPException(status_code=400, detail="Motif requis pour un rejet")
    current = await _owner_of_study(title_id, study_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Étude introuvable")
    if body.decision == "valide":
        await proofs.require_file("study", study_id)
    row = await db.fetch_one(
        "UPDATE environmental_studies SET status = $1, decision_motif = $2,"
        " decided_by = $3, decided_at = now() WHERE id = $4"
        " RETURNING id, title_id, study_type, status, decision_motif, decided_at",
        body.decision,
        body.motif,
        admin["id"],
        study_id,
    )
    return dict(row)


@router.get("/{title_id}/studies/{study_id}/pdf")
async def study_pdf(
    title_id: int,
    study_id: int,
    user: dict = Depends(require_roles("company", "admin")),
):
    current = await _owner_of_study(title_id, study_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Étude introuvable")
    if user["role"] == "company" and current["holder_org_id"] != require_org(user):
        raise HTTPException(status_code=403, detail="Étude d'une autre organisation")
    pdf = pdf_report.render_environmental_study_pdf(current, current.get("org_name"))
    return Response(content=pdf, media_type="application/pdf")
