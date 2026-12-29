"""Login accounts: the same rules wherever an account is opened or corrected."""

import re
import unicodedata

from fastapi import HTTPException

from app.services import db

MIN_PASSWORD = 8
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def clean_email(email: str) -> str:
    """The address in lower case: capitals never make another account."""
    value = email.strip().lower()
    if not _EMAIL.fullmatch(value):
        raise HTTPException(status_code=422, detail="Adresse e-mail non valable")
    return value


async def free_email(email: str, user_id: int | None = None) -> str:
    """The cleaned address, refused when another account already uses it."""
    value = clean_email(email)
    row = await db.fetch_one("SELECT id FROM users WHERE lower(email) = $1", value)
    if row is not None and row["id"] != user_id:
        raise HTTPException(status_code=409, detail="Cette adresse e-mail est déjà utilisée")
    return value


def check_password(password: str) -> str:
    if len(password) < MIN_PASSWORD or not password.strip():
        raise HTTPException(
            status_code=422, detail=f"Mot de passe : {MIN_PASSWORD} caractères au moins"
        )
    return password


def _key(text: str | None) -> str:
    plain = unicodedata.normalize("NFD", text or "").encode("ascii", "ignore").decode()
    return " ".join(plain.lower().split())


async def check_organisation(
    name: str, tax_id: str | None, registration_no: str | None, org_id: int | None = None
) -> None:
    """One file per organisation: same official number refused, same name too unless a number tells them apart."""
    for other in await db.fetch_all("SELECT id, name, tax_id, registration_no FROM organizations"):
        if other["id"] == org_id:
            continue
        distinct = False
        for column, value, label in (
            ("tax_id", tax_id, "ce NIF"),
            ("registration_no", registration_no, "ce numéro d'immatriculation"),
        ):
            if not value or not other[column]:
                continue
            if _key(value) == _key(other[column]):
                raise HTTPException(
                    status_code=409, detail=f"{other['name']} est déjà enregistrée avec {label}"
                )
            distinct = True
        if _key(name) == _key(other["name"]) and not distinct:
            raise HTTPException(
                status_code=409,
                detail=f"{other['name']} est déjà enregistrée. Pour une autre organisation du même"
                " nom, indiquez son NIF ou son numéro d'immatriculation",
            )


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
