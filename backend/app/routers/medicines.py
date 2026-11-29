from typing import List

from fastapi import APIRouter, Depends, Query
from rapidfuzz import fuzz
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import MedicineCatalogue
from app.schemas import MedicineSearchOut
from app.services.salt_engine import format_salt_display

router = APIRouter(prefix="/api/v1/medicines", tags=["Medicines"])


@router.get("/search", response_model=List[MedicineSearchOut])
async def search_medicines(
    q: str = Query(..., min_length=2, max_length=80),
    limit: int = Query(default=12, ge=1, le=30),
    db: AsyncSession = Depends(get_db),
):
    """
    Fast type-ahead search across 250k+ Indian medicine_catalogue rows matching
    brand_name or canonical_salt_key, ranked by RapidFuzz similarity.
    """
    cleaned = q.strip()
    pattern = f"%{cleaned}%"
    stmt = (
        select(MedicineCatalogue)
        .where(
            MedicineCatalogue.is_discontinued == False,  # noqa: E712
            or_(
                MedicineCatalogue.brand_name.ilike(pattern),
                MedicineCatalogue.canonical_salt_key.ilike(pattern),
            ),
        )
        .order_by(MedicineCatalogue.is_jan_aushadhi.desc(), MedicineCatalogue.price_per_unit.asc())
        .limit(80)
    )
    rows = list((await db.execute(stmt)).scalars().all())

    q_lower = cleaned.lower()
    scored = []
    for row in rows:
        b_score = fuzz.WRatio(q_lower, row.brand_name.lower())
        s_score = fuzz.partial_ratio(q_lower, row.canonical_salt_key.lower())
        prefix_bonus = 15 if row.brand_name.lower().startswith(q_lower) else 0
        scored.append((max(b_score, s_score) + prefix_bonus, -float(row.price_per_unit), row))

    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)
    top = [item[2] for item in scored[:limit]]

    return [
        MedicineSearchOut(
            id=r.id,
            brand_name=r.brand_name,
            manufacturer=r.manufacturer,
            mrp_inr=float(r.mrp_inr),
            pack_size_label=r.pack_size_label,
            unit_count=r.unit_count,
            price_per_unit=float(r.price_per_unit),
            canonical_salt_key=r.canonical_salt_key,
            salt_display=format_salt_display(r.canonical_salt_key),
            salt_count=r.salt_count,
            is_jan_aushadhi=bool(r.is_jan_aushadhi),
        )
        for r in top
    ]
