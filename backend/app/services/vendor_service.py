from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models.vendor import Vendor
from app.schemas.vendor import VendorRegisterRequest, VendorUpdateRequest


def register_vendor(db: Session, payload: VendorRegisterRequest) -> Vendor:
    existing = db.scalar(
        select(Vendor).where(
            or_(Vendor.name == payload.name, Vendor.email == payload.email)
        )
    )
    if existing is not None:
        if existing.name == payload.name:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A vendor with this name already exists.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A vendor with this email already exists.",
        )

    vendor = Vendor(
        name=payload.name,
        contact_person=payload.contact_person,
        email=payload.email,
        phone=payload.phone,
        food_category=payload.food_category,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return vendor


def authenticate_vendor(db: Session, email: str, password: str) -> Vendor:
    vendor = db.scalar(select(Vendor).where(Vendor.email == email.strip().lower()))
    if vendor is None or not verify_password(password, vendor.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not vendor.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendor account is inactive.",
        )
    return vendor


def list_vendors(
    db: Session,
    is_active: bool | None = None,
    food_category: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[Vendor]:
    stmt = select(Vendor)
    if is_active is not None:
        stmt = stmt.where(Vendor.is_active == is_active)
    if food_category is not None:
        stmt = stmt.where(Vendor.food_category.ilike(f"%{food_category.strip()}%"))
    stmt = stmt.order_by(Vendor.id).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def get_vendor_by_id(db: Session, vendor_id: int) -> Vendor:
    vendor = db.get(Vendor, vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vendor not found.",
        )
    return vendor


def update_vendor(
    db: Session, vendor: Vendor, payload: VendorUpdateRequest
) -> Vendor:
    if payload.contact_person is not None:
        vendor.contact_person = payload.contact_person.strip()
    if payload.phone is not None:
        vendor.phone = payload.phone.strip()
    if payload.food_category is not None:
        vendor.food_category = payload.food_category.strip()
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return vendor
