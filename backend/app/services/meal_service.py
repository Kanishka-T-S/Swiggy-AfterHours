from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.meal import Meal
from app.models.vendor import Vendor
from app.schemas.meal import MealCreateRequest, MealUpdateRequest


def create_meal(db: Session, vendor: Vendor, payload: MealCreateRequest) -> Meal:
    existing = db.scalar(
        select(Meal).where(
            Meal.vendor_id == vendor.id,
            Meal.name == payload.name,
            Meal.meal_type == payload.meal_type,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This vendor already has a meal with the same name and meal type.",
        )

    meal = Meal(
        vendor_id=vendor.id,
        name=payload.name,
        description=payload.description,
        meal_type=payload.meal_type,
        food_format=payload.food_format,
        price=payload.price,
        calories=payload.calories,
        protein_grams=payload.protein_grams,
        is_available=payload.is_available,
    )
    db.add(meal)
    db.commit()
    db.refresh(meal)
    return meal


def list_meals(
    db: Session,
    vendor_id: int | None = None,
    meal_type: str | None = None,
    food_format: str | None = None,
    is_available: bool | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[Meal]:
    stmt = select(Meal)
    if vendor_id is not None:
        stmt = stmt.where(Meal.vendor_id == vendor_id)
    if meal_type is not None:
        stmt = stmt.where(Meal.meal_type == meal_type)
    if food_format is not None:
        stmt = stmt.where(Meal.food_format == food_format)
    if is_available is not None:
        stmt = stmt.where(Meal.is_available == is_available)
    stmt = stmt.order_by(Meal.id).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def get_meal_by_id(db: Session, meal_id: int) -> Meal:
    meal = db.get(Meal, meal_id)
    if meal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal not found.",
        )
    return meal


def update_meal_for_vendor(
    db: Session, vendor: Vendor, meal_id: int, payload: MealUpdateRequest
) -> Meal:
    meal = get_meal_by_id(db, meal_id)
    if meal.vendor_id != vendor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only modify meals belonging to your own vendor account.",
        )

    for field in (
        "name",
        "description",
        "meal_type",
        "food_format",
        "price",
        "calories",
        "protein_grams",
        "is_available",
    ):
        value = getattr(payload, field)
        if value is not None:
            setattr(meal, field, value.strip() if isinstance(value, str) else value)

    db.add(meal)
    db.commit()
    db.refresh(meal)
    return meal
