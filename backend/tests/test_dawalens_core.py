import asyncio
import sys
import uuid
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.database import Base, get_db
from app.main import app
from app.models import ActiveMedication, FamilyProfile, MedicineCatalogue
from app.schemas import BiomarkerPoint
from app.services.auth_service import reset_rate_limits
from app.services.lab_engine import analyze_biomarker_series
from app.services.pdf_brief import generate_doctor_brief_pdf
from app.services.pii_redactor import redact_pii
from app.services.salt_engine import (
    build_canonical_salt_key,
    compute_price_per_unit,
    detect_duplicate_salt_pair,
    extract_unit_count,
)
from app.services.vlm_service import map_frequency_doses


@pytest.fixture()
def isolated_client(tmp_path):
    """
    Provide a FastAPI TestClient wired to an isolated temporary SQLite database
    so pytest never pollutes the live dawalens.db.
    """
    reset_rate_limits()
    test_db_url = f"sqlite+aiosqlite:///{tmp_path / 'test_dawalens.db'}"
    test_engine = create_async_engine(
        test_db_url,
        connect_args={"check_same_thread": False},
        poolclass=NullPool,
    )
    TestSessionLocal = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    async def _init_test_db():
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with TestSessionLocal() as s:
            s.add_all(
                [
                    MedicineCatalogue(
                        brand_name="Pan-D Capsule",
                        manufacturer="Alkem",
                        mrp_inr=199.00,
                        pack_size_label="15 Capsules",
                        unit_count=15,
                        price_per_unit=13.27,
                        canonical_salt_key="domperidone:30mg|pantoprazole:40mg",
                        salt_count=2,
                        is_jan_aushadhi=False,
                    ),
                    MedicineCatalogue(
                        brand_name="Pantocid DSR",
                        manufacturer="Sun Pharma",
                        mrp_inr=213.00,
                        pack_size_label="15 Capsules",
                        unit_count=15,
                        price_per_unit=14.20,
                        canonical_salt_key="domperidone:30mg|pantoprazole:40mg",
                        salt_count=2,
                        is_jan_aushadhi=False,
                    ),
                    MedicineCatalogue(
                        brand_name="PMBJP Pantoprazole + Domperidone SR",
                        manufacturer="BPPI Jan Aushadhi",
                        mrp_inr=25.00,
                        pack_size_label="10 Capsules",
                        unit_count=10,
                        price_per_unit=2.50,
                        canonical_salt_key="domperidone:30mg|pantoprazole:40mg",
                        salt_count=2,
                        is_jan_aushadhi=True,
                    ),
                ]
            )
            await s.commit()

    asyncio.run(_init_test_db())

    async def override_get_db():
        async with TestSessionLocal() as session:
            try:
                yield session
            finally:
                await session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    asyncio.run(test_engine.dispose())


def test_canonical_salt_normalization_and_sorting():
    key_a, count_a, *_ = build_canonical_salt_key("Pantoprazole (40mg)", "Domperidone (30mg)")
    key_b, count_b, *_ = build_canonical_salt_key("Domperidone (30 mg)", "Pantoprazole (40 mg)")
    assert key_a == "domperidone:30mg|pantoprazole:40mg"
    assert key_a == key_b
    assert count_a == 2
    assert count_b == 2


def test_multisalt_three_plus_detection():
    key, count, *_ = build_canonical_salt_key(
        "Chlorpheniramine (2mg) + Paracetamol (500mg) + Phenylephrine (10mg)"
    )
    assert count >= 3
    assert "paracetamol:500mg" in key


def test_unit_count_and_price_normalisation():
    assert extract_unit_count("strip of 15 tablets") == 15
    assert extract_unit_count("10 Capsules") == 10
    assert extract_unit_count("100 ml Bottle") == 1
    assert compute_price_per_unit(213.00, 15) == 14.20
    assert compute_price_per_unit(25.00, 10) == 2.50


def test_duplicate_salt_detection_recall():
    exact = detect_duplicate_salt_pair(
        new_brand="Pantocid DSR",
        new_salt_key="domperidone:30mg|pantoprazole:40mg",
        existing_brand="Pan-D Capsule",
        existing_salt_key="domperidone:30mg|pantoprazole:40mg",
    )
    assert exact is not None
    assert exact.severity == "HIGH"
    assert exact.alert_type == "EXACT_SALT_DUPLICATE"

    partial = detect_duplicate_salt_pair(
        new_brand="Zerodol-P",
        new_salt_key="aceclofenac:100mg|paracetamol:325mg",
        existing_brand="Dolo 650",
        existing_salt_key="paracetamol:650mg",
    )
    assert partial is not None
    assert partial.severity == "MEDIUM"
    assert partial.alert_type == "PARTIAL_INGREDIENT_OVERLAP"


def test_frequency_shorthand_mapping():
    assert map_frequency_doses("OD") == (1.0, 0.0, 0.0, False)
    assert map_frequency_doses("1-0-1") == (1.0, 0.0, 1.0, False)
    assert map_frequency_doses("TDS") == (1.0, 1.0, 1.0, False)
    assert map_frequency_doses("HS") == (0.0, 0.0, 1.0, False)
    assert map_frequency_doses("SOS") == (0.0, 0.0, 0.0, True)


def test_biomarker_pre_threshold_watchlist_drift():
    hba1c = analyze_biomarker_series(
        code="HBA1C",
        label="HbA1c",
        unit="%",
        points=[
            BiomarkerPoint(report_date=date(2026, 1, 15), observed_value=5.6, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 4, 15), observed_value=5.9, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 7, 15), observed_value=6.1, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 10, 15), observed_value=6.4, unit="%", ref_low=4.0, ref_high=6.4),
        ],
    )
    assert hba1c.status == "WATCHLIST_DRIFT"
    assert hba1c.drift_direction == "RISING"

    egfr = analyze_biomarker_series(
        code="EGFR",
        label="eGFR",
        unit="mL/min/1.73m²",
        points=[
            BiomarkerPoint(report_date=date(2026, 1, 15), observed_value=88.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
            BiomarkerPoint(report_date=date(2026, 10, 15), observed_value=78.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
        ],
    )
    assert egfr.status == "WATCHLIST_DRIFT"
    assert egfr.drift_direction == "FALLING"


def test_dpdp_pii_redaction():
    raw = "Patient Name: Ramesh Sharma\nPhone: +91 9876543210\nEmail: ramesh@example.com\nTab Dolo 650 SOS"
    redacted, count = redact_pii(raw)
    assert "9876543210" not in redacted
    assert "ramesh@example.com" not in redacted
    assert "Tab Dolo 650 SOS" in redacted
    assert count >= 3


def test_doctor_brief_pdf_generation():
    profile = FamilyProfile(
        id=uuid.uuid4(),
        user_id=uuid.uuid4(),
        full_name="Ramesh Sharma",
        relation="Father",
        age=64,
        preferred_language="en",
    )
    meds = [
        ActiveMedication(
            id=uuid.uuid4(),
            profile_id=profile.id,
            brand_name="Pan-D Capsule",
            canonical_salt_key="domperidone:30mg|pantoprazole:40mg",
            salt_display="Domperidone 30mg + Pantoprazole 40mg",
            salt_count=2,
            morning_dose=1.0,
            afternoon_dose=0.0,
            night_dose=0.0,
            sos_only=False,
            food_timing="BEFORE_FOOD",
            confidence_score=0.96,
            needs_verification=False,
            is_active=True,
        )
    ]
    pdf_bytes, media_type = generate_doctor_brief_pdf(profile, meds, [], [])
    assert media_type == "application/pdf"
    assert pdf_bytes.startswith(b"%PDF")
    assert len(pdf_bytes) > 500


def test_auth_registration_refresh_and_tenant_isolation(isolated_client: TestClient):
    # Unauthenticated access to protected route returns 401
    assert isolated_client.get("/api/v1/profiles").status_code == 401

    # Register User A
    reg_a = isolated_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "User Alpha",
            "email": "alpha@dawalens.in",
            "phone_e164": "+919811112222",
            "password": "StrongPassword!1",
        },
    )
    assert reg_a.status_code == 200
    tokens_a = reg_a.json()
    headers_a = {"Authorization": f"Bearer {tokens_a['access_token']}"}

    # Get User A's default profile
    profs_a = isolated_client.get("/api/v1/profiles", headers=headers_a).json()
    assert len(profs_a) == 1
    pid_a = profs_a[0]["id"]

    # Register User B
    reg_b = isolated_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "User Beta",
            "email": "beta@dawalens.in",
            "phone_e164": "+919811119999",
            "password": "StrongPassword!2",
        },
    )
    assert reg_b.status_code == 200
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    # Cross-tenant isolation: User B cannot read User A's schedule
    forbidden = isolated_client.get(f"/api/v1/profiles/{pid_a}/schedule", headers=headers_b)
    assert forbidden.status_code == 403

    # Refresh token rotation & revocation
    ref_res = isolated_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens_a["refresh_token"]},
    )
    assert ref_res.status_code == 200
    new_refresh = ref_res.json()["refresh_token"]
    assert new_refresh != tokens_a["refresh_token"]

    # Old refresh token is now revoked
    reuse_old = isolated_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens_a["refresh_token"]},
    )
    assert reuse_old.status_code == 401


def test_otp_flow_and_attempt_lockout(isolated_client: TestClient):
    req = isolated_client.post(
        "/api/v1/auth/otp/request",
        json={"phone_e164": "+919822223333", "purpose": "LOGIN"},
    )
    assert req.status_code == 200
    otp_code = req.json()["dev_otp_hint"]
    assert otp_code and len(otp_code) == 6

    # 5 wrong attempts trigger lockout on 6th
    for _ in range(5):
        bad = isolated_client.post(
            "/api/v1/auth/otp/verify",
            json={"phone_e164": "+919822223333", "code": "000000"},
        )
        assert bad.status_code == 401

    locked = isolated_client.post(
        "/api/v1/auth/otp/verify",
        json={"phone_e164": "+919822223333", "code": otp_code},
    )
    assert locked.status_code == 429

    # Fresh OTP succeeds
    req2 = isolated_client.post(
        "/api/v1/auth/otp/request",
        json={"phone_e164": "+919822224444", "purpose": "LOGIN"},
    )
    otp2 = req2.json()["dev_otp_hint"]
    ok = isolated_client.post(
        "/api/v1/auth/otp/verify",
        json={"phone_e164": "+919822224444", "code": otp2, "full_name": "OTP User"},
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["is_phone_verified"] is True


def test_alerts_and_sms_outbox_on_duplicate_salt(isolated_client: TestClient):
    demo = isolated_client.post("/api/v1/auth/demo-session")
    assert demo.status_code == 200
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}

    created = isolated_client.post(
        "/api/v1/profiles",
        headers=headers,
        json={"full_name": "Ramesh Test", "relation": "Father", "age": 64, "preferred_language": "te"},
    )
    assert created.status_code == 200
    pid = created.json()["id"]

    # Add Pan-D Capsule first
    isolated_client.post(
        "/api/v1/medications/audit",
        headers=headers,
        json={
            "profile_id": pid,
            "medicines": [
                {
                    "brand_name": "Pan-D Capsule",
                    "dosage_form": "CAPSULE",
                    "raw_frequency": "1-0-0",
                    "morning_dose": 1.0,
                    "food_timing": "BEFORE_FOOD",
                    "confidence": 0.96,
                }
            ],
        },
    )

    # Add Pantocid DSR -> triggers HIGH Duplicate Salt + Notification + SMS Outbox
    dup = isolated_client.post(
        "/api/v1/medications/audit",
        headers=headers,
        json={
            "profile_id": pid,
            "medicines": [
                {
                    "brand_name": "Pantocid DSR",
                    "dosage_form": "CAPSULE",
                    "raw_frequency": "1-0-0",
                    "morning_dose": 1.0,
                    "food_timing": "BEFORE_FOOD",
                    "confidence": 0.95,
                }
            ],
        },
    )
    assert dup.status_code == 200
    assert len(dup.json()["duplicate_alerts"]) == 1

    # Trigger live test SMS
    test_sms = isolated_client.post(
        "/api/v1/notifications/test-sms",
        headers=headers,
        json={"profile_id": pid, "template_key": "PILL_REMINDER"},
    )
    assert test_sms.status_code == 200

    feed = isolated_client.get("/api/v1/notifications", headers=headers).json()
    assert feed["unread_count"] >= 2

    outbox = isolated_client.get("/api/v1/notifications/sms-outbox", headers=headers).json()
    assert len(outbox) >= 2
    assert outbox[0]["status"] == "DELIVERED_SANDBOX"


def test_google_oauth_linking_and_phone_onboarding(isolated_client: TestClient, monkeypatch):
    # 1. Public auth config
    cfg = isolated_client.get("/api/v1/auth/config")
    assert cfg.status_code == 200
    assert "google_oauth_enabled" in cfg.json()

    # 2. New Google user -> needs_phone_onboarding=True
    g_new = isolated_client.post(
        "/api/v1/auth/google",
        json={
            "sandbox_google_user": {
                "sub": "google_sub_001",
                "email": "suraj.pattisapu@gmail.com",
                "name": "Suraj Pattisapu",
                "picture": "https://lh3.googleusercontent.com/a/demo",
            }
        },
    )
    assert g_new.status_code == 200
    data_new = g_new.json()
    assert data_new["needs_phone_onboarding"] is True
    assert data_new["user"]["auth_provider"] == "GOOGLE"
    headers_google = {"Authorization": f"Bearer {data_new['access_token']}"}

    # 3. Invalid phone returns 422
    bad_phone = isolated_client.post(
        "/api/v1/auth/complete-phone",
        headers=headers_google,
        json={"phone_e164": "12345"},
    )
    assert bad_phone.status_code == 422

    # 4. Complete phone onboarding -> sets needs_phone_onboarding=False, syncs prefs & WELCOME_ALERT SMS
    ok_phone = isolated_client.post(
        "/api/v1/auth/complete-phone",
        headers=headers_google,
        json={
            "phone_e164": "9876501234",
            "sms_enabled": True,
            "preferred_lang": "te",
        },
    )
    assert ok_phone.status_code == 200
    assert ok_phone.json()["phone_e164"] == "+919876501234"
    assert ok_phone.json()["needs_phone_onboarding"] is False

    outbox = isolated_client.get("/api/v1/notifications/sms-outbox", headers=headers_google).json()
    assert any(row["template_key"] == "WELCOME_ALERT" for row in outbox)

    # 5. Another user cannot claim the same phone (409)
    reg_other = isolated_client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Other User",
            "email": "other@dawalens.in",
            "phone_e164": "+919876501234",
            "password": "Password123!",
        },
    )
    assert reg_other.status_code == 409

    # 6. Mocked real GOOGLE_CLIENT_ID cryptographic verification + email linking
    from app.config import get_settings
    from app.routers import auth as auth_router

    settings = get_settings()
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(
        auth_router.google_id_token,
        "verify_oauth2_token",
        lambda token, req, aud: {
            "iss": "https://accounts.google.com",
            "sub": "google_sub_verified_999",
            "email": "suraj.pattisapu@gmail.com",
            "email_verified": True,
            "name": "Suraj Pattisapu",
        },
    )
    g_linked = isolated_client.post(
        "/api/v1/auth/google",
        json={"id_token": "mock.google.jwt"},
    )
    assert g_linked.status_code == 200
    assert g_linked.json()["user"]["id"] == data_new["user"]["id"]
    assert g_linked.json()["needs_phone_onboarding"] is False
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")


def test_multimodal_vision_inferred_salts_and_rapidocr_normalization(isolated_client: TestClient):
    from app.services.ocr_service import normalize_rapidocr_results
    from app.services.vlm_service import parse_vlm_json_payload

    # 1. RapidOCR polygon -> multiple 0..1000 line bounding boxes
    raw_ocr = [
        [[[50, 100], [450, 100], [450, 140], [50, 140]], "1. Tab Opox CV 200mg 1-0-1", 0.91],
        [[[50, 180], [420, 180], [420, 220], [50, 220]], "2. Cap Chipon-D 40mg 1-0-0 BF", 0.89],
    ]
    text, boxes = normalize_rapidocr_results(raw_ocr, 1000, 1000)
    assert len(boxes) == 2
    assert boxes[0].bbox == [50.0, 100.0, 450.0, 140.0]
    assert "Opox CV 200mg" in text

    # 2. Gemini box_2d [ymin, xmin, ymax, xmax] conversion + inferred_salts fallback
    meds, _, _ = parse_vlm_json_payload(
        {
            "medicines": [
                {
                    "brand_name": "Chipon-D 40mg",
                    "dosage_form": "CAPSULE",
                    "inferred_salts": "Pantoprazole 40mg + Domperidone 30mg",
                    "raw_frequency": "1-0-0",
                    "food_timing": "BEFORE_FOOD",
                    "confidence": 0.91,
                    "box_2d": [180, 50, 220, 420],
                }
            ]
        },
        "PRESCRIPTION",
    )
    assert len(meds) == 1
    assert meds[0].bbox == [50.0, 180.0, 420.0, 220.0]
    assert meds[0].inferred_salts == "Pantoprazole 40mg + Domperidone 30mg"

    # 3. Regional brand absent from CSV still triggers duplicate salt + Jan Aushadhi savings via inferred_salts
    demo = isolated_client.post("/api/v1/auth/demo-session")
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}
    pid = isolated_client.post(
        "/api/v1/profiles",
        headers=headers,
        json={"full_name": "Vision Test", "relation": "Father", "age": 64, "preferred_language": "en"},
    ).json()["id"]

    isolated_client.post(
        "/api/v1/medications/audit",
        headers=headers,
        json={
            "profile_id": pid,
            "medicines": [
                {
                    "brand_name": "Pan-D Capsule",
                    "dosage_form": "CAPSULE",
                    "raw_frequency": "1-0-0",
                    "morning_dose": 1.0,
                    "food_timing": "BEFORE_FOOD",
                    "confidence": 0.96,
                }
            ],
        },
    )

    audit_regional = isolated_client.post(
        "/api/v1/medications/audit",
        headers=headers,
        json={"profile_id": pid, "medicines": [meds[0].model_dump()]},
    )
    assert audit_regional.status_code == 200
    body = audit_regional.json()
    assert len(body["duplicate_alerts"]) == 1
    assert body["duplicate_alerts"][0]["severity"] == "HIGH"
    assert len(body["savings_analysis"][0]["alternatives"]) >= 1

    # 4. System integrations status endpoint
    integ = isolated_client.get("/api/v1/system/integrations", headers=headers)
    assert integ.status_code == 200
    assert integ.json()["rapidocr_available"] is True


def test_neon_database_url_normalization():
    from app.database import normalize_database_url

    neon_url = (
        "postgresql://neondb_owner:secret@ep-cool-rain-123456.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require&channel_binding=require"
    )
    norm_url, use_ssl = normalize_database_url(neon_url)
    assert norm_url == (
        "postgresql+asyncpg://neondb_owner:secret@"
        "ep-cool-rain-123456.us-east-2.aws.neon.tech/neondb"
    )
    assert use_ssl is True

    heroku_style, use_ssl_2 = normalize_database_url(
        "postgres://user:pass@db.example.com/app?sslmode=require&application_name=notifyy"
    )
    assert heroku_style == "postgresql+asyncpg://user:pass@db.example.com/app?application_name=notifyy"
    assert use_ssl_2 is True

    sqlite_url, use_ssl_sqlite = normalize_database_url("sqlite+aiosqlite:///./dawalens.db")
    assert sqlite_url == "sqlite+aiosqlite:///./dawalens.db"
    assert use_ssl_sqlite is False
