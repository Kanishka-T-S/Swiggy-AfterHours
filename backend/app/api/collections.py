from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import TokenPrincipal, get_current_principal, get_current_student
from app.database import get_db
from app.models.student import Student
from app.schemas.collection import (
    CollectionTokenCreateRequest,
    CollectionTokenResponse,
    CollectionVerifyRequest,
    CollectionVerifyResponse,
    StudentFoodTrackerResponse,
)
from app.services.collection_service import (
    generate_collection_token,
    get_student_food_tracker,
    verify_and_collect_meal,
)

router = APIRouter(tags=["QR Collection & Food Tracker"])


@router.post(
    "/collections/tokens",
    response_model=CollectionTokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_collection_token_endpoint(
    payload: CollectionTokenCreateRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    token_obj, raw_token = generate_collection_token(
        db, student=current_student, meal_schedule_id=payload.meal_schedule_id
    )
    return CollectionTokenResponse(
        meal_schedule_id=token_obj.meal_schedule_id,
        qr_token=raw_token,
        expires_at=token_obj.expires_at,
    )


@router.post("/collections/verify", response_model=CollectionVerifyResponse)
def verify_collection_token_endpoint(
    payload: CollectionVerifyRequest,
    principal: TokenPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.role not in ("vendor", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only vendors or administrators can verify meal collection tokens.",
        )
    vendor_id = principal.user_id if principal.role == "vendor" else None
    schedule, collected_at = verify_and_collect_meal(
        db, raw_token=payload.qr_token, verifier_vendor_id=vendor_id
    )
    return CollectionVerifyResponse(
        meal_schedule_id=schedule.id,
        student_id=schedule.student_id,
        meal_id=schedule.meal_id,
        vendor_id=schedule.vendor_id,
        status=schedule.status,
        collected_at=collected_at,
    )


@router.get("/tracker/me", response_model=StudentFoodTrackerResponse)
def get_my_food_tracker(
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return get_student_food_tracker(db, current_student)
