from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class AbsenceDeclareRequest(BaseModel):
    meal_schedule_id: int = Field(..., gt=0)
    reason: str | None = Field(default=None, max_length=300)


class MealAbsenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    meal_schedule_id: int
    reason: str | None
    declared_at: datetime
    credit_percentage: Decimal
    credit_amount: Decimal
    status: str
