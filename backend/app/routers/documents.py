import json
import time
from datetime import date
from typing import AsyncGenerator, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Document, LabObservation, User
from app.schemas import (
    DocumentIngestResponse,
    OCRBBoxItem,
    RapidFuzzMatchItem,
    TelemetryBreakdown,
)
from app.services.auth_service import get_current_user, get_owned_profile
from app.services.lab_engine import get_biomarker_metadata
from app.services.notification_service import emit_alert
from app.services.ocr_service import extract_ocr_layout
from app.services.pii_redactor import deskew_image_bytes, redact_pii
from app.services.salt_engine import audit_medications_against_profile
from app.services.vlm_service import extract_structured_data

router = APIRouter(prefix="/api/v1/documents", tags=["Documents"])


def _sse_event(event_name: str, data: dict) -> str:
    return f"event: {event_name}\ndata: {json.dumps(data)}\n\n"


@router.post("/ingest")
async def ingest_document(
    file: UploadFile = File(...),
    profile_id: UUID = Form(...),
    doc_type: Literal["PRESCRIPTION", "LAB_REPORT"] = Form("PRESCRIPTION"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Accepts multipart/form-data (file, profile_id, doc_type).
    Streams Server-Sent Events (stage_update) and emits final DocumentIngestResponse.
    """
    profile = await get_owned_profile(db, profile_id, current_user.id)

    file_bytes = await file.read()
    file_name = file.filename or "upload.png"
    settings = get_settings()

    async def event_stream() -> AsyncGenerator[str, None]:
        t_start = time.perf_counter()

        # Stage 1: Preprocess & PII Redaction
        yield _sse_event(
            "stage_update",
            {
                "stage": "PREPROCESS",
                "status": "running",
                "message": "Deskewing image & redacting DPDP PII identifiers...",
            },
        )
        t0 = time.perf_counter()
        deskewed = deskew_image_bytes(file_bytes)
        preprocess_ms = int((time.perf_counter() - t0) * 1000)

        # Stage 2: Surya OCR Layout Extraction
        yield _sse_event(
            "stage_update",
            {
                "stage": "OCR",
                "status": "running",
                "message": "Running Surya OCR layout & bounding-box extraction...",
            },
        )
        t1 = time.perf_counter()
        raw_text, ocr_bboxes = extract_ocr_layout(deskewed, file_name)
        redacted_text, pii_count = redact_pii(raw_text)
        ocr_ms = int((time.perf_counter() - t1) * 1000)

        # Stage 3: Multimodal Vision / VLM Structured Extraction
        yield _sse_event(
            "stage_update",
            {
                "stage": "VLM",
                "status": "running",
                "message": "Decoding prescription & handwriting via Multimodal Vision...",
            },
        )
        t2 = time.perf_counter()
        meds, biomarkers, raw_vlm_json, extraction_engine, extraction_notice = (
            await extract_structured_data(
                redacted_text=redacted_text,
                doc_type=doc_type,
                image_bytes=deskewed,
                file_name=file_name,
                ocr_bboxes=ocr_bboxes,
            )
        )
        if not ocr_bboxes and meds:
            ocr_bboxes = [
                OCRBBoxItem(
                    text=f"{m.brand_name} ({m.raw_frequency})",
                    bbox=m.bbox or [60.0, 120.0 + idx * 80.0, 900.0, 185.0 + idx * 80.0],
                    block_type="Medication",
                    confidence=m.confidence,
                )
                for idx, m in enumerate(meds)
            ]
        vlm_ms = int((time.perf_counter() - t2) * 1000)

        # Stage 4: Salt Audit or Lab Persistence
        audit_stage = "SALT_AUDIT" if doc_type == "PRESCRIPTION" else "LAB_AUDIT"
        yield _sse_event(
            "stage_update",
            {
                "stage": audit_stage,
                "status": "running",
                "message": (
                    "Running canonical salt matching & Jan Aushadhi savings..."
                    if doc_type == "PRESCRIPTION"
                    else "Canonicalising biomarkers & evaluating longitudinal drift..."
                ),
            },
        )
        t3 = time.perf_counter()
        duplicate_alerts = []
        savings_analysis = []
        low_conf_items = []
        rapidfuzz_matches = []
        salt_audit_ms = 0
        lab_audit_ms = 0

        if doc_type == "PRESCRIPTION":
            low_conf_items = [
                m for m in meds if m.confidence < settings.CONFIDENCE_THRESHOLD
            ]
            duplicate_alerts, savings_analysis, resolved_map = await audit_medications_against_profile(
                db, profile_id, meds
            )
            for query_brand, (cat_med, match_conf) in resolved_map.items():
                if cat_med:
                    rapidfuzz_matches.append(
                        RapidFuzzMatchItem(
                            query=query_brand,
                            matched_brand=cat_med.brand_name,
                            canonical_salt_key=cat_med.canonical_salt_key,
                            similarity_score=round(match_conf * 100.0, 1),
                            unit_price_inr=float(cat_med.price_per_unit),
                            is_jan_aushadhi=bool(cat_med.is_jan_aushadhi),
                        )
                    )
            salt_audit_ms = int((time.perf_counter() - t3) * 1000)
        else:
            lab_audit_ms = int((time.perf_counter() - t3) * 1000)

        total_ms = int((time.perf_counter() - t_start) * 1000)
        telemetry = TelemetryBreakdown(
            preprocess_ms=preprocess_ms,
            ocr_ms=ocr_ms,
            vlm_ms=vlm_ms,
            salt_audit_ms=salt_audit_ms,
            lab_audit_ms=lab_audit_ms,
            total_ms=total_ms,
        )

        doc_row = Document(
            profile_id=profile_id,
            doc_type=doc_type,
            file_name=file_name,
            ocr_bboxes=[b.model_dump() for b in ocr_bboxes],
            raw_vlm_json=raw_vlm_json,
            telemetry_ms=telemetry.model_dump(),
        )
        db.add(doc_row)
        await db.flush()

        if doc_type == "LAB_REPORT" and biomarkers:
            today = date.today()
            for bm in biomarkers:
                label, default_unit, r_low, r_high, _ = get_biomarker_metadata(
                    bm.canonical_code
                )
                obs = LabObservation(
                    profile_id=profile_id,
                    document_id=doc_row.id,
                    biomarker_code=bm.canonical_code,
                    biomarker_label=label,
                    observed_value=bm.observed_value,
                    unit=bm.unit or default_unit,
                    ref_low=bm.ref_low if bm.ref_low is not None else r_low,
                    ref_high=bm.ref_high if bm.ref_high is not None else r_high,
                    report_date=today,
                )
                db.add(obs)

        for alert in duplicate_alerts:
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

        final_payload = DocumentIngestResponse(
            document_id=doc_row.id,
            profile_id=profile_id,
            doc_type=doc_type,
            file_name=file_name,
            pii_redacted_count=pii_count,
            ocr_bboxes=ocr_bboxes,
            rapidfuzz_matches=rapidfuzz_matches,
            extracted_medicines=meds,
            extracted_biomarkers=biomarkers,
            low_confidence_items=low_conf_items,
            duplicate_alerts=duplicate_alerts,
            savings_analysis=savings_analysis,
            telemetry_ms=telemetry,
            extraction_engine=extraction_engine,
            extraction_notice=extraction_notice,
        )
        yield _sse_event("complete", final_payload.model_dump(mode="json"))

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
