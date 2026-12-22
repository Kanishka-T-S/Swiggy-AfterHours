from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.meal_plan import validate_weekdays_list
from app.schemas.meal import FoodFormatLiteral, MealTypeLiteral


class SubscriptionCreateRequest(BaseModel):
    meal_plan_id: int = Field(..., gt=0)
    selected_meal_types: list[MealTypeLiteral] = Field(..., min_length=1)
    selected_weekdays: list[int] | None = Field(default=None, min_length=1)
    preferred_food_format: FoodFormatLiteral = "ready_to_eat"
    start_date: date
    require_payment: bool = False

    @field_validator("selected_meal_types")
    @classmethod
    def deduplicate_types(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))

    @field_validator("selected_weekdays")
    @classmethod
    def check_weekdays(cls, v: list[int] | None) -> list[int] | None:
        if v is None:
            return None
        return validate_weekdays_list(v)


class SubscriptionRenewRequest(BaseModel):
    start_date: date | None = None
    selected_meal_types: list[MealTypeLiteral] | None = Field(default=None, min_length=1)
    selected_weekdays: list[int] | None = Field(default=None, min_length=1)
    preferred_food_format: FoodFormatLiteral | None = None
    require_payment: bool = False

    @field_validator("selected_meal_types")
    @classmethod
    def deduplicate_renew_types(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return list(dict.fromkeys(v))

    @field_validator("selected_weekdays")
    @classmethod
    def check_renew_weekdays(cls, v: list[int] | None) -> list[int] | None:
        if v is None:
            return None
        return validate_weekdays_list(v)


class SubscriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    vendor_id: int | None = None
    meal_plan_id: int
    renewed_from_subscription_id: int | None = None
    selected_meal_types: list[str]
    selected_weekdays: list[int] = [0, 1, 2, 3, 4, 5, 6]
    preferred_food_format: str
    start_date: date
    end_date: date
    total_price: Decimal
    status: str
    payment_status: str = "paid"
    paused_at: datetime | None = None
    cancelled_at: datetime | None = None
    expired_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class MealScheduleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    subscription_id: int
    student_id: int
    meal_id: int
    vendor_id: int
    scheduled_date: date
    meal_type: str
    scheduled_datetime: datetime
    cutoff_datetime: datetime
    unit_price: Decimal
    status: str
    meal_name: str | None = None
    food_format: str | None = None
    vendor_name: str | None = None
    meal_plan_id: int | None = None
    meal_plan_name: str | None = None
    subscription_status: str | None = None
    created_at: datetime
    updated_at: datetime


class ScheduleGenerationResponse(BaseModel):
    subscription_id: int
    created_count: int
    total_schedules: int
