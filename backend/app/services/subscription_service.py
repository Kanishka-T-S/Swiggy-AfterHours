from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.models.collection_token import MealCollectionToken
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem, validate_weekdays_list
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.schemas.subscription import (
    MealScheduleResponse,
    SubscriptionCreateRequest,
    SubscriptionRenewRequest,
)

MEAL_SERVICE_TIMES: dict[str, time] = {
    "breakfast": time(8, 0),
    "lunch": time(12, 30),
    "snacks": time(16, 30),
    "dinner": time(19, 30),
}


def _select_meal_for_slot(
    db: Session,
    plan: MealPlan,
    subscription: Subscription,
    meal_type: str,
    food_format: str,
    target_date: date,
) -> Meal:
    weekday = target_date.weekday()

    base_stmt = (
        select(Meal)
        .join(MealPlanItem, MealPlanItem.meal_id == Meal.id)
        .join(Vendor, Vendor.id == Meal.vendor_id)
        .where(
            MealPlanItem.meal_plan_id == plan.id,
            MealPlanItem.meal_type == meal_type,
            Meal.is_available.is_(True),
            Vendor.is_active.is_(True),
            Meal.food_format == food_format,
        )
    )
    if plan.vendor_id is not None:
        base_stmt = base_stmt.where(Meal.vendor_id == plan.vendor_id)

    # 1. Prefer MealPlanItem matching the exact weekday
    exact_meals = list(
        db.scalars(
            base_stmt.where(MealPlanItem.day_of_week == weekday).order_by(Meal.id)
        ).all()
    )
    if exact_meals:
        return exact_meals[target_date.toordinal() % len(exact_meals)]

    # 2. Fallback to generic MealPlanItem (day_of_week IS NULL) in the same plan
    generic_meals = list(
        db.scalars(
            base_stmt.where(MealPlanItem.day_of_week.is_(None)).order_by(Meal.id)
        ).all()
    )
    if generic_meals:
        return generic_meals[target_date.toordinal() % len(generic_meals)]

    # 3. Vendor-owned plans must never fall back outside MealPlanItems
    if plan.vendor_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"No available {food_format} meal mapped to meal plan #{plan.id} "
                f"for meal_type '{meal_type}'."
            ),
        )

    # 4. Legacy plans (vendor_id IS NULL): if explicit MealPlanItems exist for this
    # slot, do not bypass them; only fall back to catalog_meals for unmapped legacy plans.
    has_slot_items = db.scalar(
        select(MealPlanItem.id)
        .where(
            MealPlanItem.meal_plan_id == plan.id,
            MealPlanItem.meal_type == meal_type,
        )
        .limit(1)
    )
    if has_slot_items is None:
        catalog_stmt = (
            select(Meal)
            .join(Vendor, Vendor.id == Meal.vendor_id)
            .where(
                Meal.meal_type == meal_type,
                Meal.food_format == food_format,
                Meal.is_available.is_(True),
                Vendor.is_active.is_(True),
            )
            .order_by(Meal.id)
        )
        if subscription.vendor_id is not None:
            catalog_stmt = catalog_stmt.where(Meal.vendor_id == subscription.vendor_id)
        catalog_meals = list(db.scalars(catalog_stmt).all())
        if catalog_meals:
            return catalog_meals[target_date.toordinal() % len(catalog_meals)]

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=(
            f"No available {food_format} meal found for meal_type '{meal_type}'. "
            "Add an eligible meal before scheduling."
        ),
    )


def _enforce_plan_subscriber_limit_locked(
    db: Session,
    plan: MealPlan,
    *,
    exclude_subscription_id: int | None = None,
) -> None:
    """Enforce MealPlan.max_subscribers while holding the MealPlan row lock."""
    if plan.max_subscribers is None:
        return
    stmt = (
        select(func.count(Subscription.id))
        .where(
            Subscription.meal_plan_id == plan.id,
            Subscription.status.in_(("active", "pending_payment")),
        )
    )
    if exclude_subscription_id is not None:
        stmt = stmt.where(Subscription.id != exclude_subscription_id)
    current_subscribers = int(db.scalar(stmt) or 0)
    if current_subscribers >= plan.max_subscribers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Meal plan '{plan.name}' has reached its maximum subscriber "
                f"limit ({plan.max_subscribers})."
            ),
        )


def _enforce_slot_daily_capacity_locked(
    db: Session,
    plan: MealPlan,
    target_date: date,
    meal_type: str,
) -> None:
    """Enforce MealPlan.daily_capacity per (plan, date, meal_type) while holding MealPlan lock."""
    if plan.daily_capacity is None:
        return
    used_capacity = int(
        db.scalar(
            select(func.count(MealSchedule.id))
            .join(Subscription, Subscription.id == MealSchedule.subscription_id)
            .where(
                Subscription.meal_plan_id == plan.id,
                MealSchedule.scheduled_date == target_date,
                MealSchedule.meal_type == meal_type,
                MealSchedule.status == "scheduled",
            )
        )
        or 0
    )
    if used_capacity >= plan.daily_capacity:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Daily capacity ({plan.daily_capacity}) reached for {meal_type} "
                f"on {target_date.isoformat()}."
            ),
        )


def generate_schedules_for_subscription(
    db: Session,
    subscription: Subscription,
    *,
    min_date: date | None = None,
    commit: bool = True,
) -> tuple[int, int]:
    """Idempotently generate weekday-aware meal schedules for an active subscription."""
    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == subscription.meal_plan_id)
        .with_for_update()
    )
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated meal plan not found.",
        )

    locked_sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == subscription.id)
        .with_for_update()
    )
    if locked_sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if locked_sub.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Schedules can only be generated for active subscriptions.",
        )

    if plan.vendor_id is not None and locked_sub.vendor_id not in (
        None,
        plan.vendor_id,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription vendor does not match meal plan vendor.",
        )

    existing_keys = set(
        db.execute(
            select(MealSchedule.scheduled_date, MealSchedule.meal_type).where(
                MealSchedule.subscription_id == locked_sub.id
            )
        ).all()
    )

    eligible_weekdays = set(locked_sub.selected_weekdays) & set(plan.available_weekdays)
    total_days = (locked_sub.end_date - locked_sub.start_date).days + 1
    eligible_dates = [
        locked_sub.start_date + timedelta(days=offset)
        for offset in range(total_days)
        if (locked_sub.start_date + timedelta(days=offset)).weekday()
        in eligible_weekdays
    ]

    total_slots = max(1, len(eligible_dates) * len(locked_sub.selected_meal_types))
    unit_price = (locked_sub.total_price / Decimal(total_slots)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    created_count = 0
    for current_date in eligible_dates:
        if min_date is not None and current_date < min_date:
            continue
        for meal_type in locked_sub.selected_meal_types:
            if (current_date, meal_type) in existing_keys:
                continue

            _enforce_slot_daily_capacity_locked(db, plan, current_date, meal_type)

            meal = _select_meal_for_slot(
                db=db,
                plan=plan,
                subscription=locked_sub,
                meal_type=meal_type,
                food_format=locked_sub.preferred_food_format,
                target_date=current_date,
            )
            service_time = MEAL_SERVICE_TIMES[meal_type]
            scheduled_dt = datetime.combine(current_date, service_time, tzinfo=IST)
            cutoff_dt = scheduled_dt - timedelta(hours=plan.cutoff_hours_before_meal)

            schedule = MealSchedule(
                subscription_id=locked_sub.id,
                student_id=locked_sub.student_id,
                meal_id=meal.id,
                vendor_id=meal.vendor_id,
                scheduled_date=current_date,
                meal_type=meal_type,
                scheduled_datetime=scheduled_dt,
                cutoff_datetime=cutoff_dt,
                unit_price=unit_price,
                status="scheduled",
            )
            db.add(schedule)
            existing_keys.add((current_date, meal_type))
            created_count += 1

    if commit:
        db.commit()
    else:
        db.flush()
    total_schedules = len(existing_keys)
    return created_count, total_schedules


def _resolve_plan_vendor_id(db: Session, plan: MealPlan) -> int | None:
    if plan.vendor_id is not None:
        vendor = db.get(Vendor, plan.vendor_id)
        if vendor is None or not vendor.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The meal plan's vendor is currently inactive.",
            )
        return plan.vendor_id

    # Legacy plan (vendor_id IS NULL): derive only if all mapped items share 1 vendor.
    distinct_vendors = list(
        db.scalars(
            select(Meal.vendor_id)
            .join(MealPlanItem, MealPlanItem.meal_id == Meal.id)
            .where(MealPlanItem.meal_plan_id == plan.id)
            .distinct()
        ).all()
    )
    if len(distinct_vendors) == 1:
        return distinct_vendors[0]
    return None


def create_subscription(
    db: Session, student: Student, payload: SubscriptionCreateRequest
) -> Subscription:
    # Lock MealPlan first (canonical order: MealPlan -> Student -> Subscription -> MealSchedule)
    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == payload.meal_plan_id)
        .with_for_update()
    )
    if plan is None or not plan.is_active or not plan.is_published:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active meal plan not found.",
        )

    if not set(payload.selected_meal_types).issubset(set(plan.included_meal_types)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected meal types must be included in the chosen meal plan.",
        )

    if payload.preferred_food_format not in plan.allowed_food_formats:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Preferred food format is not supported by this meal plan.",
        )

    selected_weekdays = (
        list(plan.available_weekdays)
        if payload.selected_weekdays is None
        else validate_weekdays_list(payload.selected_weekdays)
    )
    if not set(selected_weekdays).issubset(set(plan.available_weekdays)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected weekdays must be included in the meal plan's available weekdays.",
        )

    if plan.valid_from is not None and payload.start_date < plan.valid_from:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription start date is before the meal plan's valid_from date.",
        )
    if plan.valid_until is not None and payload.start_date > plan.valid_until:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription start date is after the meal plan's valid_until date.",
        )

    derived_vendor_id = _resolve_plan_vendor_id(db, plan)
    end_date = payload.start_date + timedelta(days=plan.duration_days - 1)

    # Lock the student's row to serialize concurrent subscription requests for the same student.
    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )

    _enforce_plan_subscriber_limit_locked(db, plan)

    overlapping = db.scalar(
        select(Subscription).where(
            Subscription.student_id == student.id,
            Subscription.status == "active",
            Subscription.start_date <= end_date,
            Subscription.end_date >= payload.start_date,
        )
    )
    if overlapping is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"You already have an active subscription (#{overlapping.id}) "
                f"overlapping {overlapping.start_date.isoformat()} to "
                f"{overlapping.end_date.isoformat()}."
            ),
        )

    ratio = Decimal(len(payload.selected_meal_types)) / Decimal(
        len(plan.included_meal_types)
    )
    total_price = (plan.price * ratio).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    new_status = "pending_payment" if payload.require_payment else "active"
    new_payment_status = "pending" if payload.require_payment else "not_required"

    subscription = Subscription(
        student_id=student.id,
        vendor_id=derived_vendor_id,
        meal_plan_id=plan.id,
        selected_meal_types=payload.selected_meal_types,
        selected_weekdays=selected_weekdays,
        preferred_food_format=payload.preferred_food_format,
        start_date=payload.start_date,
        end_date=end_date,
        total_price=total_price,
        payment_status=new_payment_status,
        status=new_status,
    )
    if payload.require_payment:
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
        return subscription

    try:
        db.add(subscription)
        db.flush()
        generate_schedules_for_subscription(db, subscription)
    except Exception:
        db.rollback()
        raise
    db.refresh(subscription)
    return subscription


def list_student_subscriptions(
    db: Session, student_id: int, skip: int = 0, limit: int = 50
) -> list[Subscription]:
    stmt = (
        select(Subscription)
        .where(Subscription.student_id == student_id)
        .order_by(Subscription.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def list_student_schedules(
    db: Session,
    student_id: int,
    status_filter: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    subscription_id: int | None = None,
    sort_order: str = "asc",
    skip: int = 0,
    limit: int = 100,
) -> list[MealScheduleResponse]:
    if from_date is not None and to_date is not None and from_date > to_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from_date cannot be after to_date.",
        )

    stmt = (
        select(
            MealSchedule,
            Meal.name,
            Meal.food_format,
            Vendor.name,
            Subscription.meal_plan_id,
            MealPlan.name,
            Subscription.status,
        )
        .join(Subscription, Subscription.id == MealSchedule.subscription_id)
        .outerjoin(Meal, Meal.id == MealSchedule.meal_id)
        .outerjoin(Vendor, Vendor.id == MealSchedule.vendor_id)
        .outerjoin(MealPlan, MealPlan.id == Subscription.meal_plan_id)
        .where(MealSchedule.student_id == student_id)
    )
    if subscription_id is not None:
        stmt = stmt.where(MealSchedule.subscription_id == subscription_id)
    if status_filter is not None:
        stmt = stmt.where(MealSchedule.status == status_filter)
    if from_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date <= to_date)

    if sort_order == "desc":
        order_clauses = (
            MealSchedule.scheduled_date.desc(),
            MealSchedule.scheduled_datetime.desc(),
            MealSchedule.id.desc(),
        )
    else:
        order_clauses = (
            MealSchedule.scheduled_date.asc(),
            MealSchedule.scheduled_datetime.asc(),
            MealSchedule.id.asc(),
        )

    rows = db.execute(stmt.order_by(*order_clauses).offset(skip).limit(limit)).all()
    return [
        MealScheduleResponse(
            id=sched.id,
            subscription_id=sched.subscription_id,
            student_id=sched.student_id,
            meal_id=sched.meal_id,
            vendor_id=sched.vendor_id,
            scheduled_date=sched.scheduled_date,
            meal_type=sched.meal_type,
            scheduled_datetime=sched.scheduled_datetime,
            cutoff_datetime=sched.cutoff_datetime,
            unit_price=sched.unit_price,
            status=sched.status,
            meal_name=meal_name,
            food_format=food_format,
            vendor_name=vendor_name,
            meal_plan_id=meal_plan_id,
            meal_plan_name=meal_plan_name,
            subscription_status=sub_status,
            created_at=sched.created_at,
            updated_at=sched.updated_at,
        )
        for (
            sched,
            meal_name,
            food_format,
            vendor_name,
            meal_plan_id,
            meal_plan_name,
            sub_status,
        ) in rows
    ]


def pause_subscription(
    db: Session, student: Student, subscription_id: int
) -> Subscription:
    """Pause an active subscription without extending end_date or deleting schedules."""
    sub_preview = db.get(Subscription, subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub_preview.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )

    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == subscription_id)
        .with_for_update()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )
    if sub.status == "paused":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Subscription is already paused.",
        )
    if sub.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only active subscriptions can be paused (current status: '{sub.status}').",
        )

    now_ist = datetime.now(IST)
    if sub.end_date < now_ist.date():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot pause an already expired subscription.",
        )

    sub.status = "paused"
    sub.paused_at = now_ist
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


def resume_subscription_locked(
    db: Session,
    sub: Subscription,
    plan: MealPlan | None,
    *,
    commit: bool = True,
) -> Subscription:
    """Shared resume logic while holding MealPlan -> Student -> Subscription locks."""
    now_ist = datetime.now(IST)
    today_ist = now_ist.date()
    if sub.end_date < today_ist:
        sub.status = "expired"
        sub.expired_at = now_ist
        sub.paused_at = None
        db.add(sub)
        uncollected_ids = list(
            db.scalars(
                select(MealSchedule.id).where(
                    MealSchedule.subscription_id == sub.id,
                    MealSchedule.status == "scheduled",
                )
            ).all()
        )
        if uncollected_ids:
            unused_tokens = list(
                db.scalars(
                    select(MealCollectionToken)
                    .where(
                        MealCollectionToken.meal_schedule_id.in_(uncollected_ids),
                        MealCollectionToken.is_used.is_(False),
                    )
                    .with_for_update()
                ).all()
            )
            expired_at = now_ist - timedelta(seconds=1)
            for tok in unused_tokens:
                if tok.expires_at > expired_at:
                    tok.expires_at = expired_at
                    db.add(tok)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription end date has passed; subscription has been marked expired.",
        )

    overlapping = db.scalar(
        select(Subscription).where(
            Subscription.student_id == sub.student_id,
            Subscription.id != sub.id,
            Subscription.status == "active",
            Subscription.start_date <= sub.end_date,
            Subscription.end_date >= sub.start_date,
        )
    )
    if overlapping is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Cannot resume subscription #{sub.id}: overlaps with active "
                f"subscription #{overlapping.id} "
                f"({overlapping.start_date.isoformat()} to {overlapping.end_date.isoformat()})."
            ),
        )

    if plan is not None:
        _enforce_plan_subscriber_limit_locked(
            db, plan, exclude_subscription_id=sub.id
        )

    # Mark any uncollected schedules whose collection window already passed during pause
    # as cancelled so they cannot become collectible after resume.
    past_schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(
                MealSchedule.subscription_id == sub.id,
                MealSchedule.status == "scheduled",
                MealSchedule.scheduled_date < today_ist,
            )
            .with_for_update()
        ).all()
    )
    if past_schedules:
        past_ids = [s.id for s in past_schedules]
        for s_row in past_schedules:
            s_row.status = "cancelled"
            db.add(s_row)
        unused_past_tokens = list(
            db.scalars(
                select(MealCollectionToken)
                .where(
                    MealCollectionToken.meal_schedule_id.in_(past_ids),
                    MealCollectionToken.is_used.is_(False),
                )
                .with_for_update()
            ).all()
        )
        expired_at = now_ist - timedelta(seconds=1)
        for tok in unused_past_tokens:
            if tok.expires_at > expired_at:
                tok.expires_at = expired_at
                db.add(tok)

    sub.status = "active"
    sub.paused_at = None
    db.add(sub)
    db.flush()

    generate_schedules_for_subscription(db, sub, min_date=today_ist, commit=commit)
    if commit:
        db.refresh(sub)
    return sub


def resume_subscription(
    db: Session, student: Student, subscription_id: int
) -> Subscription:
    """Resume a paused subscription, cancelling any past pause-period schedules."""
    sub_preview = db.get(Subscription, subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub_preview.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )

    # Canonical order: MealPlan -> Student -> Subscription -> MealSchedule -> MealCollectionToken
    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == sub_preview.meal_plan_id)
        .with_for_update()
    )
    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == subscription_id)
        .with_for_update()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )
    if sub.status != "paused":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only paused subscriptions can be resumed (current status: '{sub.status}').",
        )

    return resume_subscription_locked(db, sub, plan, commit=True)


def cancel_subscription(
    db: Session, student: Student, subscription_id: int
) -> Subscription:
    """Cancel an active, paused, or pending-payment subscription and invalidate future tokens."""
    sub_preview = db.get(Subscription, subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub_preview.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )

    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == subscription_id)
        .with_for_update()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )
    if sub.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Subscription is already cancelled.",
        )
    if sub.status not in ("active", "paused", "pending_payment"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel subscription with status '{sub.status}'.",
        )

    now_ist = datetime.now(IST)
    today_ist = now_ist.date()

    sub.status = "cancelled"
    sub.cancelled_at = now_ist
    sub.paused_at = None
    db.add(sub)

    future_schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(
                MealSchedule.subscription_id == sub.id,
                MealSchedule.status == "scheduled",
                MealSchedule.scheduled_date >= today_ist,
            )
            .with_for_update()
        ).all()
    )
    future_ids = [s.id for s in future_schedules]
    for s_row in future_schedules:
        s_row.status = "cancelled"
        db.add(s_row)

    if future_ids:
        unused_tokens = list(
            db.scalars(
                select(MealCollectionToken)
                .where(
                    MealCollectionToken.meal_schedule_id.in_(future_ids),
                    MealCollectionToken.is_used.is_(False),
                )
                .with_for_update()
            ).all()
        )
        expired_at = now_ist - timedelta(seconds=1)
        for tok in unused_tokens:
            if tok.expires_at > expired_at:
                tok.expires_at = expired_at
                db.add(tok)

    db.commit()
    db.refresh(sub)
    return sub


def expire_overdue_subscriptions(
    db: Session, as_of_date: date | None = None
) -> int:
    """Safely expire active or paused subscriptions whose end_date has passed."""
    now_ist = datetime.now(IST)
    cutoff_date = as_of_date or now_ist.date()

    overdue_subs = list(
        db.scalars(
            select(Subscription)
            .where(
                Subscription.status.in_(("active", "paused")),
                Subscription.end_date < cutoff_date,
            )
            .with_for_update(skip_locked=True)
        ).all()
    )
    if not overdue_subs:
        return 0

    sub_ids = [sub.id for sub in overdue_subs]
    for sub in overdue_subs:
        sub.status = "expired"
        sub.expired_at = now_ist
        sub.paused_at = None
        db.add(sub)

    uncollected_sched_ids = list(
        db.scalars(
            select(MealSchedule.id).where(
                MealSchedule.subscription_id.in_(sub_ids),
                MealSchedule.status == "scheduled",
            )
        ).all()
    )
    if uncollected_sched_ids:
        unused_tokens = list(
            db.scalars(
                select(MealCollectionToken)
                .where(
                    MealCollectionToken.meal_schedule_id.in_(uncollected_sched_ids),
                    MealCollectionToken.is_used.is_(False),
                )
                .with_for_update(skip_locked=True)
            ).all()
        )
        expired_at = now_ist - timedelta(seconds=1)
        for tok in unused_tokens:
            if tok.expires_at > expired_at:
                tok.expires_at = expired_at
                db.add(tok)

    db.commit()
    return len(overdue_subs)


def renew_subscription(
    db: Session,
    student: Student,
    subscription_id: int,
    payload: SubscriptionRenewRequest | None = None,
) -> Subscription:
    """Create a new subscription linked to an eligible previous subscription."""
    prev_sub = db.get(Subscription, subscription_id)
    if prev_sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if prev_sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only renew your own subscriptions.",
        )
    if prev_sub.status == "pending_payment":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot renew a subscription that is still pending payment.",
        )

    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == prev_sub.meal_plan_id)
        .with_for_update()
    )
    if plan is None or not plan.is_active or not plan.is_published:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The associated meal plan is no longer active or published.",
        )

    req = payload or SubscriptionRenewRequest()
    today_ist = datetime.now(IST).date()
    start_date = req.start_date or max(
        today_ist, prev_sub.end_date + timedelta(days=1)
    )
    selected_meal_types = (
        req.selected_meal_types
        if req.selected_meal_types is not None
        else list(prev_sub.selected_meal_types)
    )
    selected_weekdays = (
        req.selected_weekdays
        if req.selected_weekdays is not None
        else list(prev_sub.selected_weekdays)
    )
    preferred_food_format = (
        req.preferred_food_format
        if req.preferred_food_format is not None
        else prev_sub.preferred_food_format
    )

    if not set(selected_meal_types).issubset(set(plan.included_meal_types)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected meal types must be included in the chosen meal plan.",
        )
    if preferred_food_format not in plan.allowed_food_formats:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Preferred food format is not supported by this meal plan.",
        )
    if not set(selected_weekdays).issubset(set(plan.available_weekdays)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected weekdays must be included in the meal plan's available weekdays.",
        )
    if plan.valid_from is not None and start_date < plan.valid_from:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Renewal start date is before the meal plan's valid_from date.",
        )
    if plan.valid_until is not None and start_date > plan.valid_until:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Renewal start date is after the meal plan's valid_until date.",
        )

    derived_vendor_id = _resolve_plan_vendor_id(db, plan)
    end_date = start_date + timedelta(days=plan.duration_days - 1)

    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )

    _enforce_plan_subscriber_limit_locked(db, plan)

    overlapping = db.scalar(
        select(Subscription).where(
            Subscription.student_id == student.id,
            Subscription.status == "active",
            Subscription.start_date <= end_date,
            Subscription.end_date >= start_date,
        )
    )
    if overlapping is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Cannot renew: overlaps with active subscription #{overlapping.id} "
                f"({overlapping.start_date.isoformat()} to {overlapping.end_date.isoformat()})."
            ),
        )

    ratio = Decimal(len(selected_meal_types)) / Decimal(
        len(plan.included_meal_types)
    )
    total_price = (plan.price * ratio).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    new_status = "pending_payment" if req.require_payment else "active"
    new_payment_status = "pending" if req.require_payment else "not_required"

    renewed = Subscription(
        student_id=student.id,
        vendor_id=derived_vendor_id,
        meal_plan_id=plan.id,
        renewed_from_subscription_id=prev_sub.id,
        selected_meal_types=selected_meal_types,
        selected_weekdays=selected_weekdays,
        preferred_food_format=preferred_food_format,
        start_date=start_date,
        end_date=end_date,
        total_price=total_price,
        payment_status=new_payment_status,
        status=new_status,
    )
    if req.require_payment:
        db.add(renewed)
        db.commit()
        db.refresh(renewed)
        return renewed

    try:
        db.add(renewed)
        db.flush()
        generate_schedules_for_subscription(db, renewed)
    except Exception:
        db.rollback()
        raise
    db.refresh(renewed)
    return renewed
