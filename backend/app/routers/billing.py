import hashlib
import hmac
import json
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import User
from app.schemas import BillingOrderRequest, BillingOrderResponse
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/v1/billing", tags=["Billing"])


@router.post("/create-order", response_model=BillingOrderResponse)
async def create_pro_order(
    payload: BillingOrderRequest,
    current_user: User = Depends(get_current_user),
):
    """Create Razorpay order for Family Care Pro (₹199/month)."""
    settings = get_settings()
    amount_paise = 19900  # ₹199.00

    if not settings.RAZORPAY_KEY_ID.startswith("rzp_test_placeholder"):
        try:
            import razorpay

            client = razorpay.Client(
                auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_SECRET)
            )
            order = client.order.create(
                {
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": f"notifyyme_pro_{uuid4().hex[:10]}",
                    "notes": {"plan_tier": payload.plan_tier},
                }
            )
            return BillingOrderResponse(
                order_id=order["id"],
                amount_paise=amount_paise,
                currency="INR",
                key_id=settings.RAZORPAY_KEY_ID,
                plan_name="Notifyy Me Family Care Pro (₹199/mo)",
            )
        except Exception as exc:
            raise HTTPException(
                status_code=502, detail=f"Razorpay order creation failed: {exc}"
            )

    return BillingOrderResponse(
        order_id=f"order_demo_{uuid4().hex[:12]}",
        amount_paise=amount_paise,
        currency="INR",
        key_id=settings.RAZORPAY_KEY_ID,
        plan_name="Notifyy Me Family Care Pro (₹199/mo)",
    )


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(default=""),
    db: AsyncSession = Depends(get_db),
):
    """Verify Razorpay webhook HMAC-SHA256 signature and activate PRO tier."""
    settings = get_settings()
    raw_body = await request.body()

    expected_sig = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid Razorpay signature")

    event = json.loads(raw_body.decode("utf-8"))
    event_type = event.get("event", "")
    if event_type in ("payment.captured", "subscription.activated"):
        entity = event.get("payload", {}).get("payment", {}).get("entity", {})
        email = entity.get("email")
        if email:
            res = await db.execute(select(User).where(User.email == email))
            user = res.scalar_one_or_none()
            if user:
                user.plan_tier = "PRO"
                await db.commit()

    return {"status": "ok"}
