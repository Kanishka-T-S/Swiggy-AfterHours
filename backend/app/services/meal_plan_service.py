from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.deps import TokenPrincipal
from app.models.admin_user import AdminUser
from app.models.meal import Meal
from app.models.meal_plan import MealPlan, MealPlanItem
from app.models.vendor import Vendor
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


def _resolve_plan_viewer_scope(
    db: Session, principal: TokenPrincipal | None
) -> tuple[bool, int | None]:
    """Return (is_admin, authenticated_vendor_id) after verifying active DB records."""
    if principal is None:
        return False, None
    if principal.role == "admin":
        admin = db.get(AdminUser, principal.user_id)
        if admin is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Administrator account not found.",
            )
        if not admin.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator account is inactive.",
            )
        return True, None
    if principal.role == "vendor":
        vendor = db.get(Vendor, principal.user_id)
        if vendor is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Vendor account not found.",
            )
        if not vendor.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Vendor account is inactive.",
            )
        return False, vendor.id
    return False, None


def list_meal_plans(
    db: Session,
    is_active: bool | None = None,
    duration_type: str | None = None,
    skip: int = 0,
    limit: int = 50,
    principal: TokenPrincipal | None = None,
) -> list[MealPlan]:
    is_admin, vendor_id = _resolve_plan_viewer_scope(db, principal)

    stmt = select(MealPlan)
    if is_admin:
        if is_active is not None:
            stmt = stmt.where(MealPlan.is_active == is_active)
    elif vendor_id is not None:
        public_clause = and_(
            MealPlan.is_active.is_(True),
            MealPlan.is_published.is_(True),
        )
        stmt = stmt.where(or_(public_clause, MealPlan.vendor_id == vendor_id))
        if is_active is not None:
            stmt = stmt.where(MealPlan.is_active == is_active)
    else:
        stmt = stmt.where(
            MealPlan.is_active.is_(True),
            MealPlan.is_published.is_(True),
        )
        if is_active is not None:
            stmt = stmt.where(MealPlan.is_active == is_active)

    if duration_type is not None:
        stmt = stmt.where(MealPlan.duration_type == duration_type)
    stmt = stmt.order_by(MealPlan.id).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def _get_meal_plan_or_404(db: Session, plan_id: int) -> MealPlan:
    plan = db.get(MealPlan, plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal plan not found.",
        )
    return plan


def get_meal_plan_by_id(
    db: Session,
    plan_id: int,
    principal: TokenPrincipal | None = None,
) -> MealPlan:
    is_admin, vendor_id = _resolve_plan_viewer_scope(db, principal)
    plan = _get_meal_plan_or_404(db, plan_id)

    is_publicly_visible = bool(plan.is_active and plan.is_published)
    if not is_admin and not is_publicly_visible:
        if vendor_id is None or plan.vendor_id != vendor_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Meal plan not found.",
            )
    return plan


def add_meal_plan_item(
    db: Session, plan_id: int, payload: MealPlanItemCreateRequest
) -> MealPlanItem:
    plan = _get_meal_plan_or_404(db, plan_id)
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
