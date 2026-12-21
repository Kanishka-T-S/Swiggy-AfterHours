from datetime import date, datetime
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


class VendorMealPerformanceItem(BaseModel):
    meal_id: int
    meal_name: str
    meal_type: str
    is_available: bool
    scheduled_count: int
    collected_count: int
    cancelled_count: int
    missed_count: int


class VendorDashboardSummaryResponse(BaseModel):
    vendor_id: int
    vendor_name: str
    total_menu_items: int
    available_menu_items: int
    total_scheduled: int
    total_collected: int
    total_cancelled: int
    total_missed: int = 0
    today_scheduled: int = 0
    today_collected: int = 0
    average_rating: float | None
    feedback_count: int
    rating_distribution: dict[int, int] = {}
    meal_performance: list[VendorMealPerformanceItem] = []
    upcoming_demand: list[VendorDemandSlot]
    recent_feedback: list[MealFeedbackResponse]


class VendorOrderItemResponse(BaseModel):
    schedule_id: int
    meal_id: int
    meal_name: str
    meal_type: str
    student_registration_number: str
    scheduled_date: date
    scheduled_datetime: datetime
    status: str
    collected_at: datetime | None = None
    pickup_point_name: str | None = None
    batch_code: str | None = None
    batch_status: str | None = None


class VendorMealDemandItemResponse(BaseModel):
    scheduled_date: date
    meal_type: str
    meal_id: int
    meal_name: str
    food_format: str = "ready_to_eat"
    scheduled_datetime: datetime
    scheduled_count: int
    collected_count: int
    cancelled_count: int
    missed_count: int
    total_count: int
    pending_preparation_count: int = 0
    daily_capacity: int | None = None
    capacity_utilization_pct: float | None = None
    pickup_point_name: str | None = None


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
