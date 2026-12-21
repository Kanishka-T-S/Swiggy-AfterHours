from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.meal import FoodFormatLiteral, MealTypeLiteral

DurationTypeLiteral = Literal["daily", "weekly", "monthly", "custom"]


class MealPlanCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    duration_type: DurationTypeLiteral
    duration_days: int = Field(..., ge=1, le=365)
    included_meal_types: list[MealTypeLiteral] = Field(..., min_length=1)
    allowed_food_formats: list[FoodFormatLiteral] = Field(
        default=["ready_to_eat", "ready_to_cook"], min_length=1
    )
    price: Decimal = Field(..., gt=0, max_digits=10, decimal_places=2)
    absence_credit_percentage: Decimal = Field(
        default=Decimal("80.00"), ge=0, le=100, max_digits=5, decimal_places=2
    )
    cutoff_hours_before_meal: int = Field(default=4, ge=0, le=72)
    available_weekdays: list[int] = Field(default=[0, 1, 2, 3, 4, 5, 6], min_length=1)
    daily_capacity: int | None = Field(default=None, ge=1)
    max_subscribers: int | None = Field(default=None, ge=1)
    is_published: bool = True
    valid_from: date | None = None
    valid_until: date | None = None
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Meal plan name cannot be blank.")
        return cleaned

    @field_validator("included_meal_types", "allowed_food_formats")
    @classmethod
    def deduplicate_list(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class MealPlanItemCreateRequest(BaseModel):
    meal_id: int = Field(..., gt=0)
    meal_type: MealTypeLiteral
    day_of_week: int | None = Field(default=None, ge=0, le=6)


class MealPlanItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    meal_plan_id: int
    meal_id: int
    meal_type: str
    day_of_week: int | None


class MealPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vendor_id: int | None = None
    name: str
    description: str | None
    duration_type: str
    duration_days: int
    included_meal_types: list[str]
    allowed_food_formats: list[str]
    available_weekdays: list[int] = [0, 1, 2, 3, 4, 5, 6]
    daily_capacity: int | None = None
    max_subscribers: int | None = None
    price: Decimal
    absence_credit_percentage: Decimal
    cutoff_hours_before_meal: int
    is_published: bool = True
    valid_from: date | None = None
    valid_until: date | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime
