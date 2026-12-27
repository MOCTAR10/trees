"""Gateway with the SNTBG: state for the Ministry, entry point for the SNTBG."""

import hmac
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.deps import require_roles
from app.services.sntbg import gateway

router = APIRouter()


class SendIn(BaseModel):
    simulate: bool = False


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
        raise HTTPException(status_code=503, detail="Réception SNTBG non configurée")
    if not hmac.compare_digest(x_sntbg_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Clé SNTBG invalide")


@router.get("")
async def state(user: dict = Depends(require_roles("admin"))):
    return await gateway.overview()


@router.post("/prepare")
async def prepare(user: dict = Depends(require_roles("admin"))):
    await gateway.prepare()
    return await gateway.overview()


@router.post("/send")
async def send(body: SendIn, user: dict = Depends(require_roles("admin"))):
    return await gateway.send(body.simulate)


@router.get("/modules/{module}")
async def module_records(module: str, user: dict = Depends(require_roles("admin"))):
    return await gateway.records(module)


@router.post("/inbound/{module}", dependencies=[Depends(_sntbg_caller)])
async def inbound(module: str, body: InboundIn):
    return await gateway.receive(module, [r.model_dump() for r in body.records])
