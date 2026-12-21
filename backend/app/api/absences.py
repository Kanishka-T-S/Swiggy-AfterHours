from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_student
from app.database import get_db
from app.models.student import Student
from app.schemas.absence import AbsenceDeclareRequest, MealAbsenceResponse
from app.services.absence_service import declare_absence, list_student_absences

router = APIRouter(prefix="/absences", tags=["Absences"])


@router.post(
    "",
    response_model=MealAbsenceResponse,
    status_code=status.HTTP_201_CREATED,
)
def declare_absence_endpoint(
    payload: AbsenceDeclareRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return declare_absence(
        db,
        student=current_student,
        meal_schedule_id=payload.meal_schedule_id,
        reason=payload.reason,
    )


@router.get("/me", response_model=list[MealAbsenceResponse])
def list_my_absences(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return list_student_absences(db, current_student.id, skip=skip, limit=limit)
