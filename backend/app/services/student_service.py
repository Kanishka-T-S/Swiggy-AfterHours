from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models.student import Student
from app.schemas.student import StudentProfileUpdate, StudentRegisterRequest


def register_student(db: Session, payload: StudentRegisterRequest) -> Student:
    existing = db.scalar(
        select(Student).where(
            or_(
                Student.registration_number == payload.registration_number,
                Student.email == payload.email,
            )
        )
    )
    if existing is not None:
        if existing.registration_number == payload.registration_number:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A student with this registration number already exists.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A student with this email already exists.",
        )

    student = Student(
        registration_number=payload.registration_number,
        name=payload.name,
        email=payload.email,
        department=payload.department,
        year_of_study=payload.year_of_study,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


def authenticate_student(db: Session, email: str, password: str) -> Student:
    student = db.scalar(select(Student).where(Student.email == email.strip().lower()))
    if student is None or not verify_password(password, student.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not student.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student account is inactive.",
        )
    return student


def get_student_by_id(db: Session, student_id: int) -> Student:
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found.",
        )
    return student


def update_student_profile(
    db: Session, student: Student, payload: StudentProfileUpdate
) -> Student:
    if payload.name is not None:
        student.name = payload.name
    if payload.department is not None:
        student.department = payload.department
    if payload.year_of_study is not None:
        student.year_of_study = payload.year_of_study

    db.add(student)
    db.commit()
    db.refresh(student)
    return student
