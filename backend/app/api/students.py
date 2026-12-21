from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import TokenPrincipal, get_current_principal, get_current_student
from app.core.security import create_access_token
from app.database import get_db
from app.models.student import Student
from app.schemas.student import (
    StudentLoginRequest,
    StudentProfileUpdate,
    StudentRegisterRequest,
    StudentResponse,
    StudentTokenResponse,
)
from app.services.student_service import (
    authenticate_student,
    get_student_by_id,
    register_student,
    update_student_profile,
)

router = APIRouter(prefix="/students", tags=["Students"])


@router.post(
    "/register",
    response_model=StudentResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_student_endpoint(
    payload: StudentRegisterRequest,
    db: Session = Depends(get_db),
):
    return register_student(db, payload)


@router.post("/login", response_model=StudentTokenResponse)
def login_student_endpoint(
    payload: StudentLoginRequest,
    db: Session = Depends(get_db),
):
    student = authenticate_student(db, payload.email, payload.password)
    token = create_access_token(subject=student.id, role="student")
    return StudentTokenResponse(
        access_token=token,
        student=StudentResponse.model_validate(student),
    )


@router.get("/me", response_model=StudentResponse)
def get_my_profile(current_student: Student = Depends(get_current_student)):
    return current_student


@router.patch("/me", response_model=StudentResponse)
def update_my_profile(
    payload: StudentProfileUpdate,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return update_student_profile(db, current_student, payload)


@router.get("/{student_id}", response_model=StudentResponse)
def get_student_profile(
    student_id: int,
    principal: TokenPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.role == "student" and principal.user_id != student_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view your own student profile.",
        )
    if principal.role not in ("student", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to view student profile.",
        )
    return get_student_by_id(db, student_id)
