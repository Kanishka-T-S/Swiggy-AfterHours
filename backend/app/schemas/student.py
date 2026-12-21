import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email_format(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("Invalid email address format.")
    return cleaned


class StudentRegisterRequest(BaseModel):
    registration_number: str = Field(..., min_length=3, max_length=50)
    name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    department: str = Field(..., min_length=2, max_length=100)
    year_of_study: int = Field(..., ge=1, le=6)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("registration_number")
    @classmethod
    def normalize_reg_no(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Registration number cannot be blank.")
        return cleaned

    @field_validator("name", "department")
    @classmethod
    def strip_text(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_format(v)


class StudentLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_format(v)


class StudentProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    department: str | None = Field(default=None, min_length=2, max_length=100)
    year_of_study: int | None = Field(default=None, ge=1, le=6)

    @field_validator("name", "department")
    @classmethod
    def strip_optional_text(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class StudentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    registration_number: str
    name: str
    email: str
    department: str
    year_of_study: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class StudentTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str = "student"
    student: StudentResponse
