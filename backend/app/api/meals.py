from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_vendor
from app.database import get_db
from app.models.vendor import Vendor
from app.schemas.meal import MealCreateRequest, MealResponse, MealUpdateRequest
from app.services.meal_service import (
    create_meal,
    get_meal_by_id,
    list_meals,
    update_meal_for_vendor,
)

router = APIRouter(prefix="/meals", tags=["Meals"])


@router.post(
    "",
    response_model=MealResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_meal_endpoint(
    payload: MealCreateRequest,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return create_meal(db, current_vendor, payload)


@router.get("", response_model=list[MealResponse])
def list_meals_endpoint(
    vendor_id: int | None = None,
    meal_type: str | None = None,
    food_format: str | None = None,
    is_available: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return list_meals(
        db,
        vendor_id=vendor_id,
        meal_type=meal_type,
        food_format=food_format,
        is_available=is_available,
        skip=skip,
        limit=limit,
    )


@router.get("/{meal_id}", response_model=MealResponse)
def get_meal_endpoint(meal_id: int, db: Session = Depends(get_db)):
    return get_meal_by_id(db, meal_id)


@router.patch("/{meal_id}", response_model=MealResponse)
def update_meal_endpoint(
    meal_id: int,
    payload: MealUpdateRequest,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return update_meal_for_vendor(db, current_vendor, meal_id, payload)
