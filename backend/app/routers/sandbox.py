import base64
from datetime import date
from typing import List

from fastapi import APIRouter

from app.schemas import (
    BiomarkerPoint,
    DuplicateSaltAlert,
    ExtractedBiomarkerItem,
    ExtractedMedicineItem,
    GenericAlternativeItem,
    MedicationSavingsGroup,
    OCRBBoxItem,
    RapidFuzzMatchItem,
    SandboxCaseOut,
    TelemetryBreakdown,
)
from app.services.lab_engine import analyze_biomarker_series

router = APIRouter(prefix="/api/v1/sandbox", tags=["Sandbox"])


def _svg_data_uri(title: str, lines: List[str], blur: bool = False) -> str:
    filter_def = '<filter id="blur"><feGaussianBlur stdDeviation="1.4"/></filter>' if blur else ""
    group_attr = ' filter="url(#blur)"' if blur else ""
    text_elems = "".join(
        f'<text x="45" y="{145 + idx * 54}" font-family="monospace" font-size="18" fill="#0f172a">{ln}</text>'
        for idx, ln in enumerate(lines)
    )
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">'
        f"<defs>{filter_def}</defs>"
        f'<rect width="800" height="520" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>'
        f'<rect x="24" y="20" width="752" height="64" rx="8" fill="#0f766e"/>'
        f'<text x="42" y="58" font-family="sans-serif" font-size="22" font-weight="bold" fill="#ffffff">{title}</text>'
        f"<g{group_attr}>{text_elems}</g>"
        f"</svg>"
    )
    b64 = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


@router.get("/cases", response_model=List[SandboxCaseOut])
async def get_sandbox_cases():
    """Return the 3 pre-loaded Tinkering Lab evaluation fixtures."""
    case1 = SandboxCaseOut(
        case_id="case_1_polypharmacy",
        title="Case 1: Multi-Doctor Duplicate Salt Trap",
        subtitle="Pantocid DSR + Zerodol-P vs active Pan-D + Dolo 650",
        doc_type="PRESCRIPTION",
        target_relation="Father",
        description=(
            "Ramesh Sharma already has active Pan-D Capsule (Gastroenterologist). "
            "New Orthopedist prescription adds Pantocid DSR and Zerodol-P."
        ),
        preview_image_svg=_svg_data_uri(
            "Rx — Orthopedist Clinic (DPDP Redacted)",
            [
                "Patient: [REDACTED_PATIENT] | Ph: [REDACTED_PHONE]",
                "1. Tab Pantocid DSR   1-0-0   Before Food",
                "2. Tab Zerodol-P      1-0-1   After Food",
            ],
        ),
        ocr_bboxes=[
            OCRBBoxItem(
                text="Patient: [REDACTED_PATIENT] | Ph: [REDACTED_PHONE]",
                bbox=[50.0, 210.0, 820.0, 270.0],
                block_type="Header",
                confidence=0.99,
            ),
            OCRBBoxItem(
                text="1. Tab Pantocid DSR 1-0-0 Before Food",
                bbox=[50.0, 290.0, 760.0, 365.0],
                block_type="Medication",
                confidence=0.95,
            ),
            OCRBBoxItem(
                text="2. Tab Zerodol-P 1-0-1 After Food",
                bbox=[50.0, 390.0, 760.0, 465.0],
                block_type="Medication",
                confidence=0.92,
            ),
        ],
        rapidfuzz_matches=[
            RapidFuzzMatchItem(
                query="Pantocid DSR",
                matched_brand="Pantocid DSR",
                canonical_salt_key="domperidone:30mg|pantoprazole:40mg",
                similarity_score=98.0,
                unit_price_inr=14.20,
                is_jan_aushadhi=False,
            ),
            RapidFuzzMatchItem(
                query="Zerodol-P",
                matched_brand="Zerodol-P",
                canonical_salt_key="aceclofenac:100mg|paracetamol:325mg",
                similarity_score=97.0,
                unit_price_inr=6.50,
                is_jan_aushadhi=False,
            ),
        ],
        extracted_medicines=[
            ExtractedMedicineItem(
                brand_name="Pantocid DSR",
                dosage_form="CAPSULE",
                strength_text="Domperidone 30mg + Pantoprazole 40mg",
                raw_frequency="1-0-0",
                morning_dose=1.0,
                afternoon_dose=0.0,
                night_dose=0.0,
                sos_only=False,
                food_timing="BEFORE_FOOD",
                confidence=0.95,
                bbox=[50.0, 290.0, 760.0, 365.0],
            ),
            ExtractedMedicineItem(
                brand_name="Zerodol-P",
                dosage_form="TABLET",
                strength_text="Aceclofenac 100mg + Paracetamol 325mg",
                raw_frequency="1-0-1",
                morning_dose=1.0,
                afternoon_dose=0.0,
                night_dose=1.0,
                sos_only=False,
                food_timing="AFTER_FOOD",
                confidence=0.92,
                bbox=[50.0, 390.0, 760.0, 465.0],
            ),
        ],
        duplicate_alerts=[
            DuplicateSaltAlert(
                severity="HIGH",
                alert_type="EXACT_SALT_DUPLICATE",
                new_brand="Pantocid DSR",
                existing_brand="Pan-D Capsule",
                shared_salts="Domperidone 30mg + Pantoprazole 40mg",
                clinical_note=(
                    "Duplicate Salt Detected: Pantocid DSR and Pan-D Capsule both contain "
                    "identical Domperidone 30mg + Pantoprazole 40mg."
                ),
            ),
            DuplicateSaltAlert(
                severity="MEDIUM",
                alert_type="PARTIAL_INGREDIENT_OVERLAP",
                new_brand="Zerodol-P",
                existing_brand="Dolo 650",
                shared_salts="Paracetamol",
                clinical_note=(
                    "Partial Ingredient Overlap: Zerodol-P and Dolo 650 both contain "
                    "Paracetamol. Monitor cumulative daily dose."
                ),
            ),
        ],
        savings_analysis=[
            MedicationSavingsGroup(
                prescribed_brand="Pantocid DSR",
                canonical_salt="Domperidone 30mg + Pantoprazole 40mg",
                match_confidence=0.98,
                prescribed_unit_price_inr=14.20,
                alternatives=[
                    GenericAlternativeItem(
                        brand_name="PMBJP Pantoprazole + Domperidone SR",
                        manufacturer="BPPI Jan Aushadhi",
                        pack_size_label="10 Capsules",
                        unit_price_inr=2.50,
                        estimated_monthly_savings_inr=351.00,
                        is_jan_aushadhi=True,
                    ),
                    GenericAlternativeItem(
                        brand_name="Pantosec-D SR",
                        manufacturer="Cipla Ltd",
                        pack_size_label="10 Capsules",
                        unit_price_inr=9.40,
                        estimated_monthly_savings_inr=144.00,
                        is_jan_aushadhi=False,
                    ),
                ],
            ),
            MedicationSavingsGroup(
                prescribed_brand="Zerodol-P",
                canonical_salt="Aceclofenac 100mg + Paracetamol 325mg",
                match_confidence=0.97,
                prescribed_unit_price_inr=6.50,
                alternatives=[
                    GenericAlternativeItem(
                        brand_name="PMBJP Aceclofenac + Paracetamol",
                        manufacturer="BPPI Jan Aushadhi",
                        pack_size_label="10 Tablets",
                        unit_price_inr=1.20,
                        estimated_monthly_savings_inr=318.00,
                        is_jan_aushadhi=True,
                    ),
                    GenericAlternativeItem(
                        brand_name="Aldigesic-P",
                        manufacturer="Alkem Laboratories Ltd",
                        pack_size_label="10 Tablets",
                        unit_price_inr=3.20,
                        estimated_monthly_savings_inr=198.00,
                        is_jan_aushadhi=False,
                    ),
                ],
            ),
        ],
        total_monthly_savings_inr=669.00,
        telemetry_ms=TelemetryBreakdown(
            preprocess_ms=34,
            ocr_ms=210,
            vlm_ms=480,
            salt_audit_ms=28,
            total_ms=752,
        ),
    )

    hba1c_series = analyze_biomarker_series(
        code="HBA1C",
        label="HbA1c (Glycated Haemoglobin)",
        unit="%",
        points=[
            BiomarkerPoint(report_date=date(2026, 1, 15), observed_value=5.6, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 4, 15), observed_value=5.9, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 7, 15), observed_value=6.1, unit="%", ref_low=4.0, ref_high=6.4),
            BiomarkerPoint(report_date=date(2026, 10, 15), observed_value=6.4, unit="%", ref_low=4.0, ref_high=6.4),
        ],
    )
    egfr_series = analyze_biomarker_series(
        code="EGFR",
        label="Estimated GFR (eGFR)",
        unit="mL/min/1.73m²",
        points=[
            BiomarkerPoint(report_date=date(2026, 1, 15), observed_value=88.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
            BiomarkerPoint(report_date=date(2026, 4, 15), observed_value=84.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
            BiomarkerPoint(report_date=date(2026, 7, 15), observed_value=81.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
            BiomarkerPoint(report_date=date(2026, 10, 15), observed_value=78.0, unit="mL/min/1.73m²", ref_low=60.0, ref_high=120.0),
        ],
    )

    case2 = SandboxCaseOut(
        case_id="case_2_lab_drift",
        title="Case 2: Silent Diabetic & Renal Lab Drift",
        subtitle="Father: 4-point HbA1c (5.6→6.4%) & eGFR (88→78)",
        doc_type="LAB_REPORT",
        target_relation="Father",
        description=(
            "Four chronological lab reports in 2026 show monotonic upward HbA1c drift "
            "and declining eGFR before crossing diagnostic thresholds."
        ),
        preview_image_svg=_svg_data_uri(
            "Metropolis Lab Summary — Oct 2026",
            [
                "Patient: [REDACTED_PATIENT] | UHID: [REDACTED_REG_NO]",
                "HbA1c: 6.4 %              (Ref: 4.0 - 6.4)",
                "eGFR:  78 mL/min/1.73m2   (Ref: 60 - 120)",
            ],
        ),
        ocr_bboxes=[
            OCRBBoxItem(
                text="Patient: [REDACTED_PATIENT] | UHID: [REDACTED_REG_NO]",
                bbox=[50.0, 210.0, 840.0, 270.0],
                block_type="Header",
                confidence=0.99,
            ),
            OCRBBoxItem(
                text="HbA1c: 6.4 % (Ref: 4.0 - 6.4)",
                bbox=[50.0, 295.0, 760.0, 360.0],
                block_type="LabRow",
                confidence=0.97,
            ),
            OCRBBoxItem(
                text="eGFR: 78 mL/min/1.73m2 (Ref: 60 - 120)",
                bbox=[50.0, 395.0, 780.0, 460.0],
                block_type="LabRow",
                confidence=0.96,
            ),
        ],
        rapidfuzz_matches=[
            RapidFuzzMatchItem(
                query="HbA1c",
                matched_brand="HBA1C (Canonical Biomarker)",
                canonical_salt_key="biomarker:hba1c",
                similarity_score=100.0,
                unit_price_inr=0.0,
                is_jan_aushadhi=False,
            ),
            RapidFuzzMatchItem(
                query="eGFR",
                matched_brand="EGFR (Canonical Biomarker)",
                canonical_salt_key="biomarker:egfr",
                similarity_score=100.0,
                unit_price_inr=0.0,
                is_jan_aushadhi=False,
            ),
        ],
        extracted_biomarkers=[
            ExtractedBiomarkerItem(
                raw_test_name="HbA1c",
                canonical_code="HBA1C",
                observed_value=6.4,
                unit="%",
                ref_low=4.0,
                ref_high=6.4,
                confidence=0.97,
            ),
            ExtractedBiomarkerItem(
                raw_test_name="eGFR",
                canonical_code="EGFR",
                observed_value=78.0,
                unit="mL/min/1.73m²",
                ref_low=60.0,
                ref_high=120.0,
                confidence=0.96,
            ),
        ],
        lab_trends=[hba1c_series, egfr_series],
        telemetry_ms=TelemetryBreakdown(
            preprocess_ms=22,
            ocr_ms=190,
            vlm_ms=410,
            lab_audit_ms=19,
            total_ms=641,
        ),
    )

    case3 = SandboxCaseOut(
        case_id="case_3_low_confidence",
        title="Case 3: Blurry Image Abstention Guardrail",
        subtitle='Low-confidence "Tab Telm... 40" (conf 0.61)',
        doc_type="PRESCRIPTION",
        target_relation="Self",
        description=(
            "Low-light motion-blurred prescription triggers Confidence Gate (< 0.80) "
            "and blocks automatic generic substitution until confirmed."
        ),
        preview_image_svg=_svg_data_uri(
            "Rx — Motion-Blurred Capture",
            [
                "Patient: [REDACTED_PATIENT]",
                "1. Tab Telm... 40   1-0-0   After Food",
            ],
            blur=True,
        ),
        ocr_bboxes=[
            OCRBBoxItem(
                text="Patient: [REDACTED_PATIENT]",
                bbox=[50.0, 210.0, 620.0, 270.0],
                block_type="Header",
                confidence=0.88,
            ),
            OCRBBoxItem(
                text="1. Tab Telm... 40 1-0-0 After Food",
                bbox=[55.0, 310.0, 720.0, 390.0],
                block_type="Medication",
                confidence=0.61,
            ),
        ],
        rapidfuzz_matches=[
            RapidFuzzMatchItem(
                query="Tab Telm... 40",
                matched_brand="ABSTAINED (Confidence 0.61 < 0.80)",
                canonical_salt_key="blocked:low_confidence",
                similarity_score=61.0,
                unit_price_inr=0.0,
                is_jan_aushadhi=False,
            ),
        ],
        extracted_medicines=[
            ExtractedMedicineItem(
                brand_name="Tab Telm... 40",
                dosage_form="TABLET",
                strength_text="40mg (Uncertain)",
                raw_frequency="1-0-0",
                morning_dose=1.0,
                afternoon_dose=0.0,
                night_dose=0.0,
                sos_only=False,
                food_timing="AFTER_FOOD",
                confidence=0.61,
                bbox=[55.0, 310.0, 720.0, 390.0],
            )
        ],
        telemetry_ms=TelemetryBreakdown(
            preprocess_ms=48,
            ocr_ms=260,
            vlm_ms=510,
            salt_audit_ms=6,
            total_ms=824,
        ),
    )

    return [case1, case2, case3]
