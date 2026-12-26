"""Links between the login accounts of one organisation."""

from app.services import db


async def employer_of(org_id: int) -> int | None:
    """Company account the agents of the organisation work for."""
    manager = await db.fetch_one(
        "SELECT min(id) AS id FROM users"
        " WHERE organization_id = $1 AND role = 'company' AND is_active",
        org_id,
    )
    return manager["id"] if manager else None


async def adopt_agents(org_id: int, manager_id: int) -> None:
    """Link the agents created before their organisation had a manager."""
    await db.execute(
        "UPDATE users SET company_id = $1 WHERE organization_id = $2 AND role = 'operator'"
        " AND company_id IS NULL",
        manager_id,
        org_id,
    )
