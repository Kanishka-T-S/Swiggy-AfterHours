from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.models.collection_token import MealCollectionToken
from app.models.meal_absence import MealAbsence
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.services.wallet_service import record_wallet_transaction


def declare_absence(
    db: Session,
    student: Student,
    meal_schedule_id: int,
    reason: str | None = None,
    declared_at: datetime | None = None,
) -> MealAbsence:
    now = declared_at or datetime.now(IST)
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)

    schedule_preview = db.get(MealSchedule, meal_schedule_id)
    if schedule_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal schedule not found.",
        )

    # Canonical lock order: Subscription -> MealSchedule -> MealCollectionToken -> StudentWallet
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
            detail="You can only declare absence for your own scheduled meals.",
        )

    if subscription is None or subscription.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Absence requires an active subscription.",
        )

    existing_absence = db.scalar(
        select(MealAbsence).where(MealAbsence.meal_schedule_id == schedule.id)
    )
    if existing_absence is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Absence has already been declared for this scheduled meal.",
        )

    if schedule.status != "scheduled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot declare absence for a meal with status '{schedule.status}'.",
        )

    if now > schedule.cutoff_datetime:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Absence cutoff time has passed; this meal is not eligible for credit.",
        )

    plan = db.get(MealPlan, subscription.meal_plan_id)
    credit_pct = Decimal(plan.absence_credit_percentage) if plan else Decimal("80.00")
    credit_amount = (
        Decimal(schedule.unit_price) * credit_pct / Decimal("100")
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    schedule.status = "cancelled"
    unused_token = db.scalar(
        select(MealCollectionToken)
        .where(
            MealCollectionToken.meal_schedule_id == schedule.id,
            MealCollectionToken.is_used.is_(False),
        )
        .with_for_update()
    )
    if unused_token is not None:
        expired_at = now - timedelta(seconds=1)
        if unused_token.expires_at > expired_at:
            unused_token.expires_at = expired_at
            db.add(unused_token)

    absence = MealAbsence(
        student_id=student.id,
        meal_schedule_id=schedule.id,
        reason=reason.strip() if reason else None,
        declared_at=now,
        credit_percentage=credit_pct,
        credit_amount=credit_amount,
        status="credited",
    )
    db.add(schedule)
    db.add(absence)
    db.flush()

    if credit_amount > 0:
        record_wallet_transaction(
            db,
            student_id=student.id,
            transaction_type="absence_credit",
            direction="credit",
            amount=credit_amount,
            idempotency_key=f"absence:{schedule.id}",
            reference_type="meal_absence",
            reference_id=absence.id,
            description=(
                f"Absence credit ({credit_pct}%) for {schedule.meal_type} "
                f"on {schedule.scheduled_date.isoformat()}"
            ),
        )

    db.commit()
    db.refresh(absence)
    return absence


def list_student_absences(
    db: Session, student_id: int, skip: int = 0, limit: int = 50
) -> list[MealAbsence]:
    stmt = (
        select(MealAbsence)
        .where(MealAbsence.student_id == student_id)
        .order_by(MealAbsence.declared_at.desc(), MealAbsence.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
