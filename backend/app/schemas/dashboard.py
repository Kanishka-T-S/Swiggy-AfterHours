from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from app.schemas.feedback import MealFeedbackResponse
from app.schemas.voting import PollResultsResponse


class VendorDemandSlot(BaseModel):
    scheduled_date: date
    meal_type: str
    scheduled_quantity: int
    collected_quantity: int
    cancelled_quantity: int


class VendorDashboardSummaryResponse(BaseModel):
    vendor_id: int
    vendor_name: str
    total_menu_items: int
    available_menu_items: int
    total_scheduled: int
    total_collected: int
    total_cancelled: int
    average_rating: float | None
    feedback_count: int
    upcoming_demand: list[VendorDemandSlot]
    recent_feedback: list[MealFeedbackResponse]


class PopularMealStat(BaseModel):
    meal_id: int
    meal_name: str
    scheduled_count: int


class AdminDashboardResponse(BaseModel):
    student_count: int
    active_subscriptions: int
    vendor_count: int
    scheduled_meals: int
    collected_meals: int
    missed_meals: int
    cancelled_meals: int
    total_credits_issued: Decimal
    popular_meals: list[PopularMealStat]
    poll_results: list[PollResultsResponse]
    estimated_meals_saved_via_absences: int
    missed_meal_waste_count: int


class AccountStatusUpdateRequest(BaseModel):
    is_active: bool
