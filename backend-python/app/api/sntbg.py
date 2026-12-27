"""Follow-up of the SNTBG for the Ministry, and the API the SNTBG may use with its key."""

import hmac
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.deps import require_roles
from app.services.sntbg import gateway

router = APIRouter()


class InboundRecord(BaseModel):
    key: str = Field(..., min_length=1, max_length=200)
    tree_code: str | None = Field(None, max_length=200)
    #: Number painted on the trunk and its AAC, when the sender does not know our code.
    painted_number: str | None = Field(None, max_length=80)
    aac: str | None = Field(None, max_length=200)
    reference: str | None = Field(None, max_length=2000)
    data: dict[str, Any] = Field(default_factory=dict)


class InboundIn(BaseModel):
    records: list[InboundRecord] = Field(..., min_length=1, max_length=500)


def _sntbg_caller(x_sntbg_key: str = Header("")) -> None:
    expected = get_settings().sntbg_inbound_key
    if not expected:
        raise HTTPException(status_code=503, detail="Accès SNTBG non configuré")
    if not hmac.compare_digest(x_sntbg_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Clé SNTBG invalide")


@router.get("")
async def state(user: dict = Depends(require_roles("admin"))):
    return await gateway.overview()


@router.get("/modules/{module}")
async def module_records(module: str, user: dict = Depends(require_roles("admin"))):
    return await gateway.records(module)


@router.get("/records/{module}", dependencies=[Depends(_sntbg_caller)])
async def exposed(
    module: str, after: str = Query("", max_length=200), limit: int = Query(100, ge=1, le=500)
):
    """Records of the Ministry for a module, read by the SNTBG when it needs them."""
    return await gateway.exposed(module, after, limit)


@router.post("/inbound/{module}", dependencies=[Depends(_sntbg_caller)])
async def inbound(module: str, body: InboundIn):
    return await gateway.receive(module, [r.model_dump() for r in body.records])
