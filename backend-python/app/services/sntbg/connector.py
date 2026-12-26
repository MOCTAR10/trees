"""How a record reaches the SNTBG: the only part to adapt to its real interface.

The address, the authentication and the answer of the SNTBG are not published. ``Http``
holds our assumption (one POST per record, a bearer token, ``{"reference": …}`` back).
"""

from typing import Protocol

import httpx

from app.config import get_settings


class Refused(Exception):
    """The SNTBG answered and did not take the record; the message says why."""


class Unreachable(Exception):
    """No usable answer: nothing is marked, the records stay ready."""


class Connector(Protocol):
    simulated: bool

    async def push(self, module: str, key: str, payload: dict) -> str | None: ...


class Simulator:
    """Accepts every record without leaving the application and makes up no reference."""

    simulated = True

    async def push(self, module: str, key: str, payload: dict) -> str | None:
        return None


class Http:
    simulated = False

    def __init__(self, base_url: str, token: str) -> None:
        self._base_url = base_url.rstrip("/")
        self._token = token

    async def push(self, module: str, key: str, payload: dict) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.post(
                    f"{self._base_url}/{module}",
                    json={"key": key, "data": payload},
                    headers={"Authorization": f"Bearer {self._token}"},
                )
        except httpx.HTTPError as err:
            raise Unreachable(type(err).__name__) from err
        if r.status_code in (400, 409, 422):
            raise Refused(r.text[:300])
        if r.status_code >= 300:
            raise Unreachable(f"HTTP {r.status_code}")
        try:
            body = r.json()
        except ValueError as err:
            raise Unreachable("réponse illisible") from err
        reference = body.get("reference") if isinstance(body, dict) else None
        return str(reference) if reference else None


def live() -> Http | None:
    """The real connector, once the address (https) and the access are configured."""
    s = get_settings()
    if s.sntbg_base_url.startswith("https://") and s.sntbg_token:
        return Http(s.sntbg_base_url, s.sntbg_token)
    return None
