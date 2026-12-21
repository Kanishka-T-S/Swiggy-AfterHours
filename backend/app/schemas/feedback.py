from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MealFeedbackCreateRequest(BaseModel):
    meal_schedule_id: int = Field(..., gt=0)
    rating: int = Field(..., ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)
    quality_issue_reported: bool = False
    issue_category: str | None = Field(default=None, max_length=100)


class MealFeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    meal_schedule_id: int
    meal_id: int
    vendor_id: int
    rating: int
    comment: str | None
    quality_issue_reported: bool
    issue_category: str | None
    created_at: datetime
