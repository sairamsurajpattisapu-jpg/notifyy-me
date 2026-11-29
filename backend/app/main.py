import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text

from app.config import get_settings
from app.database import AsyncSessionLocal, Base, engine
from app.models import MedicineCatalogue, User
from app.routers import (
    auth,
    billing,
    documents,
    medications,
    medicines,
    notifications,
    profiles,
    sandbox,
    system,
    tts,
)
from app.schemas import CLINICAL_SAFETY_DISCLAIMER
from app.services.notification_service import reminder_scheduler_loop

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if engine.dialect.name == "sqlite":
            u_cols = {
                c[1]
                for c in (
                    await conn.execute(text("PRAGMA table_info(users);"))
                ).fetchall()
            }
            for col_name, ddl in [
                ("google_sub", "ALTER TABLE users ADD COLUMN google_sub TEXT;"),
                ("avatar_url", "ALTER TABLE users ADD COLUMN avatar_url TEXT;"),
                ("auth_provider", "ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'LOCAL';"),
            ]:
                if col_name not in u_cols:
                    await conn.execute(text(ddl))

    try:
        async with AsyncSessionLocal() as session:
            has_meds = (
                await session.execute(select(MedicineCatalogue.id).limit(1))
            ).scalar_one_or_none()
            has_users = (
                await session.execute(select(User.id).limit(1))
            ).scalar_one_or_none()

        if has_meds is None:
            from scripts.seed_medicines import CACHED_INDIAN_CSV, seed_medicines

            await seed_medicines(
                indian_csv=CACHED_INDIAN_CSV if CACHED_INDIAN_CSV.exists() else None,
                skip_remote_fetch=True,
            )
        if has_users is None:
            from scripts.seed_sandbox import seed_sandbox

            await seed_sandbox()
    except Exception as exc:
        print(f"[Notifyy Me Startup] Auto-seed check skipped: {exc}", flush=True)

    scheduler_task = asyncio.create_task(reminder_scheduler_loop())
    try:
        yield
    finally:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass
        await engine.dispose()


app = FastAPI(
    title="Notifyy Me API",
    version="2.0.0",
    description="Zero-hardware prescription safety, canonical salt matching, elder pill routines, lab drift tracking & clinical alerts.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(medications.router)
app.include_router(medicines.router)
app.include_router(profiles.router)
app.include_router(notifications.router)
app.include_router(sandbox.router)
app.include_router(billing.router)
app.include_router(tts.router)
app.include_router(system.router)


@app.get("/health")
@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "service": "notifyy-me",
        "app_name": settings.APP_NAME,
        "sms_provider": settings.SMS_PROVIDER,
        "disclaimer": CLINICAL_SAFETY_DISCLAIMER,
    }
