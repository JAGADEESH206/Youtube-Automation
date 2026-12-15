
"""
NimbleVault – Async Database Engine & Session Factory
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings

settings = get_settings()

_db_url = settings.DATABASE_URL
_engine_kwargs: dict = {"echo": settings.DEBUG}

# Support SQLite locally and PostgreSQL on Render/Neon.
if _db_url.startswith("sqlite://"):
    _db_url = _db_url.replace(
        "sqlite://", "sqlite+aiosqlite://", 1
    )

elif _db_url.startswith("postgres://"):
    _db_url = _db_url.replace(
        "postgres://", "postgresql+asyncpg://", 1
    )

elif _db_url.startswith("postgresql://"):
    _db_url = _db_url.replace(
        "postgresql://", "postgresql+asyncpg://", 1
    )

# Create the async database engine.
engine = create_async_engine(
    _db_url,
    pool_pre_ping=True,
    **_engine_kwargs,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


class Base(DeclarativeBase):
    pass


@asynccontextmanager
async def get_db_context() -> AsyncGenerator[AsyncSession, None]:
    """Context-manager session for use inside background tasks."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
