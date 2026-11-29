from typing import AsyncGenerator, Tuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import get_settings


def normalize_database_url(raw_url: str) -> Tuple[str, bool]:
    """
    Normalize postgres:// or postgresql:// URLs to postgresql+asyncpg://,
    strip sslmode/channel_binding query params rejected by asyncpg,
    and return (normalized_url, use_ssl).
    """
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    if url.startswith("sqlite"):
        return url, False

    parts = urlsplit(url)
    raw_params = parse_qsl(parts.query, keep_blank_values=True)
    had_ssl = any(
        k.lower() == "sslmode" and v.lower() not in ("disable", "allow", "prefer")
        for k, v in raw_params
    )
    filtered_params = [
        (k, v)
        for k, v in raw_params
        if k.lower() not in ("sslmode", "channel_binding")
    ]
    clean_query = urlencode(filtered_params)
    normalized = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, clean_query, parts.fragment)
    )

    host = (parts.hostname or "").lower()
    is_local_host = host in ("localhost", "127.0.0.1", "postgres", "db", "")
    use_ssl = had_ssl or ("neon.tech" in host) or (not is_local_host)
    return normalized, use_ssl


settings = get_settings()
database_url, use_pg_ssl = normalize_database_url(settings.DATABASE_URL)
is_sqlite = database_url.startswith("sqlite")

engine_kwargs = {"echo": False}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
    engine_kwargs["poolclass"] = NullPool
else:
    engine_kwargs.update(
        {
            "pool_pre_ping": True,
            "pool_recycle": 300,
            "pool_size": 10,
            "max_overflow": 20,
        }
    )
    if use_pg_ssl:
        engine_kwargs["connect_args"] = {"ssl": "require"}

engine = create_async_engine(database_url, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
