from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_student
from app.database import get_db
from app.models.student import Student
from app.models.subscription import Subscription
from app.schemas.subscription import (
    ScheduleGenerationResponse,
    SubscriptionCreateRequest,
    SubscriptionResponse,
)
from app.services.subscription_service import (
    create_subscription,
    generate_schedules_for_subscription,
    list_student_subscriptions,
)

router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])


@router.post(
    "",
    response_model=SubscriptionResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        409: {"description": "Overlapping active subscription already exists for this student."}
    },
)
def create_subscription_endpoint(
    payload: SubscriptionCreateRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return create_subscription(db, current_student, payload)


@router.get("", response_model=list[SubscriptionResponse])
def list_my_subscriptions(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return list_student_subscriptions(db, current_student.id, skip=skip, limit=limit)


@router.post(
    "/{subscription_id}/generate-schedules",
    response_model=ScheduleGenerationResponse,
)
def generate_schedules_endpoint(
    subscription_id: int,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    subscription = db.get(Subscription, subscription_id)
    if subscription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    if subscription.student_id != current_student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your own subscriptions.",
        )
    created_count, total_schedules = generate_schedules_for_subscription(
        db, subscription
    )
    return ScheduleGenerationResponse(
        subscription_id=subscription.id,
        created_count=created_count,
        total_schedules=total_schedules,
    )
