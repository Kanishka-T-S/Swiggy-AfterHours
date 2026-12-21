from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.meal import FoodFormatLiteral, MealTypeLiteral


class SubscriptionCreateRequest(BaseModel):
    meal_plan_id: int = Field(..., gt=0)
    selected_meal_types: list[MealTypeLiteral] = Field(..., min_length=1)
    preferred_food_format: FoodFormatLiteral = "ready_to_eat"
    start_date: date

    @field_validator("selected_meal_types")
    @classmethod
    def deduplicate_types(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class SubscriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    meal_plan_id: int
    selected_meal_types: list[str]
    preferred_food_format: str
    start_date: date
    end_date: date
    total_price: Decimal
    status: str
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
    created_at: datetime
    updated_at: datetime


class ScheduleGenerationResponse(BaseModel):
    subscription_id: int
    created_count: int
    total_schedules: int
