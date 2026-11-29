from typing import Dict, List, Optional, Tuple

from app.schemas import BiomarkerPoint, BiomarkerTrendSeries

_BIOMARKER_ALIASES: Dict[str, Tuple[str, str, str]] = {
    "hba1c": ("HBA1C", "HbA1c (Glycated Haemoglobin)", "%"),
    "glycated haemoglobin": ("HBA1C", "HbA1c (Glycated Haemoglobin)", "%"),
    "a1c": ("HBA1C", "HbA1c (Glycated Haemoglobin)", "%"),
    "creatinine": ("CREATININE", "Serum Creatinine", "mg/dL"),
    "serum creatinine": ("CREATININE", "Serum Creatinine", "mg/dL"),
    "egfr": ("EGFR", "Estimated GFR (eGFR)", "mL/min/1.73m²"),
    "estimated gfr": ("EGFR", "Estimated GFR (eGFR)", "mL/min/1.73m²"),
    "ldl": ("LDL", "LDL Cholesterol", "mg/dL"),
    "ldl cholesterol": ("LDL", "LDL Cholesterol", "mg/dL"),
    "tsh": ("TSH", "Thyroid Stimulating Hormone (TSH)", "µIU/mL"),
    "vit_b12": ("VIT_B12", "Vitamin B12", "pg/mL"),
    "vitamin b12": ("VIT_B12", "Vitamin B12", "pg/mL"),
}

_DEFAULT_REF_RANGES: Dict[str, Tuple[Optional[float], Optional[float], str]] = {
    "HBA1C": (4.0, 6.4, "HIGH_BAD"),
    "CREATININE": (0.7, 1.3, "HIGH_BAD"),
    "EGFR": (60.0, 120.0, "LOW_BAD"),
    "LDL": (0.0, 100.0, "HIGH_BAD"),
    "TSH": (0.4, 4.5, "BOTH"),
    "VIT_B12": (200.0, 900.0, "LOW_BAD"),
}


def canonicalise_biomarker_name(raw_name: str) -> str:
    cleaned = raw_name.strip().lower()
    if cleaned in _BIOMARKER_ALIASES:
        return _BIOMARKER_ALIASES[cleaned][0]
    for alias, (code, _, _) in _BIOMARKER_ALIASES.items():
        if alias in cleaned:
            return code
    return cleaned.upper().replace(" ", "_")


def get_biomarker_metadata(code: str) -> Tuple[str, str, Optional[float], Optional[float], str]:
    for _, (c, label, unit) in _BIOMARKER_ALIASES.items():
        if c == code:
            r_low, r_high, direction = _DEFAULT_REF_RANGES.get(code, (None, None, "BOTH"))
            return label, unit, r_low, r_high, direction
    r_low, r_high, direction = _DEFAULT_REF_RANGES.get(code, (None, None, "BOTH"))
    return code, "", r_low, r_high, direction


def analyze_biomarker_series(
    code: str,
    label: str,
    unit: str,
    points: List[BiomarkerPoint],
) -> BiomarkerTrendSeries:
    """
    Detect OUT_OF_RANGE or monotonic pre-threshold WATCHLIST_DRIFT (>= 5% shift
    toward ref_high or ref_low across >= 2 chronological readings).
    """
    ordered = sorted(points, key=lambda p: p.report_date)
    latest = ordered[-1]
    _, _, default_low, default_high, risk_dir = get_biomarker_metadata(code)
    ref_low = latest.ref_low if latest.ref_low is not None else default_low
    ref_high = latest.ref_high if latest.ref_high is not None else default_high

    first_val = ordered[0].observed_value
    last_val = latest.observed_value
    pct_delta = round(((last_val - first_val) / first_val) * 100.0, 1) if first_val != 0 else 0.0

    # Check out-of-range first
    out_of_range = False
    if ref_low is not None and last_val < ref_low:
        out_of_range = True
    if ref_high is not None and last_val > ref_high:
        out_of_range = True

    drift_direction: str = "STABLE"
    is_drift = False

    if len(ordered) >= 2:
        vals = [p.observed_value for p in ordered]
        mono_inc = all(vals[i] < vals[i + 1] for i in range(len(vals) - 1))
        mono_dec = all(vals[i] > vals[i + 1] for i in range(len(vals) - 1))

        # Check >= 5% consecutive or cumulative shift toward boundary
        step_inc_5pct = mono_inc and any(
            ((vals[i + 1] - vals[i]) / max(abs(vals[i]), 1e-6)) >= 0.05
            for i in range(len(vals) - 1)
        )
        step_dec_5pct = mono_dec and any(
            ((vals[i] - vals[i + 1]) / max(abs(vals[i]), 1e-6)) >= 0.05
            for i in range(len(vals) - 1)
        )

        if step_inc_5pct and risk_dir in ("HIGH_BAD", "BOTH"):
            drift_direction = "RISING"
            is_drift = True
        elif step_dec_5pct and risk_dir in ("LOW_BAD", "BOTH"):
            drift_direction = "FALLING"
            is_drift = True
        elif mono_inc:
            drift_direction = "RISING"
        elif mono_dec:
            drift_direction = "FALLING"

    if out_of_range:
        status = "OUT_OF_RANGE"
        summary = f"{label} is outside the reference range ({last_val} {unit})."
    elif is_drift:
        status = "WATCHLIST_DRIFT"
        summary = (
            f"Watchlist Drift: {label} is {drift_direction.lower()} "
            f"({pct_delta:+.1f}% across {len(ordered)} tests) toward threshold."
        )
    else:
        status = "NORMAL"
        summary = f"{label} is within reference range ({last_val} {unit})."

    return BiomarkerTrendSeries(
        biomarker_code=code,
        biomarker_label=label,
        unit=unit,
        ref_low=ref_low,
        ref_high=ref_high,
        latest_value=last_val,
        latest_date=latest.report_date,
        status=status,
        drift_direction=drift_direction,  # type: ignore[arg-type]
        pct_delta=pct_delta,
        clinical_summary=summary,
        points=ordered,
    )
