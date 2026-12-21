from collections import defaultdict
from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.core.deps import get_current_vendor
from app.database import get_db
from app.models.collection_token import MealCollectionToken
from app.models.delivery import DeliveryBatch, DeliveryBatchItem, PickupPoint
from app.models.feedback import MealFeedback
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.schemas.dashboard import (
    VendorDashboardSummaryResponse,
    VendorDemandSlot,
    VendorMealDemandItemResponse,
    VendorMealPerformanceItem,
    VendorOrderItemResponse,
)
from app.schemas.feedback import MealFeedbackResponse

router = APIRouter(prefix="/vendor-dashboard", tags=["Vendor Dashboard"])


@router.get("/summary", response_model=VendorDashboardSummaryResponse)
def get_vendor_dashboard_summary(
    from_date: date | None = None,
    to_date: date | None = None,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    meals = list(
        db.scalars(
            select(Meal)
            .where(Meal.vendor_id == current_vendor.id)
            .order_by(Meal.id)
        ).all()
    )
    total_menu_items = len(meals)
    available_menu_items = sum(1 for m in meals if m.is_available)
    meal_by_id = {m.id: m for m in meals}

    sched_stmt = (
        select(MealSchedule, Subscription.status)
        .join(Subscription, Subscription.id == MealSchedule.subscription_id)
        .where(MealSchedule.vendor_id == current_vendor.id)
    )
    if from_date is not None:
        sched_stmt = sched_stmt.where(MealSchedule.scheduled_date >= from_date)
    if to_date is not None:
        sched_stmt = sched_stmt.where(MealSchedule.scheduled_date <= to_date)
    sched_stmt = sched_stmt.order_by(
        MealSchedule.scheduled_date, MealSchedule.meal_type
    )
    schedule_rows = db.execute(sched_stmt).all()

    today_ist = datetime.now(IST).date()
    total_scheduled = sum(
        1
        for s, sub_status in schedule_rows
        if s.status == "scheduled" and sub_status == "active"
    )
    total_collected = sum(1 for s, _ in schedule_rows if s.status == "collected")
    total_cancelled = sum(1 for s, _ in schedule_rows if s.status == "cancelled")
    total_missed = sum(1 for s, _ in schedule_rows if s.status == "missed")
    today_scheduled = sum(
        1
        for s, sub_status in schedule_rows
        if s.scheduled_date == today_ist
        and s.status == "scheduled"
        and sub_status == "active"
    )
    today_collected = sum(
        1
        for s, _ in schedule_rows
        if s.scheduled_date == today_ist and s.status == "collected"
    )

    slot_counts: dict[tuple, dict[str, int]] = defaultdict(
        lambda: {"scheduled": 0, "collected": 0, "cancelled": 0}
    )
    meal_counts: dict[int, dict[str, int]] = defaultdict(
        lambda: {"scheduled": 0, "collected": 0, "cancelled": 0, "missed": 0}
    )
    for s, sub_status in schedule_rows:
        key = (s.scheduled_date, s.meal_type)
        effective_scheduled = s.status == "scheduled" and sub_status == "active"
        if effective_scheduled:
            slot_counts[key]["scheduled"] += 1
            meal_counts[s.meal_id]["scheduled"] += 1
        elif s.status in ("collected", "cancelled"):
            slot_counts[key][s.status] += 1
            meal_counts[s.meal_id][s.status] += 1
        elif s.status == "missed":
            meal_counts[s.meal_id]["missed"] += 1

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

    meal_performance = [
        VendorMealPerformanceItem(
            meal_id=m.id,
            meal_name=m.name,
            meal_type=m.meal_type,
            is_available=m.is_available,
            scheduled_count=meal_counts[m.id]["scheduled"],
            collected_count=meal_counts[m.id]["collected"],
            cancelled_count=meal_counts[m.id]["cancelled"],
            missed_count=meal_counts[m.id]["missed"],
        )
        for m in sorted(
            meals,
            key=lambda item: (
                -(
                    meal_counts[item.id]["scheduled"]
                    + meal_counts[item.id]["collected"]
                ),
                item.id,
            ),
        )
        if m.id in meal_by_id
    ]

    fb_stmt = select(MealFeedback).where(
        MealFeedback.vendor_id == current_vendor.id
    )
    all_feedback = list(
        db.scalars(
            fb_stmt.order_by(MealFeedback.created_at.desc(), MealFeedback.id.desc())
        ).all()
    )
    feedback_count = len(all_feedback)
    avg_rating = (
        round(sum(f.rating for f in all_feedback) / feedback_count, 2)
        if feedback_count > 0
        else None
    )
    rating_distribution: dict[int, int] = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
    for f in all_feedback:
        if 1 <= f.rating <= 5:
            rating_distribution[f.rating] += 1

    return VendorDashboardSummaryResponse(
        vendor_id=current_vendor.id,
        vendor_name=current_vendor.name,
        total_menu_items=total_menu_items,
        available_menu_items=available_menu_items,
        total_scheduled=total_scheduled,
        total_collected=total_collected,
        total_cancelled=total_cancelled,
        total_missed=total_missed,
        today_scheduled=today_scheduled,
        today_collected=today_collected,
        average_rating=avg_rating,
        feedback_count=feedback_count,
        rating_distribution=rating_distribution,
        meal_performance=meal_performance,
        upcoming_demand=upcoming_demand,
        recent_feedback=all_feedback[:20],
    )


@router.get("/orders", response_model=list[VendorOrderItemResponse])
def get_vendor_orders(
    status: str | None = None,
    meal_type: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    search: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    stmt = (
        select(
            MealSchedule,
            Meal.name,
            Student.registration_number,
            MealCollectionToken.used_at,
            PickupPoint.name,
            DeliveryBatch.batch_code,
            DeliveryBatch.status,
        )
        .join(Meal, Meal.id == MealSchedule.meal_id)
        .join(Student, Student.id == MealSchedule.student_id)
        .outerjoin(
            MealCollectionToken,
            MealCollectionToken.meal_schedule_id == MealSchedule.id,
        )
        .outerjoin(
            DeliveryBatchItem,
            DeliveryBatchItem.meal_schedule_id == MealSchedule.id,
        )
        .outerjoin(DeliveryBatch, DeliveryBatch.id == DeliveryBatchItem.batch_id)
        .outerjoin(PickupPoint, PickupPoint.id == DeliveryBatch.pickup_point_id)
        .where(MealSchedule.vendor_id == current_vendor.id)
    )
    if status is not None:
        stmt = stmt.where(MealSchedule.status == status)
    if meal_type is not None:
        stmt = stmt.where(MealSchedule.meal_type == meal_type)
    if from_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date <= to_date)
    if search is not None and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Meal.name.ilike(pattern) | Student.registration_number.ilike(pattern)
        )

    stmt = (
        stmt.order_by(
            MealSchedule.scheduled_date.desc(),
            MealSchedule.scheduled_datetime.desc(),
            MealSchedule.id.desc(),
        )
        .offset(skip)
        .limit(limit)
    )
    rows = db.execute(stmt).all()
    return [
        VendorOrderItemResponse(
            schedule_id=sched.id,
            meal_id=sched.meal_id,
            meal_name=meal_name,
            meal_type=sched.meal_type,
            student_registration_number=reg_no,
            scheduled_date=sched.scheduled_date,
            scheduled_datetime=sched.scheduled_datetime,
            status=sched.status,
            collected_at=used_at,
            pickup_point_name=pickup_name,
            batch_code=batch_code,
            batch_status=batch_status,
        )
        for sched, meal_name, reg_no, used_at, pickup_name, batch_code, batch_status in rows
    ]


@router.get("/demand", response_model=list[VendorMealDemandItemResponse])
def get_vendor_demand(
    from_date: date | None = None,
    to_date: date | None = None,
    meal_type: str | None = None,
    status: str | None = None,
    search: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    stmt = (
        select(
            MealSchedule,
            Meal.name,
            Meal.food_format,
            PickupPoint.name,
            MealPlan.id,
            MealPlan.vendor_id,
            MealPlan.daily_capacity,
            Subscription.status,
        )
        .join(Meal, Meal.id == MealSchedule.meal_id)
        .join(Subscription, Subscription.id == MealSchedule.subscription_id)
        .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
        .outerjoin(
            DeliveryBatchItem,
            DeliveryBatchItem.meal_schedule_id == MealSchedule.id,
        )
        .outerjoin(DeliveryBatch, DeliveryBatch.id == DeliveryBatchItem.batch_id)
        .outerjoin(PickupPoint, PickupPoint.id == DeliveryBatch.pickup_point_id)
        .where(MealSchedule.vendor_id == current_vendor.id)
    )
    if from_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date <= to_date)
    if meal_type is not None:
        stmt = stmt.where(MealSchedule.meal_type == meal_type)
    if status is not None:
        stmt = stmt.where(MealSchedule.status == status)
    if search is not None and search.strip():
        stmt = stmt.where(Meal.name.ilike(f"%{search.strip()}%"))

    rows = db.execute(stmt).all()
    grouped: dict[tuple, dict] = {}
    plan_meta: dict[tuple, dict[int, tuple[int | None, int | None]]] = {}
    for (
        sched,
        meal_name,
        food_format,
        pickup_name,
        plan_id,
        plan_vendor_id,
        plan_daily_cap,
        sub_status,
    ) in rows:
        # Exclude uncollected 'scheduled' meals belonging to non-active subscriptions
        # (e.g. paused, pending_payment, cancelled, expired) from preparation demand.
        if sched.status == "scheduled" and sub_status != "active":
            continue

        key = (sched.scheduled_date, sched.meal_type, sched.meal_id, food_format)
        if key not in grouped:
            grouped[key] = {
                "scheduled_date": sched.scheduled_date,
                "meal_type": sched.meal_type,
                "meal_id": sched.meal_id,
                "meal_name": meal_name,
                "food_format": food_format,
                "scheduled_datetime": sched.scheduled_datetime,
                "scheduled_count": 0,
                "collected_count": 0,
                "cancelled_count": 0,
                "missed_count": 0,
                "total_count": 0,
                "pending_preparation_count": 0,
                "daily_capacity": None,
                "capacity_utilization_pct": None,
                "pickup_point_name": pickup_name,
            }
            plan_meta[key] = {}
        plan_meta[key][plan_id] = (plan_vendor_id, plan_daily_cap)
        entry = grouped[key]
        entry["total_count"] += 1
        if sched.status == "scheduled":
            entry["scheduled_count"] += 1
            entry["pending_preparation_count"] += 1
        elif sched.status == "collected":
            entry["collected_count"] += 1
        elif sched.status == "cancelled":
            entry["cancelled_count"] += 1
        elif sched.status == "missed":
            entry["missed_count"] += 1
        if not entry["pickup_point_name"] and pickup_name:
            entry["pickup_point_name"] = pickup_name

    # Expose capacity only when the group maps unambiguously to a single vendor-owned plan
    for key, entry in grouped.items():
        plans_for_group = plan_meta[key]
        if len(plans_for_group) == 1:
            _, (p_vendor_id, p_cap) = next(iter(plans_for_group.items()))
            if p_vendor_id == current_vendor.id and p_cap is not None:
                entry["daily_capacity"] = p_cap
                entry["capacity_utilization_pct"] = round(
                    min(100.0, (entry["pending_preparation_count"] / p_cap) * 100),
                    2,
                )

    sorted_items = sorted(
        grouped.values(),
        key=lambda x: (x["scheduled_date"], x["scheduled_datetime"], x["meal_id"]),
    )
    sliced = sorted_items[skip : skip + limit]
    return [VendorMealDemandItemResponse(**item) for item in sliced]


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
