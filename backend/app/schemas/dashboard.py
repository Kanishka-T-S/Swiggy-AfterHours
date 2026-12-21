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


class VendorSubscriptionTrendPoint(BaseModel):
    date: date
    new_count: int
    renewed_count: int
    cancelled_count: int


class VendorSubscriptionMetrics(BaseModel):
    active_subscribers: int
    active_subscriptions: int
    paused_subscriptions: int
    cancelled_subscriptions: int
    expired_subscriptions: int
    pending_payment_subscriptions: int
    total_subscriptions: int
    expiring_in_3_days: int
    expiring_in_7_days: int
    new_subscriptions_in_period: int
    renewed_subscriptions_in_period: int
    cancelled_in_period: int
    customers_who_renewed_count: int
    renewal_share_pct: float | None
    status_distribution: dict[str, int]
    daily_trends: list[VendorSubscriptionTrendPoint]


class VendorMealPlanPerformanceItem(BaseModel):
    plan_id: int
    plan_name: str
    duration_type: str
    is_published: bool
    is_active: bool
    daily_capacity: int | None = None
    max_subscribers: int | None = None
    active_subscribers: int
    paused_subscribers: int
    period_new_subscriptions: int
    period_renewed_subscriptions: int
    scheduled_meals: int
    collected_meals: int


class VendorMealPlanOverview(BaseModel):
    total_plans: int
    published_plans: int
    unpublished_or_inactive_plans: int
    plans_with_zero_active_subscribers: int
    plan_performance: list[VendorMealPlanPerformanceItem]


class VendorCollectionMetrics(BaseModel):
    scheduled_in_period: int
    collected_in_period: int
    awaiting_collection: int
    cancelled_in_period: int
    missed_in_period: int
    collection_completion_pct: float | None


class VendorPaymentMetrics(BaseModel):
    has_payment_records: bool
    currency: str = "INR"
    gross_collected_amount: Decimal
    refunded_amount: Decimal
    succeeded_count: int
    pending_count: int
    failed_count: int
    refunded_count: int
    subscription_payment_status_counts: dict[str, int]
    unavailable_reason: str | None = None


class VendorCustomerInsightItem(BaseModel):
    student_id: int
    student_name: str
    registration_number: str
    active_subscriptions_count: int
    latest_subscription_id: int
    current_plan_name: str
    subscription_status: str
    start_date: date
    end_date: date
    days_until_expiry: int | None = None
    collected_count: int


class VendorOperationalInsight(BaseModel):
    code: str
    title: str
    description: str
    severity: str
    metric_value: str
    target_href: str


class VendorBusinessAnalyticsResponse(BaseModel):
    vendor_id: int
    vendor_name: str
    from_date: date | None = None
    to_date: date | None = None
    subscription_metrics: VendorSubscriptionMetrics
    meal_plan_metrics: VendorMealPlanOverview
    collection_metrics: VendorCollectionMetrics
    payment_metrics: VendorPaymentMetrics
    customers: list[VendorCustomerInsightItem]
    total_customers: int
    operational_insights: list[VendorOperationalInsight]
