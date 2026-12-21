from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_student
from app.database import get_db
from app.models.student import Student
from app.schemas.subscription import MealScheduleResponse
from app.services.subscription_service import list_student_schedules

router = APIRouter(prefix="/schedules", tags=["Meal Schedules"])


@router.get("/me", response_model=list[MealScheduleResponse])
def list_my_schedules(
    status: str | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    subscription_id: int | None = Query(default=None, ge=1),
    sort_order: Literal["asc", "desc"] = Query(default="asc"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return list_student_schedules(
        db,
        student_id=current_student.id,
        status_filter=status,
        from_date=from_date,
        to_date=to_date,
        subscription_id=subscription_id,
        sort_order=sort_order,
        skip=skip,
        limit=limit,
    )
