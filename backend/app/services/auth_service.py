import hashlib
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Deque, Dict, Optional, Tuple
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import FamilyProfile, RefreshToken, User
from app.schemas import UserOut
from app.services.sms_gateway import normalize_indian_phone as _normalize_phone_raw


def normalize_indian_phone_http(raw_phone: str) -> str:
    try:
        return _normalize_phone_raw(raw_phone)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid 10-digit Indian mobile number (+91).",
        )


def build_user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    out.needs_phone_onboarding = not bool(user.phone_e164 and user.phone_e164.strip())
    return out

_password_hasher = PasswordHash.recommended()
# Pre-computed dummy Argon2 hash for constant-time missing-user verification
_DUMMY_HASH = _password_hasher.hash("notifyyme_constant_time_dummy_secret_2026")

_bearer_scheme = HTTPBearer(auto_error=False)

# Sliding-window rate limiter store: key -> deque of unix timestamps
_RATE_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> None:
    now = time.monotonic()
    bucket = _RATE_BUCKETS[key]
    while bucket and (now - bucket[0]) > window_seconds:
        bucket.popleft()
    if len(bucket) >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait before trying again.",
        )
    bucket.append(now)


def reset_rate_limits() -> None:
    _RATE_BUCKETS.clear()


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: Optional[str]) -> bool:
    if not password_hash:
        _password_hasher.verify(plain_password, _DUMMY_HASH)
        return False
    return _password_hasher.verify(plain_password, password_hash)


def hash_secret_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(user: User) -> Tuple[str, int]:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    ttl_seconds = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    payload = {
        "sub": str(user.id),
        "email": user.email or "",
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
    }
    token = jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )
    return token, ttl_seconds


def decode_access_token(token: str) -> Dict:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        if payload.get("type") != "access" or not payload.get("sub"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid access token",
            )
        return payload
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
        )


async def issue_token_pair(
    db: AsyncSession,
    user: User,
    device_info: Optional[str] = None,
) -> Tuple[str, str, int]:
    settings = get_settings()
    access_token, expires_in = create_access_token(user)
    raw_refresh = secrets.token_urlsafe(48)
    refresh_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_secret_token(raw_refresh),
        expires_at=datetime.now(timezone.utc)
        + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        device_info=device_info,
    )
    db.add(refresh_row)
    await db.flush()
    return access_token, raw_refresh, expires_in


async def get_current_user(
    request: Request,
    creds: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    token: Optional[str] = creds.credentials if creds else None
    if not token:
        # Allow token via query param for direct browser PDF download links
        token = request.query_params.get("token")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    user_id = UUID(payload["sub"])
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )
    return user


async def get_owned_profile(
    db: AsyncSession,
    profile_id: UUID,
    user_id: UUID,
) -> FamilyProfile:
    """Enforce multi-tenant isolation: profile must belong to current_user."""
    res = await db.execute(
        select(FamilyProfile).where(FamilyProfile.id == profile_id)
    )
    profile = res.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Family profile not found")
    if profile.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied to another user's family profile",
        )
    return profile
