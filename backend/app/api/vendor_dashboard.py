from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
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
from app.models.subscription_payment import SubscriptionPayment
from app.models.vendor import Vendor
from app.schemas.dashboard import (
    VendorBusinessAnalyticsResponse,
    VendorCollectionMetrics,
    VendorCustomerInsightItem,
    VendorDashboardSummaryResponse,
    VendorDemandSlot,
    VendorMealDemandItemResponse,
    VendorMealPerformanceItem,
    VendorMealPlanOverview,
    VendorMealPlanPerformanceItem,
    VendorOperationalInsight,
    VendorOrderItemResponse,
    VendorPaymentMetrics,
    VendorSubscriptionMetrics,
    VendorSubscriptionTrendPoint,
)
from app.schemas.feedback import MealFeedbackResponse
from app.schemas.vendor_crm import (
    CustomerSegmentLiteral,
    CustomerSortByLiteral,
    VendorCustomerDetailResponse,
    VendorCustomerDirectoryResponse,
    VendorCustomerNoteCreateRequest,
    VendorCustomerNoteResponse,
    VendorCustomerNoteUpdateRequest,
)
from app.services.vendor_crm_service import (
    create_vendor_customer_note,
    get_vendor_customer_detail,
    list_vendor_customers,
    update_vendor_customer_note,
)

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


@router.get("/analytics", response_model=VendorBusinessAnalyticsResponse)
def get_vendor_business_analytics(
    from_date: date | None = None,
    to_date: date | None = None,
    customer_segment: str | None = Query(
        default=None,
        pattern="^(all|active|expiring_3d|expiring_7d|paused|pending_payment)$",
    ),
    customer_skip: int = Query(default=0, ge=0),
    customer_limit: int = Query(default=20, ge=1, le=100),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    if from_date is not None and to_date is not None and from_date > to_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from_date cannot be after to_date.",
        )

    today_ist = datetime.now(IST).date()

    def _in_period(dt: datetime | None) -> bool:
        if dt is None:
            return False
        local_date = dt.astimezone(IST).date() if dt.tzinfo else dt.date()
        if from_date is not None and local_date < from_date:
            return False
        if to_date is not None and local_date > to_date:
            return False
        return True

    def _date_in_period(d: date) -> bool:
        if from_date is not None and d < from_date:
            return False
        if to_date is not None and d > to_date:
            return False
        return True

    plans = list(
        db.scalars(
            select(MealPlan)
            .where(MealPlan.vendor_id == current_vendor.id)
            .order_by(MealPlan.id)
        ).all()
    )
    plan_by_id = {p.id: p for p in plans}

    subscriptions = list(
        db.scalars(
            select(Subscription)
            .where(Subscription.vendor_id == current_vendor.id)
            .order_by(Subscription.id.desc())
        ).all()
    )

    # Fetch any referenced historical plans not already in vendor's plans list
    missing_plan_ids = {
        s.meal_plan_id for s in subscriptions if s.meal_plan_id not in plan_by_id
    }
    if missing_plan_ids:
        for mp in db.scalars(
            select(MealPlan).where(MealPlan.id.in_(missing_plan_ids))
        ).all():
            plan_by_id[mp.id] = mp

    status_dist: dict[str, int] = {
        "active": 0,
        "paused": 0,
        "pending_payment": 0,
        "cancelled": 0,
        "expired": 0,
    }
    sub_payment_status_counts: dict[str, int] = {
        "paid": 0,
        "pending": 0,
        "failed": 0,
        "not_required": 0,
    }

    active_student_ids: set[int] = set()
    renewed_student_ids: set[int] = set()
    expiring_3d = 0
    expiring_7d = 0
    new_in_period = 0
    renewed_in_period = 0
    cancelled_in_period = 0
    trend_buckets: dict[date, dict[str, int]] = defaultdict(
        lambda: {"new": 0, "renewed": 0, "cancelled": 0}
    )

    plan_active_subs: dict[int, int] = defaultdict(int)
    plan_paused_subs: dict[int, int] = defaultdict(int)
    plan_hist_subs: dict[int, int] = defaultdict(int)
    plan_period_new: dict[int, int] = defaultdict(int)
    plan_period_renewed: dict[int, int] = defaultdict(int)
    subs_by_student: dict[int, list[Subscription]] = defaultdict(list)

    for sub in subscriptions:
        subs_by_student[sub.student_id].append(sub)
        plan_hist_subs[sub.meal_plan_id] += 1

        if sub.status in status_dist:
            status_dist[sub.status] += 1
        if sub.payment_status in sub_payment_status_counts:
            sub_payment_status_counts[sub.payment_status] += 1

        if sub.status == "active":
            active_student_ids.add(sub.student_id)
            plan_active_subs[sub.meal_plan_id] += 1
            days_left = (sub.end_date - today_ist).days
            if 0 <= days_left <= 3:
                expiring_3d += 1
            if 0 <= days_left <= 7:
                expiring_7d += 1
        elif sub.status == "paused":
            plan_paused_subs[sub.meal_plan_id] += 1

        if sub.renewed_from_subscription_id is not None:
            renewed_student_ids.add(sub.student_id)

        if _in_period(sub.created_at):
            created_d = (
                sub.created_at.astimezone(IST).date()
                if sub.created_at.tzinfo
                else sub.created_at.date()
            )
            if sub.renewed_from_subscription_id is not None:
                renewed_in_period += 1
                trend_buckets[created_d]["renewed"] += 1
                plan_period_renewed[sub.meal_plan_id] += 1
            else:
                new_in_period += 1
                trend_buckets[created_d]["new"] += 1
                plan_period_new[sub.meal_plan_id] += 1

        if sub.status == "cancelled" and _in_period(sub.cancelled_at):
            cancelled_in_period += 1
            if sub.cancelled_at is not None:
                canc_d = (
                    sub.cancelled_at.astimezone(IST).date()
                    if sub.cancelled_at.tzinfo
                    else sub.cancelled_at.date()
                )
                trend_buckets[canc_d]["cancelled"] += 1

    # Renewal share among period signups: renewed / (new + renewed) * 100.
    # Returns None when no new or renewed subscriptions occurred in the period.
    period_signups = new_in_period + renewed_in_period
    renewal_share_pct = (
        round((renewed_in_period / period_signups) * 100, 2)
        if period_signups > 0
        else None
    )

    daily_trends = [
        VendorSubscriptionTrendPoint(
            date=d,
            new_count=vals["new"],
            renewed_count=vals["renewed"],
            cancelled_count=vals["cancelled"],
        )
        for d, vals in sorted(trend_buckets.items())
    ]

    subscription_metrics = VendorSubscriptionMetrics(
        active_subscribers=len(active_student_ids),
        active_subscriptions=status_dist["active"],
        paused_subscriptions=status_dist["paused"],
        cancelled_subscriptions=status_dist["cancelled"],
        expired_subscriptions=status_dist["expired"],
        pending_payment_subscriptions=status_dist["pending_payment"],
        total_subscriptions=len(subscriptions),
        expiring_in_3_days=expiring_3d,
        expiring_in_7_days=expiring_7d,
        new_subscriptions_in_period=new_in_period,
        renewed_subscriptions_in_period=renewed_in_period,
        cancelled_in_period=cancelled_in_period,
        customers_who_renewed_count=len(renewed_student_ids),
        renewal_share_pct=renewal_share_pct,
        status_distribution=status_dist,
        daily_trends=daily_trends,
    )

    # Schedules joined with Subscription to avoid counting paused schedules as pending
    sched_rows = db.execute(
        select(MealSchedule, Subscription.meal_plan_id, Subscription.status)
        .join(Subscription, Subscription.id == MealSchedule.subscription_id)
        .where(MealSchedule.vendor_id == current_vendor.id)
    ).all()

    sched_in_period = 0
    collected_in_period = 0
    awaiting_collection = 0
    cancelled_meals_in_period = 0
    missed_in_period = 0
    today_awaiting = 0
    plan_scheduled_meals: dict[int, int] = defaultdict(int)
    plan_collected_meals: dict[int, int] = defaultdict(int)
    student_collected_counts: dict[int, int] = defaultdict(int)

    for sched, sub_plan_id, sub_status in sched_rows:
        if sched.status == "collected":
            student_collected_counts[sched.student_id] += 1
        if (
            sched.scheduled_date == today_ist
            and sched.status == "scheduled"
            and sub_status == "active"
        ):
            today_awaiting += 1

        if not _date_in_period(sched.scheduled_date):
            continue

        if sched.status == "scheduled" and sub_status == "active":
            sched_in_period += 1
            awaiting_collection += 1
            plan_scheduled_meals[sub_plan_id] += 1
        elif sched.status == "collected":
            collected_in_period += 1
            plan_collected_meals[sub_plan_id] += 1
        elif sched.status == "cancelled":
            cancelled_meals_in_period += 1
        elif sched.status == "missed":
            missed_in_period += 1

    completion_denom = collected_in_period + missed_in_period
    collection_completion_pct = (
        round((collected_in_period / completion_denom) * 100, 2)
        if completion_denom > 0
        else None
    )

    collection_metrics = VendorCollectionMetrics(
        scheduled_in_period=sched_in_period,
        collected_in_period=collected_in_period,
        awaiting_collection=awaiting_collection,
        cancelled_in_period=cancelled_meals_in_period,
        missed_in_period=missed_in_period,
        collection_completion_pct=collection_completion_pct,
    )

    published_plans = sum(1 for p in plans if p.is_published and p.is_active)
    unpublished_or_inactive = len(plans) - published_plans
    zero_active_plans = sum(1 for p in plans if plan_active_subs[p.id] == 0)

    plan_performance = [
        VendorMealPlanPerformanceItem(
            plan_id=p.id,
            plan_name=p.name,
            duration_type=p.duration_type,
            is_published=p.is_published,
            is_active=p.is_active,
            daily_capacity=p.daily_capacity,
            max_subscribers=p.max_subscribers,
            active_subscribers=plan_active_subs[p.id],
            paused_subscribers=plan_paused_subs[p.id],
            period_new_subscriptions=plan_period_new[p.id],
            period_renewed_subscriptions=plan_period_renewed[p.id],
            scheduled_meals=plan_scheduled_meals[p.id],
            collected_meals=plan_collected_meals[p.id],
        )
        for p in sorted(
            plans,
            key=lambda item: (-plan_active_subs[item.id], item.id),
        )
    ]

    meal_plan_metrics = VendorMealPlanOverview(
        total_plans=len(plans),
        published_plans=published_plans,
        unpublished_or_inactive_plans=unpublished_or_inactive,
        plans_with_zero_active_subscribers=zero_active_plans,
        plan_performance=plan_performance,
    )

    # Payment analytics from authoritative SubscriptionPayment rows only
    sub_ids = [s.id for s in subscriptions]
    payment_rows: list[SubscriptionPayment] = []
    if sub_ids:
        payment_rows = list(
            db.scalars(
                select(SubscriptionPayment).where(
                    SubscriptionPayment.subscription_id.in_(sub_ids)
                )
            ).all()
        )

    gross_collected = Decimal("0.00")
    refunded_total = Decimal("0.00")
    succeeded_count = 0
    pending_pay_count = 0
    failed_pay_count = 0
    refunded_pay_count = 0
    period_payment_count = 0
    currency = "INR"

    # Timestamp policy: SubscriptionPayment.created_at is non-null across all statuses
    # (succeeded, pending, failed, refunded), whereas paid_at is nullable. Use created_at
    # consistently in IST so period availability and status counts share one date basis.
    for pay in payment_rows:
        if not _in_period(pay.created_at):
            continue
        period_payment_count += 1
        currency = pay.currency or currency
        if pay.payment_status == "succeeded":
            gross_collected += pay.amount
            succeeded_count += 1
        elif pay.payment_status == "pending":
            pending_pay_count += 1
        elif pay.payment_status == "failed":
            failed_pay_count += 1
        elif pay.payment_status == "refunded":
            refunded_total += pay.amount
            refunded_pay_count += 1

    has_payment_records = period_payment_count > 0
    payment_metrics = VendorPaymentMetrics(
        has_payment_records=has_payment_records,
        currency=currency,
        gross_collected_amount=gross_collected,
        refunded_amount=refunded_total,
        succeeded_count=succeeded_count,
        pending_count=pending_pay_count,
        failed_count=failed_pay_count,
        refunded_count=refunded_pay_count,
        subscription_payment_status_counts=sub_payment_status_counts,
        unavailable_reason=(
            None
            if has_payment_records
            else "No subscription payment transactions are recorded in the selected period; subscription payment statuses are shown separately without fabricating revenue."
        ),
    )

    # Customer insights (batch load Student rows, no N+1)
    student_ids = list(subs_by_student.keys())
    student_by_id: dict[int, Student] = {}
    if student_ids:
        for st in db.scalars(
            select(Student).where(Student.id.in_(student_ids))
        ).all():
            student_by_id[st.id] = st

    customer_items: list[VendorCustomerInsightItem] = []
    for st_id, st_subs in subs_by_student.items():
        st = student_by_id.get(st_id)
        if st is None:
            continue
        active_subs = [s for s in st_subs if s.status == "active"]
        primary = (
            sorted(active_subs, key=lambda x: x.end_date)[0]
            if active_subs
            else st_subs[0]
        )
        days_until = (
            (primary.end_date - today_ist).days
            if primary.status in ("active", "paused")
            else None
        )
        seg_match = True
        if customer_segment == "active":
            seg_match = len(active_subs) > 0
        elif customer_segment == "expiring_3d":
            seg_match = any(
                0 <= (s.end_date - today_ist).days <= 3 for s in active_subs
            )
        elif customer_segment == "expiring_7d":
            seg_match = any(
                0 <= (s.end_date - today_ist).days <= 7 for s in active_subs
            )
        elif customer_segment == "paused":
            seg_match = any(s.status == "paused" for s in st_subs)
        elif customer_segment == "pending_payment":
            seg_match = any(s.status == "pending_payment" for s in st_subs)

        if not seg_match:
            continue

        mp = plan_by_id.get(primary.meal_plan_id)
        customer_items.append(
            VendorCustomerInsightItem(
                student_id=st.id,
                student_name=st.name,
                registration_number=st.registration_number,
                active_subscriptions_count=len(active_subs),
                latest_subscription_id=primary.id,
                current_plan_name=(
                    mp.name if mp is not None else f"Meal Plan #{primary.meal_plan_id}"
                ),
                subscription_status=primary.status,
                start_date=primary.start_date,
                end_date=primary.end_date,
                days_until_expiry=days_until,
                collected_count=student_collected_counts[st.id],
            )
        )

    customer_items.sort(
        key=lambda c: (
            0 if c.active_subscriptions_count > 0 else 1,
            c.days_until_expiry if c.days_until_expiry is not None else 99999,
            c.student_id,
        )
    )
    total_customers = len(customer_items)
    paged_customers = customer_items[customer_skip : customer_skip + customer_limit]

    # Deterministic, data-backed operational insights
    insights: list[VendorOperationalInsight] = []
    if expiring_3d > 0:
        insights.append(
            VendorOperationalInsight(
                code="expiring_soon",
                title="Subscriptions Expiring Within 3 Days",
                description=f"{expiring_3d} active subscription(s) end within the next 3 days.",
                severity="warning",
                metric_value=f"{expiring_3d} expiring",
                target_href="/vendor/orders",
            )
        )
    if today_awaiting > 0:
        insights.append(
            VendorOperationalInsight(
                code="today_pickups_pending",
                title="Today's Scheduled Pickups Awaiting QR Collection",
                description=f"{today_awaiting} active meal(s) scheduled for today are awaiting QR verification.",
                severity="info",
                metric_value=f"{today_awaiting} pending",
                target_href="/vendor/qr-scan",
            )
        )
    for p in plans:
        if (
            p.max_subscribers is not None
            and p.max_subscribers > 0
            and plan_active_subs[p.id] / p.max_subscribers >= 0.8
        ):
            insights.append(
                VendorOperationalInsight(
                    code=f"plan_capacity_{p.id}",
                    title=f"High Subscriber Utilization: {p.name}",
                    description=(
                        f"{plan_active_subs[p.id]} of {p.max_subscribers} subscriber slots are active."
                    ),
                    severity="warning",
                    metric_value=f"{plan_active_subs[p.id]}/{p.max_subscribers}",
                    target_href="/vendor/demand",
                )
            )
        if not p.is_published and plan_hist_subs[p.id] > 0:
            insights.append(
                VendorOperationalInsight(
                    code=f"unpublished_with_history_{p.id}",
                    title=f"Unpublished Plan Has Historical Subscribers: {p.name}",
                    description=(
                        f"Plan is unpublished but has {plan_hist_subs[p.id]} historical subscription(s); renewals are blocked while unpublished."
                    ),
                    severity="info",
                    metric_value=f"{plan_hist_subs[p.id]} subs",
                    target_href="/vendor/menu",
                )
            )
    if zero_active_plans > 0:
        insights.append(
            VendorOperationalInsight(
                code="plans_zero_subscribers",
                title="Meal Plans Without Active Subscribers",
                description=f"{zero_active_plans} of your {len(plans)} meal plan(s) currently have 0 active subscribers.",
                severity="info",
                metric_value=f"{zero_active_plans} plans",
                target_href="/vendor/menu",
            )
        )
    if (
        collection_completion_pct is not None
        and completion_denom >= 5
        and collection_completion_pct < 70.0
    ):
        insights.append(
            VendorOperationalInsight(
                code="low_collection_rate",
                title="Collection Completion Below 70%",
                description=(
                    f"Collection completion is {collection_completion_pct}% ({collected_in_period} collected vs {missed_in_period} missed)."
                ),
                severity="warning",
                metric_value=f"{collection_completion_pct}%",
                target_href="/vendor/collections",
            )
        )

    return VendorBusinessAnalyticsResponse(
        vendor_id=current_vendor.id,
        vendor_name=current_vendor.name,
        from_date=from_date,
        to_date=to_date,
        subscription_metrics=subscription_metrics,
        meal_plan_metrics=meal_plan_metrics,
        collection_metrics=collection_metrics,
        payment_metrics=payment_metrics,
        customers=paged_customers,
        total_customers=total_customers,
        operational_insights=insights,
    )


@router.get("/customers", response_model=VendorCustomerDirectoryResponse)
def get_vendor_customers_directory(
    search: str | None = Query(default=None, max_length=120),
    segment: CustomerSegmentLiteral = "all",
    status_filter: Literal[
        "active", "paused", "cancelled", "expired", "pending_payment"
    ] | None = Query(default=None, alias="status"),
    meal_plan_id: int | None = Query(default=None, ge=1),
    sort_by: CustomerSortByLiteral = "urgency",
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return list_vendor_customers(
        db,
        current_vendor.id,
        search=search,
        segment=segment,
        status_filter=status_filter,
        meal_plan_id=meal_plan_id,
        sort_by=sort_by,
        skip=skip,
        limit=limit,
    )


@router.get("/customers/{student_id}", response_model=VendorCustomerDetailResponse)
def get_vendor_customer_details(
    student_id: int,
    schedule_status: Literal["scheduled", "collected", "cancelled", "missed"] | None = None,
    schedule_skip: int = Query(default=0, ge=0),
    schedule_limit: int = Query(default=20, ge=1, le=100),
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return get_vendor_customer_detail(
        db,
        current_vendor.id,
        student_id,
        schedule_status=schedule_status,
        schedule_skip=schedule_skip,
        schedule_limit=schedule_limit,
    )


@router.post(
    "/customers/{student_id}/notes",
    response_model=VendorCustomerNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_vendor_customer_note(
    student_id: int,
    payload: VendorCustomerNoteCreateRequest,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return create_vendor_customer_note(
        db,
        current_vendor.id,
        student_id,
        payload,
    )


@router.patch(
    "/customers/{student_id}/notes/{note_id}",
    response_model=VendorCustomerNoteResponse,
)
def edit_vendor_customer_note(
    student_id: int,
    note_id: int,
    payload: VendorCustomerNoteUpdateRequest,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return update_vendor_customer_note(
        db,
        current_vendor.id,
        student_id,
        note_id,
        payload,
    )
