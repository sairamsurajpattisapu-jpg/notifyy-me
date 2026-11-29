import re
from typing import Dict, List, Optional, Tuple
from uuid import UUID

from rapidfuzz import fuzz, process
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import ActiveMedication, MedicineCatalogue
from app.schemas import (
    DuplicateSaltAlert,
    ExtractedMedicineItem,
    GenericAlternativeItem,
    MedicationSavingsGroup,
)

# Section 4 exact regexes
SALT_TOKEN_RE = re.compile(
    r"^([A-Za-z0-9\s\-\+]+?)\s*\(([\d\.]+)\s*([a-zA-Z%]+)\)$"
)
INFERRED_SALT_RE = re.compile(
    r"^([A-Za-z0-9\s\-]+?)\s+([\d\.]+)\s*(mcg|ug|mg|gm|gms|g|ml|iu|%)$",
    re.IGNORECASE,
)
UNIT_COUNT_RE = re.compile(
    r"(\d+)\s*(tablet|capsule|cap|tab|softgel|sachet|ampoule|vial)s?",
    re.IGNORECASE,
)

_UNIT_ALIASES = {
    "mcg": "mcg",
    "ug": "mcg",
    "mg": "mg",
    "g": "gm",
    "gm": "gm",
    "gms": "gm",
    "ml": "ml",
    "iu": "iu",
    "%": "%",
}


def normalise_unit(unit: str) -> str:
    return _UNIT_ALIASES.get(unit.strip().lower(), unit.strip().lower())


def parse_salt_token(raw_comp: Optional[str]) -> Optional[Tuple[str, str, str]]:
    """
    Parse short_composition string like 'Pantoprazole (40mg)' or
    inferred salt like 'Pantoprazole 40mg' into (salt_name, strength_val, unit).
    """
    if not raw_comp:
        return None
    cleaned = raw_comp.strip()
    m = SALT_TOKEN_RE.match(cleaned) or INFERRED_SALT_RE.match(cleaned)
    if not m:
        return None
    salt_name = re.sub(r"\s+", " ", m.group(1).strip().lower())
    strength_val = m.group(2).strip()
    if strength_val.endswith(".0"):
        strength_val = strength_val[:-2]
    unit = normalise_unit(m.group(3))
    return (salt_name, strength_val, unit)


def build_canonical_salt_key(
    comp1: Optional[str],
    comp2: Optional[str] = None,
) -> Tuple[str, int, Optional[str], Optional[str], Optional[str], Optional[str]]:
    """
    Return (canonical_salt_key, salt_count, s1_name, s1_str, s2_name, s2_str).
    Detects '+' or '/' inside raw composition strings so 3+ active ingredient
    combinations receive salt_count >= 3.
    """
    raw_parts: List[str] = []
    for comp in (comp1, comp2):
        if not comp:
            continue
        pieces = re.split(r"\s*[\+/]\s*", comp.strip())
        for piece in pieces:
            if piece:
                raw_parts.append(piece)

    tokens: List[str] = []
    parsed_items: List[Tuple[str, str]] = []
    for part in raw_parts:
        parsed = parse_salt_token(part)
        if parsed:
            name, val, unit = parsed
            strength = f"{val}{unit}"
            tokens.append(f"{name}:{strength}")
            parsed_items.append((name, strength))
        else:
            fallback = re.sub(r"\s+", " ", part.strip().lower())
            if fallback:
                tokens.append(fallback)
                parsed_items.append((fallback, ""))

    unique_sorted = sorted(set(tokens))
    canonical_key = "|".join(unique_sorted)
    salt_count = max(len(unique_sorted), len(raw_parts))

    s1_name, s1_str = parsed_items[0] if len(parsed_items) >= 1 else (None, None)
    s2_name, s2_str = parsed_items[1] if len(parsed_items) >= 2 else (None, None)
    return canonical_key, salt_count, s1_name, s1_str, s2_name, s2_str


def extract_unit_count(pack_size_label: Optional[str]) -> int:
    """Extract strip/pack unit count; defaults to 1 for liquids/tubes."""
    if not pack_size_label:
        return 1
    m = UNIT_COUNT_RE.search(pack_size_label)
    if m:
        val = int(m.group(1))
        return max(1, val)
    return 1


def compute_price_per_unit(mrp_inr: float, unit_count: int) -> float:
    return round(float(mrp_inr) / max(1, int(unit_count)), 2)


def extract_ingredient_names(canonical_salt_key: Optional[str]) -> set[str]:
    if not canonical_salt_key:
        return set()
    names = set()
    for token in canonical_salt_key.split("|"):
        name = token.split(":", 1)[0].strip().lower()
        if name:
            names.add(name)
    return names


def format_salt_display(canonical_salt_key: Optional[str]) -> str:
    if not canonical_salt_key:
        return "Unverified Composition"
    parts = []
    for token in canonical_salt_key.split("|"):
        if ":" in token:
            name, strength = token.split(":", 1)
            parts.append(f"{name.title()} {strength}")
        else:
            parts.append(token.title())
    return " + ".join(parts)


async def match_brand_in_catalogue(
    db: AsyncSession,
    brand_name: str,
) -> Optional[Tuple[MedicineCatalogue, float]]:
    """
    Query medicine_catalogue using ILIKE prefix/substring candidates,
    then refine with RapidFuzz token_sort_ratio (cutoff 82).
    """
    cleaned = re.sub(r"\s+", " ", brand_name.strip())
    if not cleaned:
        return None

    first_token = cleaned.split(" ")[0]
    stmt = (
        select(MedicineCatalogue)
        .where(
            MedicineCatalogue.is_discontinued == False,  # noqa: E712
            MedicineCatalogue.brand_name.ilike(f"%{first_token[:4]}%"),
        )
        .limit(100)
    )
    candidates = list((await db.execute(stmt)).scalars().all())
    if not candidates:
        return None

    choices = {c.id: c.brand_name for c in candidates}
    match = process.extractOne(
        cleaned,
        choices,
        scorer=fuzz.token_sort_ratio,
        score_cutoff=82,
    )
    if not match:
        return None

    _, score, matched_id = match
    matched_obj = next((c for c in candidates if c.id == matched_id), None)
    if not matched_obj:
        return None
    return matched_obj, round(float(score) / 100.0, 2)


async def find_catalogue_by_canonical_salt(
    db: AsyncSession,
    canonical_salt_key: str,
) -> List[MedicineCatalogue]:
    if not canonical_salt_key:
        return []
    stmt = (
        select(MedicineCatalogue)
        .where(
            MedicineCatalogue.is_discontinued == False,  # noqa: E712
            MedicineCatalogue.canonical_salt_key == canonical_salt_key,
        )
        .order_by(MedicineCatalogue.price_per_unit.asc())
        .limit(12)
    )
    return list((await db.execute(stmt)).scalars().all())


def detect_duplicate_salt_pair(
    new_brand: str,
    new_salt_key: str,
    existing_brand: str,
    existing_salt_key: str,
) -> Optional[DuplicateSaltAlert]:
    """Pure duplicate/overlap detector used by both API and pytest suite."""
    if not new_salt_key or not existing_salt_key:
        return None
    if new_brand.strip().lower() == existing_brand.strip().lower():
        return None

    if new_salt_key == existing_salt_key:
        return DuplicateSaltAlert(
            severity="HIGH",
            alert_type="EXACT_SALT_DUPLICATE",
            new_brand=new_brand,
            existing_brand=existing_brand,
            shared_salts=format_salt_display(new_salt_key),
            clinical_note=(
                f"Duplicate Salt Detected: {new_brand} and {existing_brand} "
                f"both contain identical {format_salt_display(new_salt_key)}."
            ),
        )

    new_ings = extract_ingredient_names(new_salt_key)
    existing_ings = extract_ingredient_names(existing_salt_key)
    shared = sorted(new_ings & existing_ings)
    if shared:
        shared_label = ", ".join(s.title() for s in shared)
        return DuplicateSaltAlert(
            severity="MEDIUM",
            alert_type="PARTIAL_INGREDIENT_OVERLAP",
            new_brand=new_brand,
            existing_brand=existing_brand,
            shared_salts=shared_label,
            clinical_note=(
                f"Partial Ingredient Overlap: {new_brand} and {existing_brand} "
                f"both contain {shared_label}. Monitor cumulative daily dose."
            ),
        )
    return None


async def audit_medications_against_profile(
    db: AsyncSession,
    profile_id: UUID,
    items: List[ExtractedMedicineItem],
) -> Tuple[
    List[DuplicateSaltAlert],
    List[MedicationSavingsGroup],
    Dict[str, Tuple[Optional[MedicineCatalogue], float]],
]:
    """
    Resolution order for every extracted item with confidence >= 0.80:
      1. RapidFuzz brand match against medicine_catalogue (>= 82).
      2. If brand absent, parse `inferred_salts` from Vision LLM into canonical_salt_key
         and query medicine_catalogue by salt for duplicate check & Jan Aushadhi savings.
      3. Never discard unmatched medicines from the extracted output.
    """
    settings = get_settings()
    existing_stmt = select(ActiveMedication).where(
        ActiveMedication.profile_id == profile_id,
        ActiveMedication.is_active == True,  # noqa: E712
    )
    existing_meds = list((await db.execute(existing_stmt)).scalars().all())

    alerts: List[DuplicateSaltAlert] = []
    savings_groups: List[MedicationSavingsGroup] = []
    resolved_map: Dict[str, Tuple[Optional[MedicineCatalogue], float]] = {}
    seen_alert_keys = set()

    for item in items:
        if item.confidence < settings.CONFIDENCE_THRESHOLD:
            resolved_map[item.brand_name] = (None, 0.0)
            continue

        matched = await match_brand_in_catalogue(db, item.brand_name)
        cat_med: Optional[MedicineCatalogue] = None
        match_conf = 0.0
        canonical_key = ""
        salt_count = 1
        prescribed_brand_label = item.brand_name
        prescribed_unit_price: Optional[float] = None
        alt_rows: List[MedicineCatalogue] = []

        if matched:
            cat_med, match_conf = matched
            canonical_key = cat_med.canonical_salt_key
            salt_count = cat_med.salt_count
            prescribed_brand_label = cat_med.brand_name
            prescribed_unit_price = float(cat_med.price_per_unit)
            resolved_map[item.brand_name] = (cat_med, match_conf)

            alt_rows = [
                r
                for r in await find_catalogue_by_canonical_salt(db, canonical_key)
                if r.id != cat_med.id
            ]
        elif item.inferred_salts:
            canonical_key, salt_count, *_ = build_canonical_salt_key(item.inferred_salts)
            match_conf = round(item.confidence, 2)
            alt_rows = await find_catalogue_by_canonical_salt(db, canonical_key)
            if alt_rows:
                # Use median/first non-Jan-Aushadhi benchmark if available, else None
                non_ja = [r for r in alt_rows if not r.is_jan_aushadhi]
                if non_ja:
                    prescribed_unit_price = float(non_ja[-1].price_per_unit)
            resolved_map[item.brand_name] = (None, match_conf)
        else:
            resolved_map[item.brand_name] = (None, 0.0)
            continue

        # 1. Duplicate salt check against existing active medications
        for existing in existing_meds:
            alert = detect_duplicate_salt_pair(
                new_brand=prescribed_brand_label,
                new_salt_key=canonical_key,
                existing_brand=existing.brand_name,
                existing_salt_key=existing.canonical_salt_key or "",
            )
            if alert:
                dedupe_key = (
                    alert.alert_type,
                    tuple(sorted([alert.new_brand.lower(), alert.existing_brand.lower()])),
                )
                if dedupe_key not in seen_alert_keys:
                    seen_alert_keys.add(dedupe_key)
                    alerts.append(alert)

        # 2. Multi-salt abstention (>= 3 active salts)
        if salt_count >= 3:
            savings_groups.append(
                MedicationSavingsGroup(
                    prescribed_brand=prescribed_brand_label,
                    canonical_salt=format_salt_display(canonical_key),
                    match_confidence=match_conf,
                    multi_salt_warning=(
                        f"Contains {salt_count} active salts. "
                        "Flagged for licensed pharmacist verification before generic substitution."
                    ),
                    prescribed_unit_price_inr=prescribed_unit_price,
                    alternatives=[],
                )
            )
            continue

        # 3. Generic & Jan Aushadhi unit-normalised savings (salt_count <= 2)
        daily_units = max(1.0, item.morning_dose + item.afternoon_dose + item.night_dose)
        top_3 = alt_rows[:3]
        jan_aushadhi_row = next((r for r in alt_rows if r.is_jan_aushadhi), None)
        if jan_aushadhi_row and all(r.id != jan_aushadhi_row.id for r in top_3):
            top_3.append(jan_aushadhi_row)

        alternatives: List[GenericAlternativeItem] = []
        for alt in top_3:
            alt_unit = float(alt.price_per_unit)
            monthly_save = (
                round(max(0.0, (prescribed_unit_price - alt_unit) * daily_units * 30.0), 2)
                if prescribed_unit_price is not None
                else 0.0
            )
            alternatives.append(
                GenericAlternativeItem(
                    brand_name=alt.brand_name,
                    manufacturer=alt.manufacturer,
                    pack_size_label=alt.pack_size_label,
                    unit_price_inr=alt_unit,
                    estimated_monthly_savings_inr=monthly_save,
                    is_jan_aushadhi=bool(alt.is_jan_aushadhi),
                )
            )

        savings_groups.append(
            MedicationSavingsGroup(
                prescribed_brand=prescribed_brand_label,
                canonical_salt=format_salt_display(canonical_key),
                match_confidence=match_conf,
                multi_salt_warning=None,
                prescribed_unit_price_inr=prescribed_unit_price,
                alternatives=alternatives,
            )
        )

    return alerts, savings_groups, resolved_map
