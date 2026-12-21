from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_student
from app.database import get_db
from app.models.feedback import MealFeedback
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.schemas.feedback import MealFeedbackCreateRequest, MealFeedbackResponse

router = APIRouter(prefix="/feedback", tags=["Feedback & Quality Reporting"])


@router.post(
    "",
    response_model=MealFeedbackResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_meal_feedback_endpoint(
    payload: MealFeedbackCreateRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    schedule = db.get(MealSchedule, payload.meal_schedule_id)
    if schedule is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal schedule not found.",
        )
    if schedule.student_id != current_student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only submit feedback for your own meals.",
        )
    if schedule.status != "collected":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Feedback can only be submitted for collected meals.",
        )

    existing = db.scalar(
        select(MealFeedback).where(MealFeedback.meal_schedule_id == schedule.id)
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Feedback has already been submitted for this meal.",
        )

    feedback = MealFeedback(
        student_id=current_student.id,
        meal_schedule_id=schedule.id,
        meal_id=schedule.meal_id,
        vendor_id=schedule.vendor_id,
        rating=payload.rating,
        comment=payload.comment,
        quality_issue_reported=payload.quality_issue_reported,
        issue_category=payload.issue_category,
    )
    db.add(feedback)
    db.commit()
    db.refresh(feedback)
    return feedback


@router.get("/me", response_model=list[MealFeedbackResponse])
def list_my_feedback_endpoint(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealFeedback)
        .where(MealFeedback.student_id == current_student.id)
        .order_by(MealFeedback.created_at.desc(), MealFeedback.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
