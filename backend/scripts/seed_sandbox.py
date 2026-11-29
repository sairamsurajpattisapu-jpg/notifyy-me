"""
Idempotent sandbox seeder for Notifyy Me demo user (ramesh.demo@notifyyme.in),
family profiles, active medications, longitudinal lab trends, initial
clinical notifications, and SMS sandbox outbox logs.

Usage:
    python scripts/seed_sandbox.py
"""
import asyncio
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import delete, or_, select, text
from app.database import AsyncSessionLocal, Base, engine
from app.models import (
    ActiveMedication,
    FamilyProfile,
    LabObservation,
    Notification,
    NotificationPreference,
    SMSDispatchLog,
    User,
)
from app.services.auth_service import hash_password


async def _ensure_sqlite_columns() -> None:
    """Ensure new columns & tables exist on existing SQLite DB without dropping medicine_catalogue."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if engine.dialect.name == "sqlite":
            med_cols = {
                c[1]
                for c in (
                    await conn.execute(text("PRAGMA table_info(active_medications);"))
                ).fetchall()
            }
            if "taken_today" not in med_cols:
                await conn.execute(
                    text("ALTER TABLE active_medications ADD COLUMN taken_today BOOLEAN NOT NULL DEFAULT 0;")
                )
            if "taken_date" not in med_cols:
                await conn.execute(
                    text("ALTER TABLE active_medications ADD COLUMN taken_date DATE;")
                )

            user_cols = {
                c[1]
                for c in (
                    await conn.execute(text("PRAGMA table_info(users);"))
                ).fetchall()
            }
            user_migrations = [
                ("phone_e164", "ALTER TABLE users ADD COLUMN phone_e164 TEXT;"),
                ("password_hash", "ALTER TABLE users ADD COLUMN password_hash TEXT;"),
                ("is_active", "ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1;"),
                ("is_phone_verified", "ALTER TABLE users ADD COLUMN is_phone_verified BOOLEAN NOT NULL DEFAULT 0;"),
                ("updated_at", "ALTER TABLE users ADD COLUMN updated_at DATETIME;"),
            ]
            for col_name, ddl in user_migrations:
                if col_name not in user_cols:
                    await conn.execute(text(ddl))


async def seed_sandbox() -> None:
    await _ensure_sqlite_columns()

    async with AsyncSessionLocal() as session:
        user = (
            await session.execute(
                select(User).where(
                    or_(
                        User.email == "ramesh.demo@notifyyme.in",
                        User.email == "ramesh.demo@dawalens.in",
                        User.email == "demo@dawalens.in",
                    )
                )
            )
        ).scalar_one_or_none()

        if not user:
            user = User(
                email="ramesh.demo@notifyyme.in",
                full_name="Sharma Family",
                phone_e164="+919876543210",
                password_hash=hash_password("NotifyyMeDemo!2026"),
                is_active=True,
                is_phone_verified=True,
                plan_tier="FAMILY_PRO",
                monthly_scan_count=1,
            )
            session.add(user)
            await session.flush()
        else:
            user.email = "ramesh.demo@notifyyme.in"
            user.full_name = "Sharma Family"
            user.phone_e164 = "+919876543210"
            user.password_hash = hash_password("NotifyyMeDemo!2026")
            user.is_active = True
            user.is_phone_verified = True
            user.plan_tier = "FAMILY_PRO"

        # Clean existing demo data while preserving medicine_catalogue
        await session.execute(delete(FamilyProfile))
        await session.execute(delete(Notification))
        await session.execute(delete(SMSDispatchLog))
        await session.execute(delete(NotificationPreference))
        await session.flush()

        # Notification Preferences
        session.add(
            NotificationPreference(
                user_id=user.id,
                phone_e164="+919876543210",
                sms_enabled=True,
                preferred_lang="te",
                alert_duplicate_salt=True,
                alert_lab_drift=True,
                alert_pill_reminders=True,
                morning_time="08:00",
                afternoon_time="13:30",
                night_time="20:30",
                quiet_hours_start="22:30",
                quiet_hours_end="06:30",
            )
        )

        # Profile 1: Ramesh Sharma (Father, 64)
        ramesh = FamilyProfile(
            user_id=user.id,
            full_name="Ramesh Sharma",
            relation="Father",
            age=64,
            preferred_language="te",
        )
        # Profile 2: Sunita Sharma (Mother, 59)
        sunita = FamilyProfile(
            user_id=user.id,
            full_name="Sunita Sharma",
            relation="Mother",
            age=59,
            preferred_language="hi",
        )
        # Profile 3: Aarav Sharma (Self, 32)
        aarav = FamilyProfile(
            user_id=user.id,
            full_name="Aarav Sharma",
            relation="Self",
            age=32,
            preferred_language="en",
        )
        session.add_all([ramesh, sunita, aarav])
        await session.flush()

        # Ramesh: 4 active medications across Morning, Afternoon, and Night
        session.add_all(
            [
                ActiveMedication(
                    profile_id=ramesh.id,
                    brand_name="Telma 40",
                    canonical_salt_key="telmisartan:40mg",
                    salt_display="Telmisartan 40mg",
                    salt_count=1,
                    morning_dose=1.0,
                    afternoon_dose=0.0,
                    night_dose=0.0,
                    sos_only=False,
                    food_timing="AFTER_FOOD",
                    confidence_score=0.97,
                    needs_verification=False,
                    is_active=True,
                ),
                ActiveMedication(
                    profile_id=ramesh.id,
                    brand_name="Glycomet-GP 1",
                    canonical_salt_key="glimepiride:1mg|metformin:500mg",
                    salt_display="Glimepiride 1mg + Metformin 500mg",
                    salt_count=2,
                    morning_dose=1.0,
                    afternoon_dose=1.0,
                    night_dose=0.0,
                    sos_only=False,
                    food_timing="BEFORE_FOOD",
                    confidence_score=0.95,
                    needs_verification=False,
                    is_active=True,
                ),
                ActiveMedication(
                    profile_id=ramesh.id,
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
                ),
                ActiveMedication(
                    profile_id=ramesh.id,
                    brand_name="Atorva 10",
                    canonical_salt_key="atorvastatin:10mg",
                    salt_display="Atorvastatin 10mg",
                    salt_count=1,
                    morning_dose=0.0,
                    afternoon_dose=0.0,
                    night_dose=1.0,
                    sos_only=False,
                    food_timing="AFTER_FOOD",
                    confidence_score=0.98,
                    needs_verification=False,
                    is_active=True,
                ),
            ]
        )

        # Ramesh: 4 historical lab dates (Jan, Apr, Jul, Oct 2026)
        session.add_all(
            [
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="HBA1C",
                    biomarker_label="HbA1c (Glycated Haemoglobin)",
                    observed_value=5.6,
                    unit="%",
                    ref_low=4.0,
                    ref_high=6.4,
                    report_date=date(2026, 1, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="HBA1C",
                    biomarker_label="HbA1c (Glycated Haemoglobin)",
                    observed_value=5.9,
                    unit="%",
                    ref_low=4.0,
                    ref_high=6.4,
                    report_date=date(2026, 4, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="HBA1C",
                    biomarker_label="HbA1c (Glycated Haemoglobin)",
                    observed_value=6.1,
                    unit="%",
                    ref_low=4.0,
                    ref_high=6.4,
                    report_date=date(2026, 7, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="HBA1C",
                    biomarker_label="HbA1c (Glycated Haemoglobin)",
                    observed_value=6.4,
                    unit="%",
                    ref_low=4.0,
                    ref_high=6.4,
                    report_date=date(2026, 10, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="EGFR",
                    biomarker_label="Estimated GFR (eGFR)",
                    observed_value=88.0,
                    unit="mL/min/1.73m²",
                    ref_low=60.0,
                    ref_high=120.0,
                    report_date=date(2026, 1, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="EGFR",
                    biomarker_label="Estimated GFR (eGFR)",
                    observed_value=84.0,
                    unit="mL/min/1.73m²",
                    ref_low=60.0,
                    ref_high=120.0,
                    report_date=date(2026, 4, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="EGFR",
                    biomarker_label="Estimated GFR (eGFR)",
                    observed_value=81.0,
                    unit="mL/min/1.73m²",
                    ref_low=60.0,
                    ref_high=120.0,
                    report_date=date(2026, 7, 15),
                ),
                LabObservation(
                    profile_id=ramesh.id,
                    biomarker_code="EGFR",
                    biomarker_label="Estimated GFR (eGFR)",
                    observed_value=78.0,
                    unit="mL/min/1.73m²",
                    ref_low=60.0,
                    ref_high=120.0,
                    report_date=date(2026, 10, 15),
                ),
            ]
        )

        # Sunita: 3 active medications + TSH & Vitamin B12 trends
        session.add_all(
            [
                ActiveMedication(
                    profile_id=sunita.id,
                    brand_name="Thyronorm 50",
                    canonical_salt_key="levothyroxine:50mcg",
                    salt_display="Levothyroxine 50mcg",
                    salt_count=1,
                    morning_dose=1.0,
                    afternoon_dose=0.0,
                    night_dose=0.0,
                    sos_only=False,
                    food_timing="BEFORE_FOOD",
                    confidence_score=0.98,
                    needs_verification=False,
                    is_active=True,
                ),
                ActiveMedication(
                    profile_id=sunita.id,
                    brand_name="Shelcal 500",
                    canonical_salt_key="calcium:500mg|vitamin d3:250iu",
                    salt_display="Calcium 500mg + Vitamin D3 250iu",
                    salt_count=2,
                    morning_dose=0.0,
                    afternoon_dose=1.0,
                    night_dose=0.0,
                    sos_only=False,
                    food_timing="AFTER_FOOD",
                    confidence_score=0.95,
                    needs_verification=False,
                    is_active=True,
                ),
                ActiveMedication(
                    profile_id=sunita.id,
                    brand_name="Dolo 650",
                    canonical_salt_key="paracetamol:650mg",
                    salt_display="Paracetamol 650mg",
                    salt_count=1,
                    morning_dose=0.0,
                    afternoon_dose=0.0,
                    night_dose=0.0,
                    sos_only=True,
                    food_timing="AFTER_FOOD",
                    confidence_score=0.98,
                    needs_verification=False,
                    is_active=True,
                ),
            ]
        )

        session.add_all(
            [
                LabObservation(
                    profile_id=sunita.id,
                    biomarker_code="TSH",
                    biomarker_label="Thyroid Stimulating Hormone (TSH)",
                    observed_value=3.2,
                    unit="µIU/mL",
                    ref_low=0.4,
                    ref_high=4.5,
                    report_date=date(2026, 2, 10),
                ),
                LabObservation(
                    profile_id=sunita.id,
                    biomarker_code="TSH",
                    biomarker_label="Thyroid Stimulating Hormone (TSH)",
                    observed_value=3.8,
                    unit="µIU/mL",
                    ref_low=0.4,
                    ref_high=4.5,
                    report_date=date(2026, 6, 12),
                ),
                LabObservation(
                    profile_id=sunita.id,
                    biomarker_code="TSH",
                    biomarker_label="Thyroid Stimulating Hormone (TSH)",
                    observed_value=4.2,
                    unit="µIU/mL",
                    ref_low=0.4,
                    ref_high=4.5,
                    report_date=date(2026, 10, 14),
                ),
                LabObservation(
                    profile_id=sunita.id,
                    biomarker_code="VIT_B12",
                    biomarker_label="Vitamin B12",
                    observed_value=340.0,
                    unit="pg/mL",
                    ref_low=200.0,
                    ref_high=900.0,
                    report_date=date(2026, 2, 10),
                ),
                LabObservation(
                    profile_id=sunita.id,
                    biomarker_code="VIT_B12",
                    biomarker_label="Vitamin B12",
                    observed_value=295.0,
                    unit="pg/mL",
                    ref_low=200.0,
                    ref_high=900.0,
                    report_date=date(2026, 10, 14),
                ),
            ]
        )

        # Initial Clinical Notifications (3)
        session.add_all(
            [
                Notification(
                    user_id=user.id,
                    profile_id=ramesh.id,
                    category="DUPLICATE_SALT",
                    severity="CRITICAL",
                    title="Cross-Doctor Salt Overlap Watch — Ramesh Sharma",
                    message=(
                        "Active Pan-D Capsule contains Domperidone 30mg + Pantoprazole 40mg. "
                        "Avoid duplicating with Pantocid DSR."
                    ),
                    action_tab="scan",
                    is_read=False,
                    sms_dispatched=True,
                ),
                Notification(
                    user_id=user.id,
                    profile_id=ramesh.id,
                    category="LAB_DRIFT",
                    severity="WARNING",
                    title="HbA1c Pre-Threshold Drift — Ramesh Sharma",
                    message=(
                        "HbA1c rose monotonically (+14.3%: 5.6% → 6.4%) across 4 tests in 2026. "
                        "Download Doctor Brief before next visit."
                    ),
                    action_tab="trends",
                    is_read=False,
                    sms_dispatched=True,
                ),
                Notification(
                    user_id=user.id,
                    profile_id=ramesh.id,
                    category="PILL_REMINDER",
                    severity="INFO",
                    title="Morning Pill Reminder — Ramesh Sharma",
                    message=(
                        "Time for Ramesh Sharma to take Telma 40, Glycomet-GP 1, and Pan-D Capsule."
                    ),
                    action_tab="routine",
                    is_read=False,
                    sms_dispatched=False,
                ),
            ]
        )

        # Sample SMS Sandbox Outbox Logs (2)
        session.add_all(
            [
                SMSDispatchLog(
                    user_id=user.id,
                    profile_id=ramesh.id,
                    recipient_masked="+91-98XXXX3210",
                    recipient_e164="+919876543210",
                    provider="mock",
                    template_key="DUPLICATE_SALT_ALERT",
                    language="te",
                    message_body=(
                        "Notifyy Me హెచ్చరిక (Ramesh Sharma): Pantocid DSR మరియు Pan-D Capsule లో "
                        "ఒకే సాల్ట్ (Domperidone 30mg + Pantoprazole 40mg) ఉంది. డాక్టర్‌ను సంప్రదించండి."
                    ),
                    status="DELIVERED_SANDBOX",
                    provider_message_id="mock_seed_salt_01",
                ),
                SMSDispatchLog(
                    user_id=user.id,
                    profile_id=ramesh.id,
                    recipient_masked="+91-98XXXX3210",
                    recipient_e164="+919876543210",
                    provider="mock",
                    template_key="LAB_DRIFT_ALERT",
                    language="te",
                    message_body=(
                        "Notifyy Me హెల్త్ వాచ్ (Ramesh Sharma): HbA1c లో +14.3% మార్పు (6.4 %) "
                        "కనిపించింది. డాక్టర్ బ्रीఫ్ చూడండి."
                    ),
                    status="DELIVERED_SANDBOX",
                    provider_message_id="mock_seed_lab_02",
                ),
            ]
        )

        await session.commit()
    print("Sandbox demo user (ramesh.demo@notifyyme.in), profiles, notifications, and SMS logs seeded.")


if __name__ == "__main__":
    asyncio.run(seed_sandbox())
