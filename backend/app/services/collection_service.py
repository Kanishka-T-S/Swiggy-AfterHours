import hashlib
from datetime import datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.core.security import generate_secure_token
from app.models.collection_token import MealCollectionToken
from app.models.meal import Meal
from app.models.meal_absence import MealAbsence
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.wallet import WalletTransaction
from app.schemas.collection import (
    FoodWasteIndicators,
    NutritionSummary,
    StudentFoodTrackerResponse,
)
from app.services.wallet_service import get_or_create_wallet


def _hash_qr_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_collection_token(
    db: Session, student: Student, meal_schedule_id: int
) -> tuple[MealCollectionToken, str]:
    schedule_preview = db.get(MealSchedule, meal_schedule_id)
    if schedule_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal schedule not found.",
        )

    # Acquire locks in canonical order (Subscription -> MealSchedule -> MealCollectionToken)
    # to serialize initial token creation and prevent races with admin pause/cancel.
    subscription = db.scalar(
        select(Subscription)
        .where(Subscription.id == schedule_preview.subscription_id)
        .with_for_update()
    )
    schedule = db.scalar(
        select(MealSchedule)
        .where(MealSchedule.id == meal_schedule_id)
        .with_for_update()
    )

    if schedule is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal schedule not found.",
        )
    if schedule.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only generate QR tokens for your own scheduled meals.",
        )
    if subscription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated subscription not found.",
        )
    if subscription.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only generate QR tokens for your own scheduled meals.",
        )
    if subscription.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot generate QR token because the subscription is "
                f"'{subscription.status}'."
            ),
        )
    if schedule.status != "scheduled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot generate QR token for meal with status '{schedule.status}'.",
        )

    raw_token = generate_secure_token(32)
    token_hash = _hash_qr_token(raw_token)
    expires_at = schedule.scheduled_datetime + timedelta(hours=3)

    existing = db.scalar(
        select(MealCollectionToken)
        .where(MealCollectionToken.meal_schedule_id == schedule.id)
        .with_for_update()
    )
    if existing is not None:
        if existing.is_used:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This meal has already been collected.",
            )
        existing.token_hash = token_hash
        existing.expires_at = expires_at
        token_obj = existing
    else:
        token_obj = MealCollectionToken(
            meal_schedule_id=schedule.id,
            student_id=student.id,
            token_hash=token_hash,
            is_used=False,
            expires_at=expires_at,
        )
        db.add(token_obj)

    db.commit()
    db.refresh(token_obj)
    return token_obj, raw_token


def verify_and_collect_meal(
    db: Session, raw_token: str, verifier_vendor_id: int | None = None
) -> tuple[MealSchedule, datetime]:
    token_hash = _hash_qr_token(raw_token)
    token_preview = db.scalar(
        select(MealCollectionToken).where(
            MealCollectionToken.token_hash == token_hash
        )
    )
    if token_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid QR collection token.",
        )

    schedule_preview = db.get(MealSchedule, token_preview.meal_schedule_id)
    if schedule_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated meal schedule not found.",
        )

    # Acquire locks in canonical order (Subscription -> MealSchedule -> MealCollectionToken)
    # to prevent deadlocks with concurrent admin subscription pause/cancel transitions.
    subscription = db.scalar(
        select(Subscription)
        .where(Subscription.id == schedule_preview.subscription_id)
        .with_for_update()
    )
    schedule = db.scalar(
        select(MealSchedule)
        .where(MealSchedule.id == schedule_preview.id)
        .with_for_update()
    )
    token_obj = db.scalar(
        select(MealCollectionToken)
        .where(MealCollectionToken.id == token_preview.id)
        .with_for_update()
    )

    if token_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid QR collection token.",
        )
    if schedule is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated meal schedule not found.",
        )
    if token_obj.is_used:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="QR collection token has already been used.",
        )

    now = datetime.now(IST)
    today_ist = now.date()
    if schedule.scheduled_date > today_ist:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Meal cannot be collected before its scheduled date "
                f"({schedule.scheduled_date.isoformat()})."
            ),
        )
    if now > token_obj.expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="QR collection token has expired.",
        )

    if verifier_vendor_id is not None and schedule.vendor_id != verifier_vendor_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendors can only collect meals assigned to their own kitchen.",
        )
    if subscription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated subscription not found.",
        )
    if subscription.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Meal cannot be collected because the subscription is "
                f"'{subscription.status}'."
            ),
        )
    if schedule.status != "scheduled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Meal cannot be collected because its status is '{schedule.status}'.",
        )

    token_obj.is_used = True
    token_obj.used_at = now
    schedule.status = "collected"

    db.add(token_obj)
    db.add(schedule)
    db.commit()
    db.refresh(schedule)
    return schedule, now


def get_student_food_tracker(db: Session, student: Student) -> StudentFoodTrackerResponse:
    schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(MealSchedule.student_id == student.id)
            .order_by(MealSchedule.scheduled_date, MealSchedule.scheduled_datetime)
        ).all()
    )
    absences = list(
        db.scalars(
            select(MealAbsence)
            .where(MealAbsence.student_id == student.id)
            .order_by(MealAbsence.declared_at.desc())
        ).all()
    )
    wallet = get_or_create_wallet(db, student.id)
    transactions = list(
        db.scalars(
            select(WalletTransaction)
            .where(WalletTransaction.student_id == student.id)
            .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc())
        ).all()
    )

    upcoming = [s for s in schedules if s.status == "scheduled"]
    collected = [s for s in schedules if s.status == "collected"]
    missed = [s for s in schedules if s.status == "missed"]
    cancelled = [s for s in schedules if s.status == "cancelled"]

    today = datetime.now(IST).date()
    week_ago = today - timedelta(days=7)
    month_ago = today - timedelta(days=30)

    weekly_collected_count = sum(
        1 for s in collected if week_ago <= s.scheduled_date <= today
    )
    monthly_collected_count = sum(
        1 for s in collected if month_ago <= s.scheduled_date <= today
    )

    schedule_spend = sum(
        (Decimal(s.unit_price) for s in collected + missed + upcoming),
        Decimal("0.00"),
    )
    redemption_spend = sum(
        (
            Decimal(t.amount)
            for t in transactions
            if t.transaction_type == "meal_redemption"
        ),
        Decimal("0.00"),
    )
    total_expenditure = schedule_spend + redemption_spend

    # Only calculate nutrition when valid nutrition data exists on collected meals
    collected_meal_ids = {s.meal_id for s in collected}
    meals_by_id: dict[int, Meal] = {}
    if collected_meal_ids:
        meals_by_id = {
            m.id: m
            for m in db.scalars(
                select(Meal).where(Meal.id.in_(collected_meal_ids))
            ).all()
        }

    total_calories = 0
    total_protein = Decimal("0.00")
    has_cal = False
    has_protein = False
    with_nutrition = 0
    missing_nutrition = 0

    for s in collected:
        meal = meals_by_id.get(s.meal_id)
        if meal is not None and (meal.calories is not None or meal.protein_grams is not None):
            with_nutrition += 1
            if meal.calories is not None:
                total_calories += meal.calories
                has_cal = True
            if meal.protein_grams is not None:
                total_protein += Decimal(meal.protein_grams)
                has_protein = True
        else:
            missing_nutrition += 1

    db.commit()

    return StudentFoodTrackerResponse(
        upcoming_meals=upcoming,
        collected_meals=collected,
        missed_meals=missed,
        cancelled_meals=cancelled,
        absence_history=absences,
        wallet_balance=Decimal(wallet.balance),
        wallet_transactions=transactions,
        weekly_collected_count=weekly_collected_count,
        monthly_collected_count=monthly_collected_count,
        total_meal_expenditure=total_expenditure,
        nutrition_summary=NutritionSummary(
            total_calories=total_calories if has_cal else None,
            total_protein_grams=total_protein if has_protein else None,
            meals_with_nutrition_data=with_nutrition,
            meals_missing_nutrition_data=missing_nutrition,
        ),
        food_waste_indicators=FoodWasteIndicators(
            cancelled_in_advance_count=len(cancelled),
            missed_count=len(missed),
            estimated_meals_saved_via_absence=len(absences),
        ),
    )
