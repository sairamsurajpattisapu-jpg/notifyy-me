from collections import defaultdict
from datetime import date
from typing import Dict, List
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import ActiveMedication, FamilyProfile, LabObservation, User
from app.schemas import (
    ActiveMedicationOut,
    BiomarkerPoint,
    BiomarkerTrendSeries,
    DuplicateSaltAlert,
    ExtractedMedicineItem,
    FamilyProfileCreate,
    FamilyProfileOut,
    FamilyProfileUpdate,
    LabObservationCreate,
    MedicationAuditResponse,
    ProfileScheduleResponse,
    ProfileTrendsResponse,
    ScheduleCardItem,
)
from app.services.auth_service import get_current_user, get_owned_profile
from app.services.lab_engine import (
    analyze_biomarker_series,
    canonicalise_biomarker_name,
    get_biomarker_metadata,
)
from app.services.notification_service import emit_alert
from app.services.pdf_brief import generate_doctor_brief_pdf
from app.services.salt_engine import (
    audit_medications_against_profile,
    detect_duplicate_salt_pair,
    format_salt_display,
)

router = APIRouter(prefix="/api/v1/profiles", tags=["Profiles"])


def _build_voice_string(
    lang: str,
    slot_label: str,
    brand: str,
    dose: float,
    food_timing: str,
) -> str:
    dose_str = f"{dose:g}"
    if lang == "hi":
        slot_hi = {
            "morning": "सुबह",
            "afternoon": "दोपहर",
            "night": "रात",
            "sos": "जरूरत पड़ने पर",
        }.get(slot_label, "सुबह")
        food_hi = {
            "BEFORE_FOOD": "खाली पेट, खाने से पहले",
            "AFTER_FOOD": "खाने के बाद",
            "ANY": "किसी भी समय",
        }.get(food_timing, "खाने के बाद")
        return f"{slot_hi} {brand} की {dose_str} गोली {food_hi} लें।"

    if lang == "te":
        slot_te = {
            "morning": "ఉదయం",
            "afternoon": "మధ్యాహ్నం",
            "night": "రాత్రి",
            "sos": "అవసరమైనప్పుడు",
        }.get(slot_label, "ఉదయం")
        food_te = {
            "BEFORE_FOOD": "ఖాళీ కడుపుతో, భోజనానికి ముందు",
            "AFTER_FOOD": "భోజనం తర్వాత",
            "ANY": "ఎప్పుడైనా",
        }.get(food_timing, "భోజనం తర్వాత")
        return f"{slot_te} {brand} {dose_str} మాత్ర {food_te} వేసుకోండి."

    food_en = {
        "BEFORE_FOOD": "before food on an empty stomach",
        "AFTER_FOOD": "after food",
        "ANY": "at any time",
    }.get(food_timing, "after food")
    slot_en = "when needed" if slot_label == "sos" else f"in the {slot_label}"
    return f"Take {dose_str} tablet of {brand} {slot_en}, {food_en}."


@router.get("", response_model=List[FamilyProfileOut])
async def list_profiles(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(FamilyProfile)
        .where(FamilyProfile.user_id == current_user.id)
        .order_by(FamilyProfile.created_at.asc())
    )
    profiles = list(res.scalars().all())

    counts_res = await db.execute(
        select(ActiveMedication.profile_id, func.count(ActiveMedication.id))
        .where(ActiveMedication.is_active == True)  # noqa: E712
        .group_by(ActiveMedication.profile_id)
    )
    counts_map = {row[0]: int(row[1]) for row in counts_res.all()}

    out: List[FamilyProfileOut] = []
    for p in profiles:
        item = FamilyProfileOut.model_validate(p)
        item.active_med_count = counts_map.get(p.id, 0)
        out.append(item)
    return out


@router.post("", response_model=FamilyProfileOut)
async def create_profile(
    payload: FamilyProfileCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = FamilyProfile(
        user_id=current_user.id,
        full_name=payload.full_name,
        relation=payload.relation,
        age=payload.age,
        preferred_language=payload.preferred_language,
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return FamilyProfileOut.model_validate(profile)


@router.patch("/{profile_id}", response_model=FamilyProfileOut)
async def update_profile(
    profile_id: UUID,
    payload: FamilyProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(profile, k, v)
    await db.commit()
    await db.refresh(profile)
    return FamilyProfileOut.model_validate(profile)


@router.delete("/{profile_id}")
async def delete_profile(
    profile_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)
    await db.delete(profile)
    await db.commit()
    return {"status": "deleted", "id": str(profile_id)}


@router.post("/{profile_id}/medications", response_model=MedicationAuditResponse)
async def add_profile_medications(
    profile_id: UUID,
    medicines: List[ExtractedMedicineItem],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)

    settings = get_settings()
    alerts, savings_groups, resolved_map = await audit_medications_against_profile(
        db, profile_id, medicines
    )

    saved: List[ActiveMedication] = []
    for item in medicines:
        cat_med, _ = resolved_map.get(item.brand_name, (None, 0.0))
        canonical_key = cat_med.canonical_salt_key if cat_med else None
        salt_display = (
            format_salt_display(canonical_key)
            if canonical_key
            else (item.strength_text or "Pending Verification")
        )
        salt_count = cat_med.salt_count if cat_med else 1
        needs_verif = item.confidence < settings.CONFIDENCE_THRESHOLD or salt_count >= 3

        med_row = ActiveMedication(
            profile_id=profile_id,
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


@router.get("/{profile_id}/schedule", response_model=ProfileScheduleResponse)
async def get_profile_schedule(
    profile_id: UUID,
    lang: str | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)

    active_lang = lang if lang in ("en", "hi", "te") else profile.preferred_language
    if active_lang not in ("en", "hi", "te"):
        active_lang = "en"

    meds_res = await db.execute(
        select(ActiveMedication)
        .where(
            ActiveMedication.profile_id == profile_id,
            ActiveMedication.is_active == True,  # noqa: E712
        )
        .order_by(ActiveMedication.created_at.asc())
    )
    meds = list(meds_res.scalars().all())
    today = date.today()

    morning: List[ScheduleCardItem] = []
    afternoon: List[ScheduleCardItem] = []
    night: List[ScheduleCardItem] = []
    sos: List[ScheduleCardItem] = []

    for m in meds:
        is_taken = bool(m.taken_today and m.taken_date == today)
        if float(m.morning_dose) > 0:
            morning.append(
                ScheduleCardItem(
                    id=m.id,
                    brand_name=m.brand_name,
                    salt_display=m.salt_display,
                    dose_count=float(m.morning_dose),
                    food_timing=m.food_timing,
                    needs_verification=m.needs_verification,
                    taken_today=is_taken,
                    voice_text=_build_voice_string(
                        active_lang, "morning", m.brand_name, float(m.morning_dose), m.food_timing
                    ),
                )
            )
        if float(m.afternoon_dose) > 0:
            afternoon.append(
                ScheduleCardItem(
                    id=m.id,
                    brand_name=m.brand_name,
                    salt_display=m.salt_display,
                    dose_count=float(m.afternoon_dose),
                    food_timing=m.food_timing,
                    needs_verification=m.needs_verification,
                    taken_today=is_taken,
                    voice_text=_build_voice_string(
                        active_lang, "afternoon", m.brand_name, float(m.afternoon_dose), m.food_timing
                    ),
                )
            )
        if float(m.night_dose) > 0:
            night.append(
                ScheduleCardItem(
                    id=m.id,
                    brand_name=m.brand_name,
                    salt_display=m.salt_display,
                    dose_count=float(m.night_dose),
                    food_timing=m.food_timing,
                    needs_verification=m.needs_verification,
                    taken_today=is_taken,
                    voice_text=_build_voice_string(
                        active_lang, "night", m.brand_name, float(m.night_dose), m.food_timing
                    ),
                )
            )
        if m.sos_only:
            sos.append(
                ScheduleCardItem(
                    id=m.id,
                    brand_name=m.brand_name,
                    salt_display=m.salt_display,
                    dose_count=1.0,
                    food_timing=m.food_timing,
                    needs_verification=m.needs_verification,
                    taken_today=is_taken,
                    voice_text=_build_voice_string(
                        active_lang, "sos", m.brand_name, 1.0, m.food_timing
                    ),
                )
            )

    all_voice = " ".join(c.voice_text for c in (morning + afternoon + night + sos))
    if not all_voice:
        all_voice = {
            "en": f"No active medicines scheduled for {profile.full_name}.",
            "hi": f"{profile.full_name} के लिए कोई सक्रिय दवा निर्धारित नहीं है।",
            "te": f"{profile.full_name} కోసం ప్రస్తుతం మందులు ఏవీ షెడ్యూల్ చేయబడలేదు.",
        }[active_lang]

    return ProfileScheduleResponse(
        profile_id=profile.id,
        profile_name=profile.full_name,
        language=active_lang,  # type: ignore[arg-type]
        morning=morning,
        afternoon=afternoon,
        night=night,
        sos=sos,
        full_routine_voice_text=all_voice,
    )


async def _compute_profile_trends(
    db: AsyncSession, profile_id: UUID
) -> List[BiomarkerTrendSeries]:
    obs_res = await db.execute(
        select(LabObservation)
        .where(LabObservation.profile_id == profile_id)
        .order_by(LabObservation.report_date.asc())
    )
    rows = list(obs_res.scalars().all())
    grouped: Dict[str, List[LabObservation]] = defaultdict(list)
    for row in rows:
        grouped[row.biomarker_code].append(row)

    series_list: List[BiomarkerTrendSeries] = []
    for code, items in grouped.items():
        points = [
            BiomarkerPoint(
                report_date=i.report_date,
                observed_value=float(i.observed_value),
                unit=i.unit,
                ref_low=float(i.ref_low) if i.ref_low is not None else None,
                ref_high=float(i.ref_high) if i.ref_high is not None else None,
            )
            for i in items
        ]
        series_list.append(
            analyze_biomarker_series(
                code=code,
                label=items[-1].biomarker_label,
                unit=items[-1].unit,
                points=points,
            )
        )
    return series_list


@router.get("/{profile_id}/trends", response_model=ProfileTrendsResponse)
async def get_profile_trends(
    profile_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)
    series = await _compute_profile_trends(db, profile_id)
    return ProfileTrendsResponse(
        profile_id=profile.id,
        profile_name=profile.full_name,
        series=series,
    )


@router.post("/{profile_id}/observations", response_model=ProfileTrendsResponse)
async def add_lab_observation(
    profile_id: UUID,
    payload: LabObservationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)

    code = canonicalise_biomarker_name(payload.biomarker_code)
    label, default_unit, r_low, r_high, _ = get_biomarker_metadata(code)
    obs = LabObservation(
        profile_id=profile_id,
        biomarker_code=code,
        biomarker_label=label,
        observed_value=payload.observed_value,
        unit=payload.unit or default_unit,
        ref_low=payload.ref_low if payload.ref_low is not None else r_low,
        ref_high=payload.ref_high if payload.ref_high is not None else r_high,
        report_date=payload.report_date,
    )
    db.add(obs)
    await db.flush()

    series = await _compute_profile_trends(db, profile_id)
    updated_bm = next((s for s in series if s.biomarker_code == code), None)
    if updated_bm and updated_bm.status in ("WATCHLIST_DRIFT", "OUT_OF_RANGE"):
        await emit_alert(
            db=db,
            user_id=current_user.id,
            profile_id=profile.id,
            category="LAB_DRIFT",
            severity="WARNING",
            title=f"{updated_bm.biomarker_code} Drift — {profile.full_name}",
            message=updated_bm.clinical_summary,
            action_tab="trends",
            sms_template_key="LAB_DRIFT_ALERT",
            sms_vars={
                "profile_name": profile.full_name,
                "biomarker": updated_bm.biomarker_label,
                "delta": f"{updated_bm.pct_delta:+.1f}",
                "value": f"{updated_bm.latest_value:g}",
                "unit": updated_bm.unit,
            },
        )

    await db.commit()
    return ProfileTrendsResponse(
        profile_id=profile.id,
        profile_name=profile.full_name,
        series=series,
    )


@router.get("/{profile_id}/doctor-brief")
async def download_doctor_brief(
    profile_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await get_owned_profile(db, profile_id, current_user.id)

    meds_res = await db.execute(
        select(ActiveMedication).where(
            ActiveMedication.profile_id == profile_id,
            ActiveMedication.is_active == True,  # noqa: E712
        )
    )
    meds = list(meds_res.scalars().all())

    alerts: List[DuplicateSaltAlert] = []
    for i in range(len(meds)):
        for j in range(i + 1, len(meds)):
            a = detect_duplicate_salt_pair(
                meds[i].brand_name,
                meds[i].canonical_salt_key or "",
                meds[j].brand_name,
                meds[j].canonical_salt_key or "",
            )
            if a:
                alerts.append(a)

    trends = await _compute_profile_trends(db, profile_id)
    payload_bytes, media_type = generate_doctor_brief_pdf(profile, meds, alerts, trends)
    ext = "pdf" if media_type == "application/pdf" else "html"
    filename = f"NotifyyMe_Doctor_Brief_{profile.relation}.{ext}"

    return Response(
        content=payload_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
