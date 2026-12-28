"""Field work of the AACs: the agents of each one and its measuring progress."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.deps import require_roles
from app.services import aac_team

router = APIRouter()


class TeamIn(BaseModel):
    user_ids: list[int] = Field(default_factory=list, max_length=500)


def _org(user: dict) -> int:
    if user.get("organization_id") is None:
        raise HTTPException(status_code=404, detail="Aucune organisation rattachée à ce compte")
    return user["organization_id"]


async def _block(aac_id: int, user: dict) -> dict:
    aac = await aac_team.block(aac_id, _org(user))
    if aac is None:
        raise HTTPException(status_code=404, detail="AAC introuvable dans votre organisation")
    return aac


@router.get("")
async def my_blocks(user: dict = Depends(require_roles("operator", "company"))):
    """The agent's AACs, or every AAC of the company with its team."""
    if user.get("organization_id") is None:
        return []
    if user["role"] == "operator":
        return await aac_team.blocks_of_agent(user)
    return await aac_team.blocks_of_company(user["organization_id"])


@router.get("/{aac_id}")
async def field_view(aac_id: int, user: dict = Depends(require_roles("operator", "company"))):
    """Outline, trees (measured or still to measure) and team of an AAC of the organisation."""
    return await aac_team.field_view(await _block(aac_id, user), _org(user), user["id"])


@router.put("/{aac_id}/team")
async def set_team(aac_id: int, body: TeamIn, user: dict = Depends(require_roles("company"))):
    """The company chooses which of its own agents work on the AAC."""
    aac = await _block(aac_id, user)
    ids = sorted(set(body.user_ids))
    if await aac_team.strangers(_org(user), ids):
        raise HTTPException(
            status_code=422, detail="Choisissez des agents actifs de votre entreprise"
        )
    await aac_team.set_team(aac["id"], ids, user["id"])
    return {"id": aac["id"], "user_ids": ids}
