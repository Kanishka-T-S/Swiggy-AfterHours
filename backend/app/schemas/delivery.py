from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.meal import MealTypeLiteral

BatchStatusLiteral = Literal[
    "planned", "preparing", "dispatched", "arrived_at_pickup", "completed"
]


class PickupPointCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    location_description: str = Field(..., min_length=3, max_length=300)
    campus_zone: str = Field(..., min_length=2, max_length=100)


class PickupPointResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    location_description: str
    campus_zone: str
    is_active: bool
    created_at: datetime


class DeliveryBatchGenerateRequest(BaseModel):
    vendor_id: int = Field(..., gt=0)
    pickup_point_id: int = Field(..., gt=0)
    delivery_date: date
    meal_type: MealTypeLiteral
    simulated_partner_name: str | None = Field(
        default="Campus Shuttle Partner (Simulated)", max_length=100
    )


class DeliveryBatchStatusUpdateRequest(BaseModel):
    status: BatchStatusLiteral


class DeliveryBatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    batch_code: str
    vendor_id: int
    pickup_point_id: int
    delivery_date: date
    meal_type: str
    status: str
    simulated_partner_name: str | None
    item_count: int = 0
    created_at: datetime
    updated_at: datetime
