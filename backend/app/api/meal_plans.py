from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import TokenPrincipal, get_current_admin, get_optional_principal
from app.database import get_db
from app.models.admin_user import AdminUser
from app.schemas.meal_plan import (
    MealPlanCreateRequest,
    MealPlanItemCreateRequest,
    MealPlanItemResponse,
    MealPlanResponse,
)
from app.services.meal_plan_service import (
    add_meal_plan_item,
    create_meal_plan,
    get_meal_plan_by_id,
    list_meal_plans,
)

router = APIRouter(prefix="/meal-plans", tags=["Meal Plans"])


@router.post(
    "",
    response_model=MealPlanResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_meal_plan_endpoint(
    payload: MealPlanCreateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return create_meal_plan(db, payload)


@router.post(
    "/{plan_id}/items",
    response_model=MealPlanItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_meal_plan_item_endpoint(
    plan_id: int,
    payload: MealPlanItemCreateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return add_meal_plan_item(db, plan_id, payload)


@router.get("", response_model=list[MealPlanResponse])
def list_meal_plans_endpoint(
    is_active: bool | None = None,
    duration_type: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    principal: TokenPrincipal | None = Depends(get_optional_principal),
    db: Session = Depends(get_db),
):
    return list_meal_plans(
        db,
        is_active=is_active,
        duration_type=duration_type,
        skip=skip,
        limit=limit,
        principal=principal,
    )


@router.get("/{plan_id}", response_model=MealPlanResponse)
def get_meal_plan_endpoint(
    plan_id: int,
    principal: TokenPrincipal | None = Depends(get_optional_principal),
    db: Session = Depends(get_db),
):
    return get_meal_plan_by_id(db, plan_id, principal=principal)
