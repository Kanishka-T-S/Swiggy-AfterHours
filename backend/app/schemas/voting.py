from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.meal import MealTypeLiteral


class MenuOptionCreateRequest(BaseModel):
    meal_id: int | None = Field(default=None, gt=0)
    option_name: str = Field(..., min_length=2, max_length=150)
    meal_type: MealTypeLiteral


class MenuOptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    poll_id: int
    meal_id: int | None
    option_name: str
    meal_type: str


class MenuPollCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    week_start_date: date
    voting_deadline: datetime
    options: list[MenuOptionCreateRequest] = Field(..., min_length=2)


class MenuPollResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    week_start_date: date
    voting_deadline: datetime
    is_active: bool
    created_at: datetime
    options: list[MenuOptionResponse]


class MenuVoteRequest(BaseModel):
    option_id: int = Field(..., gt=0)


class MenuVoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    poll_id: int
    option_id: int
    student_id: int
    created_at: datetime


class PollOptionResult(BaseModel):
    option_id: int
    option_name: str
    meal_type: str
    vote_count: int


class PollResultsResponse(BaseModel):
    poll_id: int
    title: str
    total_votes: int
    results: list[PollOptionResult]


class MealSuggestionCreateRequest(BaseModel):
    dish_name: str = Field(..., min_length=2, max_length=150)
    meal_type: MealTypeLiteral
    description: str | None = Field(default=None, max_length=500)


class MealSuggestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    dish_name: str
    meal_type: str
    description: str | None
    status: str
    created_at: datetime
