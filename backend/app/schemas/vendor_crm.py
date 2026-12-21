from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.dashboard import VendorOrderItemResponse

NoteTypeLiteral = Literal["general", "renewal_followup", "issue"]
FollowUpStatusLiteral = Literal["none", "open", "resolved"]
CustomerSegmentLiteral = Literal[
    "all",
    "active",
    "expiring_soon",
    "paused",
    "cancelled_or_expired",
    "pending_payment",
]
CustomerSortByLiteral = Literal["urgency", "recent", "name", "collections"]


class VendorPermittedStudentProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    registration_number: str
    name: str
    department: str
    year_of_study: int
    is_active: bool


class VendorCustomerDirectoryItem(BaseModel):
    student_id: int
    student_name: str
    registration_number: str
    department: str
    year_of_study: int
    is_student_active: bool
    total_subscriptions_count: int
    active_subscriptions_count: int
    latest_subscription_id: int
    latest_meal_plan_id: int
    current_plan_name: str
    subscription_status: str
    start_date: date
    end_date: date
    days_until_expiry: int | None = None
    collected_count: int
    scheduled_count: int
    open_follow_up_notes_count: int
    latest_note_at: datetime | None = None


class VendorCustomerDirectoryResponse(BaseModel):
    items: list[VendorCustomerDirectoryItem]
    total: int
    skip: int
    limit: int


class VendorCustomerSubscriptionItem(BaseModel):
    id: int
    meal_plan_id: int
    meal_plan_name: str
    duration_type: str
    status: str
    payment_status: str
    start_date: date
    end_date: date
    total_price: Decimal
    selected_meal_types: list[str]
    selected_weekdays: list[int]
    preferred_food_format: str
    renewed_from_subscription_id: int | None = None
    paused_at: datetime | None = None
    cancelled_at: datetime | None = None
    expired_at: datetime | None = None
    created_at: datetime
    is_renew_eligible: bool
    renewal_ineligible_reason: str | None = None


class VendorCustomerNoteCreateRequest(BaseModel):
    subscription_id: int | None = Field(default=None, ge=1)
    note_type: NoteTypeLiteral = "general"
    follow_up_status: FollowUpStatusLiteral = "none"
    note_text: str = Field(..., min_length=1, max_length=1000)

    @field_validator("note_text")
    @classmethod
    def validate_note_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Note text cannot be blank.")
        if len(cleaned) > 1000:
            raise ValueError("Note text cannot exceed 1000 characters.")
        return cleaned


class VendorCustomerNoteUpdateRequest(BaseModel):
    note_type: NoteTypeLiteral | None = None
    follow_up_status: FollowUpStatusLiteral | None = None
    note_text: str | None = Field(default=None, min_length=1, max_length=1000)

    @field_validator("note_text")
    @classmethod
    def validate_note_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Note text cannot be blank.")
        if len(cleaned) > 1000:
            raise ValueError("Note text cannot exceed 1000 characters.")
        return cleaned


class VendorCustomerNoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vendor_id: int
    student_id: int
    subscription_id: int | None = None
    note_type: NoteTypeLiteral
    follow_up_status: FollowUpStatusLiteral
    note_text: str
    created_at: datetime
    updated_at: datetime


class VendorCustomerDetailResponse(BaseModel):
    student: VendorPermittedStudentProfile
    subscriptions: list[VendorCustomerSubscriptionItem]
    schedules: list[VendorOrderItemResponse]
    total_schedules: int
    notes: list[VendorCustomerNoteResponse]
