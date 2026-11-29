import secrets
from datetime import datetime, timedelta, timezone

import jwt as pyjwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import FamilyProfile, OTPChallenge, RefreshToken, User
from app.schemas import (
    AuthConfigResponse,
    AuthTokenResponse,
    CompletePhoneRequest,
    GoogleAuthRequest,
    LoginRequest,
    OTPRequestPayload,
    OTPRequestResponse,
    OTPVerifyPayload,
    RefreshTokenPayload,
    RegisterRequest,
    UserOut,
)
from app.services.auth_service import (
    build_user_out,
    check_rate_limit,
    get_current_user,
    hash_password,
    hash_secret_token,
    issue_token_pair,
    normalize_indian_phone_http,
    verify_password,
)
from app.services.notification_service import emit_alert, get_or_create_preferences
from app.services.sms_gateway import dispatch_sms, mask_phone_dpdp

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _token_response(
    access: str, refresh: str, expires_in: int, user: User
) -> AuthTokenResponse:
    user_out = build_user_out(user)
    return AuthTokenResponse(
        access_token=access,
        refresh_token=refresh,
        expires_in_seconds=expires_in,
        user=user_out,
        needs_phone_onboarding=user_out.needs_phone_onboarding,
    )


@router.get("/config", response_model=AuthConfigResponse)
async def get_auth_config():
    settings = get_settings()
    return AuthConfigResponse(
        google_client_id=settings.GOOGLE_CLIENT_ID,
        google_oauth_enabled=bool(settings.GOOGLE_CLIENT_ID.strip()),
        sms_provider=settings.SMS_PROVIDER,
    )


@router.post("/register", response_model=AuthTokenResponse)
async def register_user(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    check_rate_limit(
        f"register:{_client_ip(request)}", max_requests=10, window_seconds=300
    )

    email_norm = payload.email.strip().lower()
    phone_norm = normalize_indian_phone_http(payload.phone_e164)

    if (
        await db.execute(select(User).where(User.email == email_norm))
    ).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email is already registered")

    if (
        await db.execute(select(User).where(User.phone_e164 == phone_norm))
    ).scalar_one_or_none():
        raise HTTPException(
            status_code=409, detail="Phone number is already registered"
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=email_norm,
        phone_e164=phone_norm,
        auth_provider="LOCAL",
        password_hash=hash_password(payload.password),
        is_active=True,
        is_phone_verified=False,
        plan_tier="FREE",
    )
    db.add(user)
    await db.flush()

    db.add(
        FamilyProfile(
            user_id=user.id,
            full_name=user.full_name,
            relation="Self",
            preferred_language="en",
        )
    )
    await get_or_create_preferences(db, user.id, default_phone=phone_norm)

    await dispatch_sms(
        db=db,
        phone_e164=phone_norm,
        template_key="WELCOME_ALERT",
        language="en",
        user_id=user.id,
        name=user.full_name,
    )
    await emit_alert(
        db=db,
        user_id=user.id,
        category="SECURITY",
        severity="INFO",
        title="Welcome to Notifyy Me",
        message="Your encrypted family medication vault & SMS alerts are active.",
        action_tab="scan",
    )

    access, refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    await db.refresh(user)
    return _token_response(access, refresh, expires_in, user)


@router.post("/login", response_model=AuthTokenResponse)
async def login_user(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    check_rate_limit(
        f"login:{_client_ip(request)}", max_requests=10, window_seconds=300
    )

    ident = payload.identifier.strip()
    phone_cand = None
    try:
        phone_cand = normalize_indian_phone_http(ident)
    except HTTPException:
        phone_cand = None

    if phone_cand:
        stmt = select(User).where(
            or_(User.phone_e164 == phone_cand, User.email == ident.lower())
        )
    else:
        stmt = select(User).where(User.email == ident.lower())

    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled")

    access, refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    return _token_response(access, refresh, expires_in, user)


@router.post("/google", response_model=AuthTokenResponse)
async def google_oauth_login(
    payload: GoogleAuthRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    google_claims: dict = {}

    if settings.GOOGLE_CLIENT_ID.strip():
        if not payload.id_token:
            raise HTTPException(
                status_code=400, detail="Google id_token is required"
            )
        try:
            google_claims = google_id_token.verify_oauth2_token(
                payload.id_token,
                google_requests.Request(),
                settings.GOOGLE_CLIENT_ID.strip(),
            )
        except Exception as exc:
            raise HTTPException(
                status_code=401, detail=f"Invalid Google ID token: {exc}"
            )
        if google_claims.get("iss") not in (
            "accounts.google.com",
            "https://accounts.google.com",
        ):
            raise HTTPException(status_code=401, detail="Invalid Google issuer")
        if not google_claims.get("email_verified"):
            raise HTTPException(
                status_code=401, detail="Google email is not verified"
            )
    else:
        if payload.sandbox_google_user:
            google_claims = {
                "sub": payload.sandbox_google_user.sub,
                "email": payload.sandbox_google_user.email,
                "name": payload.sandbox_google_user.name,
                "picture": payload.sandbox_google_user.picture,
                "email_verified": True,
            }
        elif payload.id_token:
            try:
                google_claims = pyjwt.decode(
                    payload.id_token, options={"verify_signature": False}
                )
            except Exception as exc:
                raise HTTPException(
                    status_code=401, detail=f"Invalid test Google token: {exc}"
                )
        else:
            raise HTTPException(
                status_code=400,
                detail="Provide id_token or sandbox_google_user",
            )

    sub = str(google_claims.get("sub") or "").strip()
    email_norm = str(google_claims.get("email") or "").strip().lower()
    name = str(google_claims.get("name") or email_norm.split("@")[0]).strip()
    picture = google_claims.get("picture")

    if not sub or not email_norm:
        raise HTTPException(status_code=400, detail="Missing Google sub or email")

    # 1. Lookup by google_sub
    user = (
        await db.execute(select(User).where(User.google_sub == sub))
    ).scalar_one_or_none()

    # 2. Safe linking by verified email
    if not user:
        user = (
            await db.execute(select(User).where(User.email == email_norm))
        ).scalar_one_or_none()
        if user:
            user.google_sub = sub
            if picture and not user.avatar_url:
                user.avatar_url = picture

    # 3. Create new Google user
    if not user:
        user = User(
            full_name=name,
            email=email_norm,
            google_sub=sub,
            avatar_url=picture,
            auth_provider="GOOGLE",
            phone_e164=None,
            is_active=True,
            is_phone_verified=False,
            plan_tier="FREE",
        )
        db.add(user)
        await db.flush()
        db.add(
            FamilyProfile(
                user_id=user.id,
                full_name=user.full_name,
                relation="Self",
                preferred_language="en",
            )
        )
        await get_or_create_preferences(db, user.id)

    access, refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    await db.refresh(user)
    return _token_response(access, refresh, expires_in, user)


@router.post("/complete-phone", response_model=UserOut)
async def complete_phone_onboarding(
    payload: CompletePhoneRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    phone_norm = normalize_indian_phone_http(payload.phone_e164)

    other = (
        await db.execute(
            select(User).where(
                User.phone_e164 == phone_norm, User.id != current_user.id
            )
        )
    ).scalar_one_or_none()
    if other:
        raise HTTPException(
            status_code=409,
            detail="This mobile number is already registered to another account.",
        )

    verified = current_user.is_phone_verified
    if payload.otp_code:
        challenge = (
            await db.execute(
                select(OTPChallenge)
                .where(
                    OTPChallenge.phone_e164 == phone_norm,
                    OTPChallenge.consumed_at.is_(None),
                )
                .order_by(OTPChallenge.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if not challenge:
            raise HTTPException(status_code=400, detail="No active OTP found")
        expected_hash = hash_secret_token(
            f"{phone_norm}:{payload.otp_code.strip()}"
        )
        if not secrets.compare_digest(expected_hash, challenge.code_hash):
            challenge.attempts += 1
            await db.commit()
            raise HTTPException(status_code=401, detail="Invalid OTP code")
        challenge.consumed_at = datetime.now(timezone.utc)
        verified = True

    current_user.phone_e164 = phone_norm
    current_user.is_phone_verified = verified

    pref = await get_or_create_preferences(
        db, current_user.id, default_phone=phone_norm
    )
    pref.phone_e164 = phone_norm
    pref.sms_enabled = payload.sms_enabled
    pref.preferred_lang = payload.preferred_lang
    pref.alert_duplicate_salt = payload.alert_duplicate_salt
    pref.alert_pill_reminders = payload.alert_pill_reminders
    pref.alert_lab_drift = payload.alert_lab_drift

    if payload.sms_enabled:
        await dispatch_sms(
            db=db,
            phone_e164=phone_norm,
            template_key="WELCOME_ALERT",
            language=payload.preferred_lang,
            user_id=current_user.id,
            name=current_user.full_name,
        )

    await db.commit()
    await db.refresh(current_user)
    return build_user_out(current_user)


@router.post("/otp/request", response_model=OTPRequestResponse)
async def request_otp(
    payload: OTPRequestPayload,
    db: AsyncSession = Depends(get_db),
):
    phone_norm = normalize_indian_phone_http(payload.phone_e164)
    check_rate_limit(f"otp:{phone_norm}", max_requests=5, window_seconds=600)

    code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    challenge = OTPChallenge(
        phone_e164=phone_norm,
        purpose=payload.purpose,
        code_hash=hash_secret_token(f"{phone_norm}:{code}"),
        attempts=0,
        max_attempts=5,
        expires_at=expires_at,
    )
    db.add(challenge)
    await db.flush()

    settings = get_settings()
    await dispatch_sms(
        db=db,
        phone_e164=phone_norm,
        template_key="OTP_LOGIN",
        language="en",
        otp=code,
    )
    await db.commit()

    return OTPRequestResponse(
        status="OTP_DISPATCHED",
        phone_masked=mask_phone_dpdp(phone_norm),
        expires_in_seconds=300,
        sms_provider=settings.SMS_PROVIDER,
        dev_otp_hint=code if settings.SMS_PROVIDER == "mock" else None,
    )


@router.post("/otp/verify", response_model=AuthTokenResponse)
async def verify_otp(
    payload: OTPVerifyPayload,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    phone_norm = normalize_indian_phone_http(payload.phone_e164)

    res = await db.execute(
        select(OTPChallenge)
        .where(
            OTPChallenge.phone_e164 == phone_norm,
            OTPChallenge.consumed_at.is_(None),
        )
        .order_by(OTPChallenge.created_at.desc())
        .limit(1)
    )
    challenge = res.scalar_one_or_none()
    if not challenge:
        raise HTTPException(status_code=400, detail="No active OTP challenge found")

    now_utc = datetime.now(timezone.utc)
    exp = challenge.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if now_utc > exp:
        raise HTTPException(status_code=400, detail="OTP has expired")

    if challenge.attempts >= challenge.max_attempts:
        raise HTTPException(
            status_code=429,
            detail="Maximum OTP verification attempts exceeded. Request a new OTP.",
        )

    expected_hash = hash_secret_token(f"{phone_norm}:{payload.code.strip()}")
    if not secrets.compare_digest(expected_hash, challenge.code_hash):
        challenge.attempts += 1
        await db.commit()
        raise HTTPException(status_code=401, detail="Invalid OTP code")

    challenge.consumed_at = now_utc

    user = (
        await db.execute(select(User).where(User.phone_e164 == phone_norm))
    ).scalar_one_or_none()
    if not user:
        user = User(
            full_name=(payload.full_name or "Notifyy Me Member").strip(),
            phone_e164=phone_norm,
            auth_provider="PHONE_OTP",
            is_active=True,
            is_phone_verified=True,
            plan_tier="FREE",
        )
        db.add(user)
        await db.flush()
        db.add(
            FamilyProfile(
                user_id=user.id,
                full_name=user.full_name,
                relation="Self",
                preferred_language="en",
            )
        )
        await get_or_create_preferences(db, user.id, default_phone=phone_norm)
    else:
        user.is_phone_verified = True

    access, refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    await db.refresh(user)
    return _token_response(access, refresh, expires_in, user)


@router.post("/refresh", response_model=AuthTokenResponse)
async def refresh_tokens(
    payload: RefreshTokenPayload,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    token_hash = hash_secret_token(payload.refresh_token)
    res = await db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    )
    row = res.scalar_one_or_none()
    if not row or row.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Invalid or revoked refresh token")

    now_utc = datetime.now(timezone.utc)
    exp = row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if now_utc > exp:
        raise HTTPException(status_code=401, detail="Refresh token expired")

    row.revoked_at = now_utc
    user = (
        await db.execute(select(User).where(User.id == row.user_id))
    ).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not active")

    access, new_refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    return _token_response(access, new_refresh, expires_in, user)


@router.post("/logout")
async def logout_user(
    payload: RefreshTokenPayload,
    db: AsyncSession = Depends(get_db),
):
    token_hash = hash_secret_token(payload.refresh_token)
    row = (
        await db.execute(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
    ).scalar_one_or_none()
    if row and row.revoked_at is None:
        row.revoked_at = datetime.now(timezone.utc)
        await db.commit()
    return {"status": "logged_out"}


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    return build_user_out(current_user)


@router.post("/demo-session", response_model=AuthTokenResponse)
async def demo_session(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user = (
        await db.execute(
            select(User).where(
                or_(
                    User.email == "ramesh.demo@notifyyme.in",
                    User.email == "ramesh.demo@dawalens.in",
                    User.email == "demo@dawalens.in",
                )
            )
        )
    ).scalar_one_or_none()

    if user and user.email != "ramesh.demo@notifyyme.in":
        user.email = "ramesh.demo@notifyyme.in"

    if not user:
        user = User(
            full_name="Sharma Family",
            email="ramesh.demo@notifyyme.in",
            phone_e164="+919876543210",
            auth_provider="LOCAL",
            password_hash=hash_password("NotifyyMeDemo!2026"),
            is_active=True,
            is_phone_verified=True,
            plan_tier="FAMILY_PRO",
        )
        db.add(user)
        await db.flush()
        await get_or_create_preferences(db, user.id, default_phone="+919876543210")

    access, refresh, expires_in = await issue_token_pair(
        db, user, device_info=request.headers.get("user-agent")
    )
    await db.commit()
    await db.refresh(user)
    return _token_response(access, refresh, expires_in, user)
