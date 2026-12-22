from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_student
from app.database import get_db
from app.models.student import Student
from app.schemas.payment import (
    DemoPaymentFailRequest,
    PaymentInitiateRequest,
    PaymentStatusLiteral,
    StudentPaymentHistoryResponse,
    SubscriptionPaymentResponse,
)
from app.services.payment_service import (
    complete_demo_payment,
    fail_demo_payment,
    initiate_demo_payment,
    list_student_payments,
)

router = APIRouter(prefix="/payments", tags=["Payments (Demo Mode)"])


@router.get("/me", response_model=StudentPaymentHistoryResponse)
def get_my_payments(
    payment_status: PaymentStatusLiteral | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return list_student_payments(
        db,
        current_student.id,
        payment_status=payment_status,
        skip=skip,
        limit=limit,
    )


@router.post(
    "/initiate",
    response_model=SubscriptionPaymentResponse,
    status_code=status.HTTP_201_CREATED,
)
def initiate_payment_endpoint(
    payload: PaymentInitiateRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return initiate_demo_payment(db, current_student, payload)


@router.post(
    "/{payment_id}/demo-complete",
    response_model=SubscriptionPaymentResponse,
)
def complete_demo_payment_endpoint(
    payment_id: int,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return complete_demo_payment(db, current_student, payment_id)


@router.post(
    "/{payment_id}/demo-fail",
    response_model=SubscriptionPaymentResponse,
)
def fail_demo_payment_endpoint(
    payment_id: int,
    payload: DemoPaymentFailRequest | None = None,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return fail_demo_payment(db, current_student, payment_id, payload)
