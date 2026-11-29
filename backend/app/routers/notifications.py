from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import (
    FamilyProfile,
    Notification,
    SMSDispatchLog,
    User,
)
from app.schemas import (
    NotificationFeedResponse,
    NotificationOut,
    NotificationPreferenceOut,
    NotificationPreferenceUpdate,
    SMSDispatchLogOut,
    TestSMSRequest,
)
from app.services.auth_service import get_current_user, get_owned_profile
from app.services.notification_service import emit_alert, get_or_create_preferences
from app.services.sms_gateway import normalize_indian_phone

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationFeedResponse)
async def list_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = list(
        (
            await db.execute(
                select(Notification)
                .where(Notification.user_id == current_user.id)
                .order_by(Notification.created_at.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    unread_count = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read == False,  # noqa: E712
            )
        )
    ).scalar_one()

    return NotificationFeedResponse(
        unread_count=int(unread_count),
        items=[NotificationOut.model_validate(r) for r in rows],
    )


@router.patch("/{notification_id}/read", response_model=NotificationOut)
async def mark_notification_read(
    notification_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found")

    row.is_read = True
    await db.commit()
    await db.refresh(row)
    return NotificationOut.model_validate(row)


@router.post("/read-all")
async def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.is_read == False,  # noqa: E712
        )
        .values(is_read=True)
    )
    await db.commit()
    return {"status": "ok"}


@router.get("/preferences", response_model=NotificationPreferenceOut)
async def get_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    pref = await get_or_create_preferences(
        db, current_user.id, default_phone=current_user.phone_e164
    )
    await db.commit()
    out = NotificationPreferenceOut.model_validate(pref)
    out.active_sms_provider = get_settings().SMS_PROVIDER
    return out


@router.put("/preferences", response_model=NotificationPreferenceOut)
async def update_preferences(
    payload: NotificationPreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    pref = await get_or_create_preferences(
        db, current_user.id, default_phone=current_user.phone_e164
    )
    updates = payload.model_dump(exclude_unset=True)
    if "phone_e164" in updates and updates["phone_e164"]:
        try:
            updates["phone_e164"] = normalize_indian_phone(updates["phone_e164"])
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    for k, v in updates.items():
        setattr(pref, k, v)
    await db.commit()
    await db.refresh(pref)
    out = NotificationPreferenceOut.model_validate(pref)
    out.active_sms_provider = get_settings().SMS_PROVIDER
    return out


@router.post("/test-sms", response_model=NotificationOut)
async def send_test_sms(
    payload: TestSMSRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    pref = await get_or_create_preferences(
        db, current_user.id, default_phone=current_user.phone_e164 or "+919876543210"
    )
    if not pref.phone_e164:
        pref.phone_e164 = "+919876543210"

    profile = None
    if payload.profile_id:
        profile = await get_owned_profile(db, payload.profile_id, current_user.id)
    else:
        profile = (
            await db.execute(
                select(FamilyProfile)
                .where(FamilyProfile.user_id == current_user.id)
                .limit(1)
            )
        ).scalar_one_or_none()

    profile_name = profile.full_name if profile else current_user.full_name

    if payload.template_key == "DUPLICATE_SALT_ALERT":
        notif = await emit_alert(
            db=db,
            user_id=current_user.id,
            profile_id=profile.id if profile else None,
            category="DUPLICATE_SALT",
            severity="CRITICAL",
            title=f"Test Duplicate Salt Alert — {profile_name}",
            message=(
                f"Pantocid DSR and Pan-D Capsule share identical "
                f"Domperidone 30mg + Pantoprazole 40mg."
            ),
            action_tab="scan",
            sms_template_key="DUPLICATE_SALT_ALERT",
            sms_vars={
                "profile_name": profile_name,
                "new_brand": "Pantocid DSR",
                "existing_brand": "Pan-D Capsule",
                "salt": "Domperidone 30mg + Pantoprazole 40mg",
            },
        )
    else:
        notif = await emit_alert(
            db=db,
            user_id=current_user.id,
            profile_id=profile.id if profile else None,
            category="PILL_REMINDER",
            severity="INFO",
            title=f"Test Pill Reminder — {profile_name}",
            message=f"Time for {profile_name} to take Telma 40, Pan-D Capsule (Morning).",
            action_tab="routine",
            sms_template_key="PILL_REMINDER",
            sms_vars={
                "slot": "Morning",
                "profile_name": profile_name,
                "med_summary": "Telma 40, Pan-D Capsule",
                "food_timing": "Before/After Food",
            },
        )

    await db.commit()
    await db.refresh(notif)
    return NotificationOut.model_validate(notif)


@router.get("/sms-outbox", response_model=List[SMSDispatchLogOut])
async def list_sms_outbox(
    limit: int = Query(default=25, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = list(
        (
            await db.execute(
                select(SMSDispatchLog)
                .where(SMSDispatchLog.user_id == current_user.id)
                .order_by(SMSDispatchLog.created_at.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [SMSDispatchLogOut.model_validate(r) for r in rows]
