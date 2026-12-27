"""Legal deadlines, derived at read time from dates already in the database.

* An AAC may stay open **3 years** at most (décret 689/2004, art. 41) — counted from
  ``annual_cut_blocks.opened_at``.
* The **annual statement** of year *Y* is due on **31 March of Y+1** (art. 50 and 137).
  It is owed by every holder of a title in force before 1 January of *Y+1*
  (grant date, else creation date) and by any organisation that felled in *Y*;
  a filing is a row of ``statement_filings``.
* The **carnet de chantier** of year *Y* is handed in by **31 January of Y+1** (art. 133) and
  the **quarterly statement** by the end of the month after the quarter (art. 136 and 230).
* The administration answers a PAO in **2 months** (art. 52) and a management plan in
  **3 months** (art. 44): its silence means acceptance.
* Authorisations and legal documents nearing their end date are announced.

Durations are the law's; the notice windows are settings — *à valider par le métier*.
"""

from datetime import date, timedelta

from app.services import db, title_rules

AAC_MAX_OPEN_YEARS = 3
AAC_NOTICE_DAYS = 90
STATEMENT_DUE_MONTH_DAY = (3, 31)
LOGBOOK_DUE_MONTH_DAY = (1, 31)
#: Months the law gives the administration, and the article.
ANSWER_DELAYS = {"pao": (2, "Loi 016/01 art. 52"), "plan_gestion": (3, "Loi 016/01 art. 44")}
ANSWER_NOTICE_DAYS = 15
AUTHORIZATION_NOTICE_DAYS = 30
DOCUMENT_NOTICE_DAYS = 60


def statement_due(year: int) -> date:
    """Deadline of the annual statement of ``year``."""
    month, day = STATEMENT_DUE_MONTH_DAY
    return date(year + 1, month, day)


def aac_deadline(opened_at) -> date | None:
    if opened_at is None:
        return None
    start = opened_at.date() if hasattr(opened_at, "date") else opened_at
    try:
        return start.replace(year=start.year + AAC_MAX_OPEN_YEARS)
    except ValueError:
        return start.replace(year=start.year + AAC_MAX_OPEN_YEARS, day=28)


def last_quarter(today: date) -> tuple[int, int]:
    """Year and number of the last closed quarter."""
    quarter = (today.month - 1) // 3
    return (today.year, quarter) if quarter else (today.year - 1, 4)


def quarter_bounds(year: int, quarter: int) -> tuple[date, date]:
    """First day of the quarter and of the next one."""
    start = date(year, 3 * quarter - 2, 1)
    return start, date(year + 1, 1, 1) if quarter == 4 else date(year, 3 * quarter + 1, 1)


def quarter_due(year: int, quarter: int) -> date:
    """End of the month that follows the quarter (art. 136 and 230)."""
    after = quarter_bounds(year, quarter)[1]
    return (after.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def answer_due(kind: str, received_at) -> tuple[date, str] | None:
    """Day on which the silence of the administration means acceptance, and the article."""
    if kind not in ANSWER_DELAYS or received_at is None:
        return None
    months, article = ANSWER_DELAYS[kind]
    start = received_at.date() if hasattr(received_at, "date") else received_at
    return title_rules.after_months(start, months), article


_OPEN_AAC_SQL = """
SELECT b.id, b.label, b.opened_at, t.holder_org_id AS org_id, o.name AS org_name,
       t.id AS title_id, t.reference AS title_ref
FROM annual_cut_blocks b
JOIN management_units u ON u.id = b.ufa_id
JOIN forest_titles t ON t.id = u.title_id
LEFT JOIN organizations o ON o.id = t.holder_org_id
WHERE b.status = 'ouvert' AND b.opened_at IS NOT NULL
  AND ($1::int IS NULL OR t.holder_org_id = $1)
"""


async def aac_open_too_long(org_id: int | None = None, today: date | None = None) -> list[dict]:
    """Open AAC past (``overdue``) or near (``soon``) their 3-year limit."""
    today = today or date.today()
    out = []
    for r in await db.fetch_all(_OPEN_AAC_SQL, org_id):
        deadline = aac_deadline(r["opened_at"])
        if deadline is None or deadline - timedelta(days=AAC_NOTICE_DAYS) > today:
            continue
        out.append({**dict(r), "deadline": deadline, "overdue": deadline < today})
    return out


_OWES_SQL = """
SELECT o.id AS org_id, o.name AS org_name
FROM organizations o
WHERE o.is_active AND ($2::int IS NULL OR o.id = $2)
  AND (
    EXISTS (
      SELECT 1 FROM forest_titles t
      WHERE t.holder_org_id = o.id AND t.status IN ('provisoire', 'actif')
        AND COALESCE(t.grant_date, t.created_at::date) < make_date($1 + 1, 1, 1))
    OR EXISTS (
      SELECT 1 FROM tree_registry r
      LEFT JOIN users u ON u.id = r.company_id
      WHERE COALESCE(r.custodian_org_id, u.organization_id) = o.id
        AND r.felled_at IS NOT NULL AND extract(year FROM r.felled_at) = $1)
  )
  AND NOT EXISTS (
    SELECT 1 FROM statement_filings f
    WHERE f.org_id = o.id AND f.period_year = $1 AND f.period_kind = 'annuel')
"""


async def statements_missing(org_id: int | None = None, today: date | None = None) -> list[dict]:
    """Last year's annual statement, owed and not filed (overdue after 31 March)."""
    today = today or date.today()
    year = today.year - 1
    due = statement_due(year)
    rows = await db.fetch_all(_OWES_SQL, year, org_id)
    return [{**dict(r), "year": year, "due": due, "overdue": due < today} for r in rows]


_FELLED_BY = """
    SELECT 1 FROM tree_registry r
    LEFT JOIN annual_cut_blocks b ON b.id = r.aac_id
    LEFT JOIN management_units m ON m.id = b.ufa_id
    LEFT JOIN forest_titles t ON t.id = m.title_id
    LEFT JOIN users u ON u.id = r.company_id
    WHERE COALESCE(t.holder_org_id, u.organization_id) = o.id
      AND r.felled_at >= $1 AND r.felled_at < $2
"""


async def logbooks_missing(org_id: int | None = None, today: date | None = None) -> list[dict]:
    """Organisations that felled last year without attaching the carnet handed in (art. 133)."""
    today = today or date.today()
    year = today.year - 1
    due = date(today.year, *LOGBOOK_DUE_MONTH_DAY)
    rows = await db.fetch_all(
        f"""
        SELECT o.id AS org_id, o.name AS org_name FROM organizations o
        WHERE o.is_active AND ($3::int IS NULL OR o.id = $3) AND EXISTS ({_FELLED_BY})
          AND NOT EXISTS (
            SELECT 1 FROM legal_documents ld JOIN v_document_owner x ON x.document_id = ld.id
            WHERE x.org_id = o.id AND ld.doc_type = 'carnet_chantier_df10'
              AND ld.status <> 'rejete' AND ld.created_at >= $2)
        """,
        date(year, 1, 1),
        date(year + 1, 1, 1),
        org_id,
    )
    return [{**dict(r), "year": year, "due": due, "overdue": due < today} for r in rows]


async def quarters_missing(org_id: int | None = None, today: date | None = None) -> list[dict]:
    """Quarterly statement owed for the last closed quarter by whoever felled or processed wood."""
    today = today or date.today()
    year, quarter = last_quarter(today)
    due = quarter_due(year, quarter)
    rows = await db.fetch_all(
        f"""
        SELECT o.id AS org_id, o.name AS org_name FROM organizations o
        WHERE o.is_active AND ($3::int IS NULL OR o.id = $3)
          AND (EXISTS ({_FELLED_BY}) OR EXISTS (
            SELECT 1 FROM mill_outputs p
            WHERE p.org_id = o.id AND p.produced_on >= $1 AND p.produced_on < $2))
          AND NOT EXISTS (
            SELECT 1 FROM statement_filings f
            WHERE f.org_id = o.id AND f.period_kind = 'trimestriel'
              AND f.period_year = $4 AND f.quarter = $5)
        """,
        *quarter_bounds(year, quarter),
        org_id,
        year,
        quarter,
    )
    return [
        {**dict(r), "year": year, "quarter": quarter, "due": due, "overdue": due < today}
        for r in rows
    ]


async def authorizations_expiring(org_id: int, today: date | None = None) -> list[dict]:
    today = today or date.today()
    rows = await db.fetch_all(
        """
        SELECT a.id, a.authorization_type, a.valid_to, b.label AS aac_label
        FROM aac_authorizations a
        JOIN annual_cut_blocks b ON b.id = a.aac_id
        JOIN management_units u ON u.id = b.ufa_id
        JOIN forest_titles t ON t.id = u.title_id
        WHERE t.holder_org_id = $1 AND a.status = 'delivre' AND b.status IN ('autorise', 'ouvert')
          AND a.valid_to IS NOT NULL AND a.valid_to BETWEEN $2 AND $3
        """,
        org_id,
        today,
        today + timedelta(days=AUTHORIZATION_NOTICE_DAYS),
    )
    return [dict(r) for r in rows]


async def documents_expiring(org_id: int, today: date | None = None) -> list[dict]:
    today = today or date.today()
    rows = await db.fetch_all(
        """
        SELECT ld.id, ld.doc_type, COALESCE(dt.label, ld.doc_type) AS label, ld.expires_at,
               ld.status
        FROM legal_documents ld
        LEFT JOIN document_types dt ON dt.code = ld.doc_type
        JOIN v_document_owner x ON x.document_id = ld.id
        WHERE x.org_id = $1
          AND ld.status IN ('valide', 'soumis', 'complement')
          AND ld.expires_at IS NOT NULL AND ld.expires_at BETWEEN $2 AND $3
        """,
        org_id,
        today,
        today + timedelta(days=DOCUMENT_NOTICE_DAYS),
    )
    return [dict(r) for r in rows]
