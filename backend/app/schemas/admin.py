from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.meal import MealResponse
from app.schemas.student import StudentResponse, validate_email_format
from app.schemas.subscription import MealScheduleResponse, SubscriptionResponse
from app.schemas.vendor import VendorResponse
from app.schemas.wallet import WalletTransactionResponse


class AdminRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_format(v)


class AdminLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_format(v)


class AdminResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AdminTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str = "admin"
    admin: AdminResponse


class AdminRecentSubscriptionItem(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_registration_number: str
    meal_plan_name: str
    status: str
    start_date: date
    end_date: date
    total_price: Decimal
    created_at: datetime


class AdminDashboardSummaryResponse(BaseModel):
    campus_date_ist: date
    total_students: int
    active_students: int
    inactive_students: int
    total_vendors: int
    active_vendors: int
    inactive_vendors: int
    active_subscriptions: int
    today_scheduled_meals: int
    today_collected_meals: int
    today_pending_collections: int
    today_cancelled_meals: int
    today_missed_meals: int
    recent_subscriptions: list[AdminRecentSubscriptionItem]
    recent_students: list[StudentResponse]
    recent_vendors: list[VendorResponse]


class AdminStudentListItem(StudentResponse):
    active_subscription_count: int = 0
    active_plan_name: str | None = None


class PaginatedAdminStudentsResponse(BaseModel):
    items: list[AdminStudentListItem]
    total: int
    skip: int
    limit: int


class AdminStudentDetailResponse(BaseModel):
    student: StudentResponse
    subscriptions: list[SubscriptionResponse]
    recent_schedules: list[MealScheduleResponse]
    wallet_balance: Decimal
    recent_transactions: list[WalletTransactionResponse]


class AdminVendorListItem(VendorResponse):
    total_meals: int = 0
    available_meals: int = 0
    scheduled_meals_count: int = 0


class PaginatedAdminVendorsResponse(BaseModel):
    items: list[AdminVendorListItem]
    total: int
    skip: int
    limit: int


class AdminVendorDetailResponse(BaseModel):
    vendor: VendorResponse
    meals: list[MealResponse]
    scheduled_count: int
    collected_count: int
    cancelled_count: int
    missed_count: int
    average_rating: float | None
    feedback_count: int


class AdminSubscriptionListItem(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_registration_number: str
    meal_plan_id: int
    meal_plan_name: str
    selected_meal_types: list[str]
    preferred_food_format: str
    start_date: date
    end_date: date
    total_price: Decimal
    status: str
    created_at: datetime


class PaginatedAdminSubscriptionsResponse(BaseModel):
    items: list[AdminSubscriptionListItem]
    total: int
    skip: int
    limit: int


class AdminSubscriptionDetailResponse(BaseModel):
    subscription: SubscriptionResponse
    student: StudentResponse
    meal_plan_name: str
    schedule_summary: dict[str, int]
    recent_schedules: list[MealScheduleResponse]


class AdminSubscriptionStatusUpdateRequest(BaseModel):
    status: Literal["active", "paused", "cancelled"]
    reason: str | None = Field(default=None, max_length=300)


class AdminAuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    admin_id: int
    action: str
    target_type: str
    target_id: int
    details: str | None
    created_at: datetime
