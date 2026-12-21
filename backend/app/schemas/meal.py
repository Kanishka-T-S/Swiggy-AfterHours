from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

MealTypeLiteral = Literal["breakfast", "lunch", "dinner", "snacks"]
FoodFormatLiteral = Literal["ready_to_eat", "ready_to_cook"]


class MealCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    meal_type: MealTypeLiteral
    food_format: FoodFormatLiteral
    price: Decimal = Field(..., gt=0, max_digits=10, decimal_places=2)
    calories: int | None = Field(default=None, ge=0)
    protein_grams: Decimal | None = Field(
        default=None, ge=0, max_digits=6, decimal_places=2
    )
    is_available: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Meal name cannot be blank.")
        return cleaned


class MealUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    meal_type: MealTypeLiteral | None = None
    food_format: FoodFormatLiteral | None = None
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    calories: int | None = Field(default=None, ge=0)
    protein_grams: Decimal | None = Field(
        default=None, ge=0, max_digits=6, decimal_places=2
    )
    is_available: bool | None = None


class MealResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vendor_id: int
    name: str
    description: str | None
    meal_type: str
    food_format: str
    price: Decimal
    calories: int | None
    protein_grams: Decimal | None
    is_available: bool
    created_at: datetime
    updated_at: datetime
