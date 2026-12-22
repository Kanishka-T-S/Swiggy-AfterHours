import secrets
from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.models.meal_plan import MealPlan
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.subscription_payment import SubscriptionPayment
from app.schemas.payment import (
    DemoPaymentFailRequest,
    PaymentInitiateRequest,
    PaymentStatusLiteral,
    StudentPaymentHistoryResponse,
    SubscriptionPaymentResponse,
)
from app.services.subscription_service import (
    _enforce_plan_subscriber_limit_locked,
    generate_schedules_for_subscription,
)


def _to_payment_response(
    payment: SubscriptionPayment,
    sub: Subscription | None,
    plan: MealPlan | None,
) -> SubscriptionPaymentResponse:
    return SubscriptionPaymentResponse(
        id=payment.id,
        subscription_id=payment.subscription_id,
        student_id=payment.student_id,
        meal_plan_id=sub.meal_plan_id if sub is not None else None,
        meal_plan_name=plan.name if plan is not None else None,
        subscription_status=sub.status if sub is not None else None,
        amount=payment.amount,
        currency=payment.currency,
        payment_method=payment.payment_method,
        payment_mode=payment.payment_mode,
        payment_status=payment.payment_status,  # type: ignore[arg-type]
        payment_reference=payment.payment_reference,
        failure_reason=payment.failure_reason,
        paid_at=payment.paid_at,
        created_at=payment.created_at,
        updated_at=payment.updated_at,
    )


def list_student_payments(
    db: Session,
    student_id: int,
    *,
    payment_status: PaymentStatusLiteral | None = None,
    skip: int = 0,
    limit: int = 20,
) -> StudentPaymentHistoryResponse:
    agg_row = db.execute(
        select(
            func.count(SubscriptionPayment.id).label("total_all"),
            func.coalesce(
                func.sum(
                    case(
                        (SubscriptionPayment.payment_status == "succeeded", 1),
                        else_=0,
                    )
                ),
                0,
            ).label("succeeded_count"),
            func.coalesce(
                func.sum(
                    case(
                        (SubscriptionPayment.payment_status == "pending", 1),
                        else_=0,
                    )
                ),
                0,
            ).label("pending_count"),
            func.coalesce(
                func.sum(
                    case(
                        (SubscriptionPayment.payment_status == "failed", 1),
                        else_=0,
                    )
                ),
                0,
            ).label("failed_count"),
            func.coalesce(
                func.sum(
                    case(
                        (SubscriptionPayment.payment_status == "refunded", 1),
                        else_=0,
                    )
                ),
                0,
            ).label("refunded_count"),
        ).where(SubscriptionPayment.student_id == student_id)
    ).one()

    filters = [SubscriptionPayment.student_id == student_id]
    if payment_status is not None:
        filters.append(SubscriptionPayment.payment_status == payment_status)

    total = int(
        db.scalar(select(func.count(SubscriptionPayment.id)).where(*filters)) or 0
    )

    rows = db.execute(
        select(SubscriptionPayment, Subscription, MealPlan)
        .join(Subscription, Subscription.id == SubscriptionPayment.subscription_id)
        .outerjoin(MealPlan, MealPlan.id == Subscription.meal_plan_id)
        .where(*filters)
        .order_by(
            SubscriptionPayment.created_at.desc(),
            SubscriptionPayment.id.desc(),
        )
        .offset(skip)
        .limit(limit)
    ).all()

    return StudentPaymentHistoryResponse(
        items=[_to_payment_response(p, s, m) for p, s, m in rows],
        total=total,
        total_succeeded_count=int(agg_row.succeeded_count),
        total_pending_count=int(agg_row.pending_count),
        total_failed_count=int(agg_row.failed_count),
        total_refunded_count=int(agg_row.refunded_count),
        skip=skip,
        limit=limit,
    )


def initiate_demo_payment(
    db: Session,
    student: Student,
    payload: PaymentInitiateRequest,
) -> SubscriptionPaymentResponse:
    sub_preview = db.get(Subscription, payload.subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )

    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == sub_preview.meal_plan_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == payload.subscription_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only initiate payment for your own subscriptions.",
        )
    if sub.status != "pending_payment":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subscription #{sub.id} is '{sub.status}' and does not require payment.",
        )
    if sub.total_price <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription has no payable amount.",
        )

    succeeded_existing = db.scalar(
        select(SubscriptionPayment)
        .where(
            SubscriptionPayment.subscription_id == sub.id,
            SubscriptionPayment.payment_status == "succeeded",
        )
        .with_for_update()
    )
    if succeeded_existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This subscription already has a completed payment.",
        )

    pending_existing = db.scalar(
        select(SubscriptionPayment)
        .where(
            SubscriptionPayment.subscription_id == sub.id,
            SubscriptionPayment.payment_status == "pending",
        )
        .with_for_update()
    )
    if pending_existing is not None:
        return _to_payment_response(pending_existing, sub, plan)

    reference = f"DEMO-{sub.id}-{secrets.token_hex(6).upper()}"
    payment = SubscriptionPayment(
        subscription_id=sub.id,
        student_id=student.id,
        amount=sub.total_price,
        currency="INR",
        payment_method=payload.payment_method,
        payment_mode="demo",
        payment_status="pending",
        payment_reference=reference,
    )
    db.add(payment)
    sub.payment_status = "pending"
    db.commit()
    db.refresh(payment)
    return _to_payment_response(payment, sub, plan)


def complete_demo_payment(
    db: Session,
    student: Student,
    payment_id: int,
) -> SubscriptionPaymentResponse:
    payment_preview = db.get(SubscriptionPayment, payment_id)
    if payment_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment record not found.",
        )
    sub_preview = db.get(Subscription, payment_preview.subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated subscription not found.",
        )

    # Canonical lock order: MealPlan -> Student -> Subscription -> SubscriptionPayment
    plan = db.scalar(
        select(MealPlan)
        .where(MealPlan.id == sub_preview.meal_plan_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    db.scalar(
        select(Student.id).where(Student.id == student.id).with_for_update()
    )
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == sub_preview.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    payment = db.scalar(
        select(SubscriptionPayment)
        .where(SubscriptionPayment.id == payment_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if payment is None or sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment or subscription not found.",
        )
    if payment.student_id != student.id or sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only complete your own payments.",
        )
    if payment.payment_mode != "demo":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Real-mode payments cannot be completed through demo endpoints.",
        )
    if payment.payment_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Payment #{payment.id} is already '{payment.payment_status}'.",
        )
    if sub.status != "pending_payment":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subscription #{sub.id} is '{sub.status}' and cannot be activated.",
        )
    if plan is None or not plan.is_active or not plan.is_published:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The associated meal plan is no longer active or published.",
        )

    _enforce_plan_subscriber_limit_locked(db, plan)

    overlapping = db.scalar(
        select(Subscription).where(
            Subscription.student_id == student.id,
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
                f"Cannot activate subscription #{sub.id}: overlaps with active "
                f"subscription #{overlapping.id} "
                f"({overlapping.start_date.isoformat()} to {overlapping.end_date.isoformat()})."
            ),
        )

    now_ist = datetime.now(IST)
    try:
        payment.payment_status = "succeeded"
        payment.paid_at = now_ist
        payment.failure_reason = None
        sub.payment_status = "paid"
        sub.status = "active"
        db.flush()
        generate_schedules_for_subscription(db, sub, commit=True)
    except Exception:
        db.rollback()
        raise

    db.refresh(payment)
    db.refresh(sub)
    return _to_payment_response(payment, sub, plan)


def fail_demo_payment(
    db: Session,
    student: Student,
    payment_id: int,
    payload: DemoPaymentFailRequest | None = None,
) -> SubscriptionPaymentResponse:
    payment_preview = db.get(SubscriptionPayment, payment_id)
    if payment_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment record not found.",
        )

    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == payment_preview.subscription_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    payment = db.scalar(
        select(SubscriptionPayment)
        .where(SubscriptionPayment.id == payment_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if payment is None or sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment or subscription not found.",
        )
    if payment.student_id != student.id or sub.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update your own demo payments.",
        )
    if payment.payment_mode != "demo":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Real-mode payments cannot be modified through demo endpoints.",
        )
    if payment.payment_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Payment #{payment.id} is already '{payment.payment_status}'.",
        )

    raw_reason = payload.failure_reason.strip() if payload and payload.failure_reason else ""
    payment.payment_status = "failed"
    payment.failure_reason = raw_reason or "Simulated demo payment failure."
    if sub.status == "pending_payment":
        sub.payment_status = "failed"

    db.commit()
    db.refresh(payment)
    db.refresh(sub)
    plan = db.get(MealPlan, sub.meal_plan_id)
    return _to_payment_response(payment, sub, plan)
