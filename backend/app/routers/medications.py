from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import ActiveMedication, User
from app.schemas import (
    ActiveMedicationOut,
    MedicationAuditRequest,
    MedicationAuditResponse,
    MedicationPatchRequest,
)
from app.services.auth_service import get_current_user, get_owned_profile
from app.services.notification_service import emit_alert
from app.services.salt_engine import (
    audit_medications_against_profile,
    build_canonical_salt_key,
    format_salt_display,
)

router = APIRouter(prefix="/api/v1/medications", tags=["Medications"])


@router.post("/audit", response_model=MedicationAuditResponse)
async def audit_and_save_medications(
    payload: MedicationAuditRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Accepts verified medicine items for a profile_id, persists confirmed items
    to active_medications, and returns updated duplicate_alerts and savings_analysis.
    """
    profile = await get_owned_profile(db, payload.profile_id, current_user.id)

    settings = get_settings()
    alerts, savings_groups, resolved_map = await audit_medications_against_profile(
        db, payload.profile_id, payload.medicines
    )

    saved: list[ActiveMedication] = []
    for item in payload.medicines:
        cat_med, _ = resolved_map.get(item.brand_name, (None, 0.0))
        if cat_med:
            canonical_key = cat_med.canonical_salt_key
            salt_count = cat_med.salt_count
        elif item.inferred_salts:
            canonical_key, salt_count, *_ = build_canonical_salt_key(item.inferred_salts)
        else:
            canonical_key = None
            salt_count = 1
        salt_display = (
            format_salt_display(canonical_key)
            if canonical_key
            else (item.strength_text or "Pending Verification")
        )
        needs_verif = item.confidence < settings.CONFIDENCE_THRESHOLD or salt_count >= 3

        med_row = ActiveMedication(
            profile_id=payload.profile_id,
            document_id=payload.document_id,
            brand_name=cat_med.brand_name if cat_med else item.brand_name,
            canonical_salt_key=canonical_key,
            salt_display=salt_display,
            salt_count=salt_count,
            morning_dose=item.morning_dose,
            afternoon_dose=item.afternoon_dose,
            night_dose=item.night_dose,
            sos_only=item.sos_only,
            food_timing=item.food_timing,
            confidence_score=item.confidence,
            needs_verification=needs_verif,
            is_active=True,
        )
        db.add(med_row)
        saved.append(med_row)

    for alert in alerts:
        await emit_alert(
            db=db,
            user_id=current_user.id,
            profile_id=profile.id,
            category="DUPLICATE_SALT",
            severity="CRITICAL" if alert.severity == "HIGH" else "WARNING",
            title=f"{alert.severity} Salt Overlap — {profile.full_name}",
            message=alert.clinical_note,
            action_tab="scan",
            sms_template_key="DUPLICATE_SALT_ALERT",
            sms_vars={
                "profile_name": profile.full_name,
                "new_brand": alert.new_brand,
                "existing_brand": alert.existing_brand,
                "salt": alert.shared_salts,
            },
        )

    await db.commit()
    for row in saved:
        await db.refresh(row)

    total_savings = round(
        sum(
            max((alt.estimated_monthly_savings_inr for alt in g.alternatives), default=0.0)
            for g in savings_groups
        ),
        2,
    )

    return MedicationAuditResponse(
        saved_medications=[ActiveMedicationOut.model_validate(r) for r in saved],
        duplicate_alerts=alerts,
        savings_analysis=savings_groups,
        total_monthly_savings_inr=total_savings,
    )


@router.patch("/{med_id}", response_model=ActiveMedicationOut)
async def update_medication(
    med_id: UUID,
    payload: MedicationPatchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ActiveMedication).where(ActiveMedication.id == med_id)
    )
    med = res.scalar_one_or_none()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found")
    await get_owned_profile(db, med.profile_id, current_user.id)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(med, field, value)

    await db.commit()
    await db.refresh(med)
    return ActiveMedicationOut.model_validate(med)


@router.patch("/{med_id}/toggle-taken", response_model=ActiveMedicationOut)
async def toggle_medication_taken(
    med_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ActiveMedication).where(ActiveMedication.id == med_id)
    )
    med = res.scalar_one_or_none()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found")
    await get_owned_profile(db, med.profile_id, current_user.id)

    today = date.today()
    currently_taken = bool(med.taken_today and med.taken_date == today)
    med.taken_today = not currently_taken
    med.taken_date = today if med.taken_today else None
    await db.commit()
    await db.refresh(med)
    return ActiveMedicationOut.model_validate(med)


@router.delete("/{med_id}")
async def delete_medication(
    med_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ActiveMedication).where(ActiveMedication.id == med_id)
    )
    med = res.scalar_one_or_none()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found")
    await get_owned_profile(db, med.profile_id, current_user.id)

    med.is_active = False
    await db.commit()
    return {"status": "deleted", "id": str(med_id)}
