from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.schemas.subscription import SubscriptionCreateRequest

MEAL_SERVICE_TIMES: dict[str, time] = {
    "breakfast": time(8, 0),
    "lunch": time(12, 30),
    "snacks": time(16, 30),
    "dinner": time(19, 30),
}


def _select_meal_for_slot(
    db: Session,
    plan_id: int,
    meal_type: str,
    food_format: str,
    target_date: date,
) -> Meal:
    weekday = target_date.weekday()

    # 1. Check plan-specific items matching exact day_of_week or general rotation (NULL)
    plan_meals = list(
        db.scalars(
            select(Meal)
            .join(MealPlanItem, MealPlanItem.meal_id == Meal.id)
            .join(Vendor, Vendor.id == Meal.vendor_id)
            .where(
                MealPlanItem.meal_plan_id == plan_id,
                MealPlanItem.meal_type == meal_type,
                Meal.is_available.is_(True),
                Vendor.is_active.is_(True),
                Meal.food_format == food_format,
                (MealPlanItem.day_of_week == weekday)
                | (MealPlanItem.day_of_week.is_(None)),
            )
            .order_by(MealPlanItem.day_of_week.desc().nulls_last(), Meal.id)
        ).all()
    )
    if plan_meals:
        return plan_meals[target_date.toordinal() % len(plan_meals)]

    # 2. Fallback to any active vendor's available meal matching meal_type & food_format
    catalog_meals = list(
        db.scalars(
            select(Meal)
            .join(Vendor, Vendor.id == Meal.vendor_id)
            .where(
                Meal.meal_type == meal_type,
                Meal.food_format == food_format,
                Meal.is_available.is_(True),
                Vendor.is_active.is_(True),
            )
            .order_by(Meal.id)
        ).all()
    )
    if catalog_meals:
        return catalog_meals[target_date.toordinal() % len(catalog_meals)]

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=(
            f"No available {food_format} meal found for meal_type '{meal_type}'. "
            "Add an eligible meal before scheduling."
        ),
    )


def generate_schedules_for_subscription(
    db: Session, subscription: Subscription
) -> tuple[int, int]:
    """Idempotently generate meal schedules for an active subscription."""
    if subscription.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Schedules can only be generated for active subscriptions.",
        )

    plan = db.get(MealPlan, subscription.meal_plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated meal plan not found.",
        )

    existing_keys = set(
        db.execute(
            select(MealSchedule.scheduled_date, MealSchedule.meal_type).where(
                MealSchedule.subscription_id == subscription.id
            )
        ).all()
    )

    total_days = (subscription.end_date - subscription.start_date).days + 1
    total_slots = max(1, total_days * len(subscription.selected_meal_types))
    unit_price = (subscription.total_price / Decimal(total_slots)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    created_count = 0
    for day_offset in range(total_days):
        current_date = subscription.start_date + timedelta(days=day_offset)
        for meal_type in subscription.selected_meal_types:
            if (current_date, meal_type) in existing_keys:
                continue

            meal = _select_meal_for_slot(
                db=db,
                plan_id=plan.id,
                meal_type=meal_type,
                food_format=subscription.preferred_food_format,
                target_date=current_date,
            )
            service_time = MEAL_SERVICE_TIMES[meal_type]
            scheduled_dt = datetime.combine(current_date, service_time, tzinfo=IST)
            cutoff_dt = scheduled_dt - timedelta(hours=plan.cutoff_hours_before_meal)

            schedule = MealSchedule(
                subscription_id=subscription.id,
                student_id=subscription.student_id,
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

    db.commit()
    total_schedules = len(existing_keys)
    return created_count, total_schedules


def create_subscription(
    db: Session, student: Student, payload: SubscriptionCreateRequest
) -> Subscription:
    plan = db.get(MealPlan, payload.meal_plan_id)
    if plan is None or not plan.is_active:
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

    end_date = payload.start_date + timedelta(days=plan.duration_days - 1)

    # Lock the student's row to serialize concurrent subscription requests for the same student.
    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )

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

    subscription = Subscription(
        student_id=student.id,
        meal_plan_id=plan.id,
        selected_meal_types=payload.selected_meal_types,
        preferred_food_format=payload.preferred_food_format,
        start_date=payload.start_date,
        end_date=end_date,
        total_price=total_price,
        status="active",
    )
    db.add(subscription)
    db.flush()

    generate_schedules_for_subscription(db, subscription)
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
    skip: int = 0,
    limit: int = 100,
) -> list[MealSchedule]:
    stmt = select(MealSchedule).where(MealSchedule.student_id == student_id)
    if status_filter is not None:
        stmt = stmt.where(MealSchedule.status == status_filter)
    if from_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(MealSchedule.scheduled_date <= to_date)
    stmt = (
        stmt.order_by(MealSchedule.scheduled_date, MealSchedule.scheduled_datetime)
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
