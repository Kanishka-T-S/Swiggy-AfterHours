from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.schemas.meal_plan import MealPlanCreateRequest, MealPlanItemCreateRequest


def create_meal_plan(db: Session, payload: MealPlanCreateRequest) -> MealPlan:
    existing = db.scalar(select(MealPlan).where(MealPlan.name == payload.name))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A meal plan with this name already exists.",
        )

    plan = MealPlan(
        name=payload.name,
        description=payload.description,
        duration_type=payload.duration_type,
        duration_days=payload.duration_days,
        included_meal_types=payload.included_meal_types,
        allowed_food_formats=payload.allowed_food_formats,
        available_weekdays=payload.available_weekdays,
        daily_capacity=payload.daily_capacity,
        max_subscribers=payload.max_subscribers,
        price=payload.price,
        absence_credit_percentage=payload.absence_credit_percentage,
        cutoff_hours_before_meal=payload.cutoff_hours_before_meal,
        is_published=payload.is_published,
        valid_from=payload.valid_from,
        valid_until=payload.valid_until,
        is_active=payload.is_active,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def list_meal_plans(
    db: Session,
    is_active: bool | None = None,
    duration_type: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[MealPlan]:
    stmt = select(MealPlan)
    if is_active is not None:
        stmt = stmt.where(MealPlan.is_active == is_active)
    if duration_type is not None:
        stmt = stmt.where(MealPlan.duration_type == duration_type)
    stmt = stmt.order_by(MealPlan.id).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def get_meal_plan_by_id(db: Session, plan_id: int) -> MealPlan:
    plan = db.get(MealPlan, plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal plan not found.",
        )
    return plan


def add_meal_plan_item(
    db: Session, plan_id: int, payload: MealPlanItemCreateRequest
) -> MealPlanItem:
    plan = get_meal_plan_by_id(db, plan_id)
    if payload.meal_type not in plan.included_meal_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Meal type is not included in this meal plan.",
        )
    meal = db.get(Meal, payload.meal_id)
    if meal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal not found.",
        )
    if plan.vendor_id is not None and meal.vendor_id != plan.vendor_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Meal must belong to the same vendor as the meal plan.",
        )

    existing = db.scalar(
        select(MealPlanItem).where(
            MealPlanItem.meal_plan_id == plan.id,
            MealPlanItem.meal_id == payload.meal_id,
            MealPlanItem.meal_type == payload.meal_type,
            MealPlanItem.day_of_week == payload.day_of_week,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This meal option is already assigned to this plan slot.",
        )

    item = MealPlanItem(
        meal_plan_id=plan.id,
        meal_id=payload.meal_id,
        meal_type=payload.meal_type,
        day_of_week=payload.day_of_week,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item
