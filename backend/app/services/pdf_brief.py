from datetime import datetime
from typing import List, Tuple

from fpdf import FPDF

from app.models import ActiveMedication, FamilyProfile
from app.schemas import (
    CLINICAL_SAFETY_DISCLAIMER,
    BiomarkerTrendSeries,
    DuplicateSaltAlert,
)


def _safe_text(value: str) -> str:
    """Normalise Unicode characters unsupported by core PDF Latin-1 fonts."""
    return (
        value.replace("₹", "INR ")
        .replace("µ", "u")
        .replace("²", "2")
        .replace("–", "-")
        .replace("—", "-")
        .encode("latin-1", "replace")
        .decode("latin-1")
    )


def generate_doctor_brief_pdf(
    profile: FamilyProfile,
    medications: List[ActiveMedication],
    alerts: List[DuplicateSaltAlert],
    trends: List[BiomarkerTrendSeries],
) -> Tuple[bytes, str]:
    """
    Generate a clean 1-page A4 Doctor Clinical Summary PDF using pure-Python fpdf2
    (zero GTK3/Pango native DLL dependencies on Windows).
    """
    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()

    # Header Banner
    pdf.set_fill_color(15, 118, 110)  # Clinical Teal #0f766e
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 15)
    pdf.cell(
        0,
        11,
        "Notifyy Me - 1-Page Doctor Clinical Summary",
        new_x="LMARGIN",
        new_y="NEXT",
        fill=True,
    )

    pdf.set_text_color(15, 23, 42)  # Slate #0f172a
    pdf.set_font("Helvetica", "", 10)
    age_str = str(profile.age) if profile.age is not None else "-"
    meta_line = (
        f"Patient: {profile.full_name} ({profile.relation}, Age {age_str})  |  "
        f"Profile ID: {str(profile.id)[:13]}  |  "
        f"Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')}"
    )
    pdf.ln(2)
    pdf.cell(0, 6, _safe_text(meta_line), new_x="LMARGIN", new_y="NEXT")

    # Section 1: Active Medications
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(15, 118, 110)
    pdf.cell(
        0,
        7,
        "1. Active Medications & Canonical Chemical Salts",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_draw_color(203, 213, 225)
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(2)

    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(15, 23, 42)
    pdf.set_fill_color(241, 245, 249)
    col_w = [44, 82, 30, 34]
    headers = ["Brand Name", "Canonical Salt(s)", "Regimen (M-A-N)", "Food Timing"]
    for w, h in zip(col_w, headers):
        pdf.cell(w, 7, h, border=1, fill=True)
    pdf.ln()

    pdf.set_font("Helvetica", "", 9)
    if not medications:
        pdf.cell(sum(col_w), 7, "No active medications recorded.", border=1, new_x="LMARGIN", new_y="NEXT")
    else:
        for med in medications:
            salt = med.salt_display or med.canonical_salt_key or "-"
            regimen = (
                f"{float(med.morning_dose):g}-{float(med.afternoon_dose):g}-{float(med.night_dose):g}"
                f"{' (SOS)' if med.sos_only else ''}"
            )
            food = med.food_timing.replace("_", " ").title()
            pdf.cell(col_w[0], 7, _safe_text(med.brand_name[:26]), border=1)
            pdf.cell(col_w[1], 7, _safe_text(salt[:48]), border=1)
            pdf.cell(col_w[2], 7, _safe_text(regimen), border=1)
            pdf.cell(col_w[3], 7, _safe_text(food[:20]), border=1, new_x="LMARGIN", new_y="NEXT")

    # Section 2: Flagged Salt Overlaps
    pdf.ln(4)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(15, 118, 110)
    pdf.cell(
        0,
        7,
        "2. Flagged Salt Overlaps & Safety Alerts",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(2)

    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(15, 23, 42)
    if not alerts:
        pdf.multi_cell(
            0,
            6,
            "No duplicate salts or partial ingredient overlaps detected.",
            border=1,
        )
    else:
        pdf.set_fill_color(254, 242, 242)
        for alert in alerts:
            pdf.multi_cell(
                0,
                6,
                _safe_text(f"[{alert.severity}] {alert.clinical_note}"),
                border=1,
                fill=True,
            )

    # Section 3: Longitudinal Biomarker Trends
    pdf.ln(4)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(15, 118, 110)
    pdf.cell(
        0,
        7,
        "3. Longitudinal Biomarker Trends",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(2)

    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(15, 23, 42)
    pdf.set_fill_color(241, 245, 249)
    t_w = [52, 34, 34, 24, 46]
    t_headers = ["Biomarker", "Latest Value", "Reference Band", "Prior Value", "Delta & Status"]
    for w, h in zip(t_w, t_headers):
        pdf.cell(w, 7, h, border=1, fill=True)
    pdf.ln()

    pdf.set_font("Helvetica", "", 9)
    if not trends:
        pdf.cell(sum(t_w), 7, "No longitudinal lab observations recorded.", border=1, new_x="LMARGIN", new_y="NEXT")
    else:
        for t in trends:
            ref_band = (
                f"{t.ref_low if t.ref_low is not None else '-'} - "
                f"{t.ref_high if t.ref_high is not None else '-'}"
            )
            prior_val = (
                f"{t.points[-2].observed_value:g} {t.unit}"
                if len(t.points) >= 2
                else "-"
            )
            status_str = f"{t.pct_delta:+.1f}% ({t.status.replace('_', ' ')})"
            pdf.cell(t_w[0], 7, _safe_text(t.biomarker_label[:28]), border=1)
            pdf.cell(t_w[1], 7, _safe_text(f"{t.latest_value:g} {t.unit}"[:18]), border=1)
            pdf.cell(t_w[2], 7, _safe_text(ref_band), border=1)
            pdf.cell(t_w[3], 7, _safe_text(prior_val[:14]), border=1)
            pdf.cell(t_w[4], 7, _safe_text(status_str[:26]), border=1, new_x="LMARGIN", new_y="NEXT")

    # Mandatory Clinical Safety Disclaimer
    pdf.ln(6)
    pdf.set_fill_color(255, 251, 235)
    pdf.set_draw_color(180, 83, 9)
    pdf.set_text_color(120, 53, 15)
    pdf.set_font("Helvetica", "B", 9)
    pdf.multi_cell(
        0,
        5,
        _safe_text(f"Clinical Safety Notice: {CLINICAL_SAFETY_DISCLAIMER}"),
        border=1,
        fill=True,
    )

    return bytes(pdf.output()), "application/pdf"
