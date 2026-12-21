from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.student import validate_email_format


class VendorRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    contact_person: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    phone: str = Field(..., min_length=7, max_length=20)
    food_category: str = Field(..., min_length=2, max_length=100)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("name", "contact_person", "phone", "food_category")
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


class VendorLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return validate_email_format(v)


class VendorUpdateRequest(BaseModel):
    contact_person: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, min_length=7, max_length=20)
    food_category: str | None = Field(default=None, min_length=2, max_length=100)


class VendorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    contact_person: str
    email: str
    phone: str
    food_category: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class VendorTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str = "vendor"
    vendor: VendorResponse
