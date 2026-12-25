"""Async PostgreSQL access (asyncpg) with PostGIS helpers."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg

from app.config import get_settings

_pool: asyncpg.Pool | None = None


async def get_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        url = get_settings().database_url.replace("postgresql+asyncpg://", "postgresql://")
        _pool = await asyncpg.create_pool(url, min_size=1, max_size=5)
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


async def fetch_one(sql: str, *args) -> asyncpg.Record | None:
    pool = await get_pool()
    return await pool.fetchrow(sql, *args)


async def fetch_all(sql: str, *args) -> list[asyncpg.Record]:
    pool = await get_pool()
    return await pool.fetch(sql, *args)


async def execute(sql: str, *args) -> str:
    pool = await get_pool()
    return await pool.execute(sql, *args)


@asynccontextmanager
async def transaction() -> AsyncIterator[asyncpg.Connection]:
    """One connection, one transaction: any exception rolls everything back."""
    pool = await get_pool()
    async with pool.acquire() as conn, conn.transaction():
        yield conn
