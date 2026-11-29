import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

JSONVariant = JSON().with_variant(JSONB(), "postgresql")


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[Optional[str]] = mapped_column(
        Text, unique=True, index=True, nullable=True
    )
    phone_e164: Mapped[Optional[str]] = mapped_column(
        Text, unique=True, index=True, nullable=True
    )
    password_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    google_sub: Mapped[Optional[str]] = mapped_column(
        Text, unique=True, index=True, nullable=True
    )
    avatar_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    auth_provider: Mapped[str] = mapped_column(
        Text, nullable=False, default="LOCAL"
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_phone_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    plan_tier: Mapped[str] = mapped_column(Text, nullable=False, default="FREE")
    monthly_scan_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    razorpay_customer_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    razorpay_subscription_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    profiles: Mapped[List["FamilyProfile"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    refresh_tokens: Mapped[List["RefreshToken"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    notifications: Mapped[List["Notification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(
        Text, unique=True, index=True, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    revoked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    device_info: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="refresh_tokens")


class OTPChallenge(Base):
    __tablename__ = "otp_challenges"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    phone_e164: Mapped[str] = mapped_column(Text, index=True, nullable=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False, default="LOGIN")
    code_hash: Mapped[str] = mapped_column(Text, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    consumed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class FamilyProfile(Base):
    __tablename__ = "family_profiles"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    relation: Mapped[str] = mapped_column(Text, nullable=False)
    age: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    preferred_language: Mapped[str] = mapped_column(
        Text, nullable=False, default="en"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="profiles")
    documents: Mapped[List["Document"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    active_medications: Mapped[List["ActiveMedication"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )
    lab_observations: Mapped[List["LabObservation"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )


class MedicineCatalogue(Base):
    __tablename__ = "medicine_catalogue"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    brand_name: Mapped[str] = mapped_column(Text, nullable=False)
    manufacturer: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mrp_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    pack_size_label: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    unit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    price_per_unit: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    salt_1_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    salt_1_strength: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    salt_2_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    salt_2_strength: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    canonical_salt_key: Mapped[str] = mapped_column(Text, nullable=False)
    salt_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_discontinued: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_jan_aushadhi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    __table_args__ = (
        Index(
            "idx_med_canonical_salt",
            "canonical_salt_key",
            postgresql_where=text("is_discontinued = FALSE"),
            sqlite_where=text("is_discontinued = 0"),
        ),
        Index("idx_med_brand_lower", func.lower(brand_name)),
    )


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("family_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    doc_type: Mapped[str] = mapped_column(Text, nullable=False)
    file_name: Mapped[str] = mapped_column(Text, nullable=False)
    ocr_bboxes: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(
        JSONVariant, nullable=True
    )
    raw_vlm_json: Mapped[Optional[Any]] = mapped_column(JSONVariant, nullable=True)
    telemetry_ms: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSONVariant, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    profile: Mapped["FamilyProfile"] = relationship(back_populates="documents")


class ActiveMedication(Base):
    __tablename__ = "active_medications"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("family_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("documents.id", ondelete="SET NULL"),
        nullable=True,
    )
    brand_name: Mapped[str] = mapped_column(Text, nullable=False)
    canonical_salt_key: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    salt_display: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    salt_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    morning_dose: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), nullable=False, default=0
    )
    afternoon_dose: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), nullable=False, default=0
    )
    night_dose: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), nullable=False, default=0
    )
    sos_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    food_timing: Mapped[str] = mapped_column(
        Text, nullable=False, default="AFTER_FOOD"
    )
    confidence_score: Mapped[Decimal] = mapped_column(Numeric(3, 2), nullable=False)
    needs_verification: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    taken_today: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    taken_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    profile: Mapped["FamilyProfile"] = relationship(back_populates="active_medications")


class LabObservation(Base):
    __tablename__ = "lab_observations"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("family_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    document_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("documents.id", ondelete="SET NULL"),
        nullable=True,
    )
    biomarker_code: Mapped[str] = mapped_column(Text, nullable=False)
    biomarker_label: Mapped[str] = mapped_column(Text, nullable=False)
    observed_value: Mapped[Decimal] = mapped_column(Numeric(10, 3), nullable=False)
    unit: Mapped[str] = mapped_column(Text, nullable=False)
    ref_low: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 3), nullable=True)
    ref_high: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 3), nullable=True)
    report_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    profile: Mapped["FamilyProfile"] = relationship(back_populates="lab_observations")

    __table_args__ = (
        Index(
            "idx_lab_profile_biomarker",
            "profile_id",
            "biomarker_code",
            "report_date",
        ),
    )


class SMSDispatchLog(Base):
    __tablename__ = "sms_dispatch_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    profile_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("family_profiles.id", ondelete="SET NULL"),
        nullable=True,
    )
    recipient_masked: Mapped[str] = mapped_column(Text, nullable=False)
    recipient_e164: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    template_key: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str] = mapped_column(Text, nullable=False, default="en")
    message_body: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    provider_message_id: Mapped[str] = mapped_column(Text, nullable=False)
    error_detail: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    profile_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("family_profiles.id", ondelete="CASCADE"),
        nullable=True,
    )
    category: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False, default="INFO")
    title: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    action_tab: Mapped[str] = mapped_column(Text, nullable=False, default="scan")
    metadata_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSONVariant, nullable=True
    )
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sms_dispatched: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="notifications")


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    phone_e164: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sms_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    preferred_lang: Mapped[str] = mapped_column(Text, nullable=False, default="en")
    alert_duplicate_salt: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    alert_lab_drift: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    alert_pill_reminders: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    morning_time: Mapped[str] = mapped_column(Text, nullable=False, default="08:00")
    afternoon_time: Mapped[str] = mapped_column(Text, nullable=False, default="13:30")
    night_time: Mapped[str] = mapped_column(Text, nullable=False, default="20:30")
    quiet_hours_start: Mapped[str] = mapped_column(
        Text, nullable=False, default="22:30"
    )
    quiet_hours_end: Mapped[str] = mapped_column(Text, nullable=False, default="06:30")
