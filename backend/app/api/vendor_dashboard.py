from collections import defaultdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_vendor
from app.database import get_db
from app.models.feedback import MealFeedback
from app.models.meal import Meal
from app.models.meal_schedule import MealSchedule
from app.models.vendor import Vendor
from app.schemas.dashboard import VendorDashboardSummaryResponse, VendorDemandSlot
from app.schemas.feedback import MealFeedbackResponse

router = APIRouter(prefix="/vendor-dashboard", tags=["Vendor Dashboard"])


@router.get("/summary", response_model=VendorDashboardSummaryResponse)
def get_vendor_dashboard_summary(
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    total_menu_items = (
        db.scalar(
            select(func.count())
            .select_from(Meal)
            .where(Meal.vendor_id == current_vendor.id)
        )
        or 0
    )
    available_menu_items = (
        db.scalar(
            select(func.count())
            .select_from(Meal)
            .where(Meal.vendor_id == current_vendor.id, Meal.is_available.is_(True))
        )
        or 0
    )

    schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(MealSchedule.vendor_id == current_vendor.id)
            .order_by(MealSchedule.scheduled_date, MealSchedule.meal_type)
        ).all()
    )

    total_scheduled = sum(1 for s in schedules if s.status == "scheduled")
    total_collected = sum(1 for s in schedules if s.status == "collected")
    total_cancelled = sum(1 for s in schedules if s.status == "cancelled")

    slot_counts: dict[tuple, dict[str, int]] = defaultdict(
        lambda: {"scheduled": 0, "collected": 0, "cancelled": 0}
    )
    for s in schedules:
        key = (s.scheduled_date, s.meal_type)
        if s.status in ("scheduled", "collected", "cancelled"):
            slot_counts[key][s.status] += 1

    upcoming_demand = [
        VendorDemandSlot(
            scheduled_date=sched_date,
            meal_type=meal_type,
            scheduled_quantity=counts["scheduled"],
            collected_quantity=counts["collected"],
            cancelled_quantity=counts["cancelled"],
        )
        for (sched_date, meal_type), counts in sorted(slot_counts.items())
    ]

    avg_rating = db.scalar(
        select(func.avg(MealFeedback.rating)).where(
            MealFeedback.vendor_id == current_vendor.id
        )
    )
    feedback_count = (
        db.scalar(
            select(func.count())
            .select_from(MealFeedback)
            .where(MealFeedback.vendor_id == current_vendor.id)
        )
        or 0
    )
    recent_feedback = list(
        db.scalars(
            select(MealFeedback)
            .where(MealFeedback.vendor_id == current_vendor.id)
            .order_by(MealFeedback.created_at.desc(), MealFeedback.id.desc())
            .limit(20)
        ).all()
    )

    return VendorDashboardSummaryResponse(
        vendor_id=current_vendor.id,
        vendor_name=current_vendor.name,
        total_menu_items=int(total_menu_items),
        available_menu_items=int(available_menu_items),
        total_scheduled=total_scheduled,
        total_collected=total_collected,
        total_cancelled=total_cancelled,
        average_rating=round(float(avg_rating), 2) if avg_rating is not None else None,
        feedback_count=int(feedback_count),
        upcoming_demand=upcoming_demand,
        recent_feedback=recent_feedback,
    )


@router.get("/feedback", response_model=list[MealFeedbackResponse])
def get_vendor_feedback_list(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealFeedback)
        .where(MealFeedback.vendor_id == current_vendor.id)
        .order_by(MealFeedback.created_at.desc(), MealFeedback.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
