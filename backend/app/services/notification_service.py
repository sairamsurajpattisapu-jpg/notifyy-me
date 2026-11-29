import asyncio
from datetime import date, datetime
from typing import Any, Dict, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models import (
    ActiveMedication,
    FamilyProfile,
    Notification,
    NotificationPreference,
)
from app.services.sms_gateway import dispatch_sms


async def get_or_create_preferences(
    db: AsyncSession,
    user_id: UUID,
    default_phone: Optional[str] = None,
) -> NotificationPreference:
    res = await db.execute(
        select(NotificationPreference).where(
            NotificationPreference.user_id == user_id
        )
    )
    pref = res.scalar_one_or_none()
    if not pref:
        pref = NotificationPreference(
            user_id=user_id,
            phone_e164=default_phone,
            sms_enabled=True,
            preferred_lang="en",
        )
        db.add(pref)
        await db.flush()
    return pref


async def emit_alert(
    db: AsyncSession,
    user_id: UUID,
    category: str,
    severity: str,
    title: str,
    message: str,
    action_tab: str = "scan",
    profile_id: Optional[UUID] = None,
    metadata_json: Optional[Dict[str, Any]] = None,
    sms_template_key: Optional[str] = None,
    sms_vars: Optional[Dict[str, str]] = None,
) -> Notification:
    """
    Persist an in-app Notification and optionally dispatch a localized SMS
    based on the user's NotificationPreference.
    """
    pref = await get_or_create_preferences(db, user_id)
    sms_sent = False

    should_sms = False
    if pref.sms_enabled and pref.phone_e164 and sms_template_key:
        if category == "DUPLICATE_SALT" and pref.alert_duplicate_salt:
            should_sms = True
        elif category == "LAB_DRIFT" and pref.alert_lab_drift:
            should_sms = True
        elif category == "PILL_REMINDER" and pref.alert_pill_reminders:
            should_sms = True

    if should_sms and pref.phone_e164 and sms_template_key:
        try:
            await dispatch_sms(
                db=db,
                phone_e164=pref.phone_e164,
                template_key=sms_template_key,
                language=pref.preferred_lang,
                user_id=user_id,
                profile_id=profile_id,
                **(sms_vars or {}),
            )
            sms_sent = True
        except Exception:
            sms_sent = False

    notif = Notification(
        user_id=user_id,
        profile_id=profile_id,
        category=category,
        severity=severity,
        title=title,
        message=message,
        action_tab=action_tab,
        metadata_json=metadata_json,
        is_read=False,
        sms_dispatched=sms_sent,
    )
    db.add(notif)
    await db.flush()
    return notif


def _is_in_quiet_hours(now_hhmm: str, start_hhmm: str, end_hhmm: str) -> bool:
    if start_hhmm <= end_hhmm:
        return start_hhmm <= now_hhmm <= end_hhmm
    return now_hhmm >= start_hhmm or now_hhmm <= end_hhmm


async def run_reminder_tick(db: AsyncSession, now: Optional[datetime] = None) -> int:
    """
    Check active NotificationPreferences and dispatch deduplicated Morning,
    Afternoon, and Night pill reminders.
    """
    current = now or datetime.now()
    now_hhmm = current.strftime("%H:%M")
    today_str = date.today().isoformat()

    prefs = list((await db.execute(select(NotificationPreference))).scalars().all())
    dispatched_count = 0

    for pref in prefs:
        if not pref.alert_pill_reminders:
            continue
        if _is_in_quiet_hours(now_hhmm, pref.quiet_hours_start, pref.quiet_hours_end):
            continue

        slots = [
            ("Morning", pref.morning_time, "morning_dose"),
            ("Afternoon", pref.afternoon_time, "afternoon_dose"),
            ("Night", pref.night_time, "night_dose"),
        ]

        profiles = list(
            (
                await db.execute(
                    select(FamilyProfile).where(FamilyProfile.user_id == pref.user_id)
                )
            )
            .scalars()
            .all()
        )
        for profile in profiles:
            meds = list(
                (
                    await db.execute(
                        select(ActiveMedication).where(
                            ActiveMedication.profile_id == profile.id,
                            ActiveMedication.is_active == True,  # noqa: E712
                        )
                    )
                )
                .scalars()
                .all()
            )
            if not meds:
                continue

            for slot_name, slot_hhmm, dose_attr in slots:
                if now_hhmm < slot_hhmm:
                    continue
                slot_meds = [m for m in meds if float(getattr(m, dose_attr, 0)) > 0]
                if not slot_meds:
                    continue

                dedupe_key = f"{today_str}:{profile.id}:{slot_name}"
                existing = (
                    await db.execute(
                        select(Notification).where(
                            Notification.user_id == pref.user_id,
                            Notification.category == "PILL_REMINDER",
                            Notification.profile_id == profile.id,
                        )
                    )
                ).scalars().all()
                if any(
                    (n.metadata_json or {}).get("dedupe_key") == dedupe_key
                    for n in existing
                ):
                    continue

                med_summary = ", ".join(m.brand_name for m in slot_meds[:3])
                food_label = slot_meds[0].food_timing.replace("_", " ").title()
                await emit_alert(
                    db=db,
                    user_id=pref.user_id,
                    profile_id=profile.id,
                    category="PILL_REMINDER",
                    severity="INFO",
                    title=f"{slot_name} Pill Reminder — {profile.full_name}",
                    message=f"Time for {profile.full_name} to take {med_summary} ({food_label}).",
                    action_tab="routine",
                    metadata_json={"dedupe_key": dedupe_key, "slot": slot_name},
                    sms_template_key="PILL_REMINDER",
                    sms_vars={
                        "slot": slot_name,
                        "profile_name": profile.full_name,
                        "med_summary": med_summary,
                        "food_timing": food_label,
                    },
                )
                dispatched_count += 1

    await db.commit()
    return dispatched_count


async def reminder_scheduler_loop() -> None:
    """Background asyncio worker running every 60s inside FastAPI lifespan."""
    try:
        while True:
            try:
                async with AsyncSessionLocal() as db:
                    await run_reminder_tick(db)
            except Exception:
                pass
            await asyncio.sleep(60)
    except asyncio.CancelledError:
        return
