from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_vendor
from app.core.security import create_access_token
from app.database import get_db
from app.models.vendor import Vendor
from app.schemas.vendor import (
    VendorLoginRequest,
    VendorRegisterRequest,
    VendorResponse,
    VendorTokenResponse,
    VendorUpdateRequest,
)
from app.services.vendor_service import (
    authenticate_vendor,
    get_vendor_by_id,
    list_vendors,
    register_vendor,
    update_vendor,
)

router = APIRouter(prefix="/vendors", tags=["Vendors"])


@router.post(
    "/register",
    response_model=VendorResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_vendor_endpoint(
    payload: VendorRegisterRequest,
    db: Session = Depends(get_db),
):
    return register_vendor(db, payload)


@router.post("/login", response_model=VendorTokenResponse)
def login_vendor_endpoint(
    payload: VendorLoginRequest,
    db: Session = Depends(get_db),
):
    vendor = authenticate_vendor(db, payload.email, payload.password)
    token = create_access_token(subject=vendor.id, role="vendor")
    return VendorTokenResponse(
        access_token=token,
        vendor=VendorResponse.model_validate(vendor),
    )


@router.get("/me", response_model=VendorResponse)
def get_my_vendor_profile(current_vendor: Vendor = Depends(get_current_vendor)):
    return current_vendor


@router.patch("/me", response_model=VendorResponse)
def update_my_vendor_profile(
    payload: VendorUpdateRequest,
    current_vendor: Vendor = Depends(get_current_vendor),
    db: Session = Depends(get_db),
):
    return update_vendor(db, current_vendor, payload)


@router.get("", response_model=list[VendorResponse])
def list_vendors_endpoint(
    is_active: bool | None = None,
    food_category: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return list_vendors(
        db,
        is_active=is_active,
        food_category=food_category,
        skip=skip,
        limit=limit,
    )


@router.get("/{vendor_id}", response_model=VendorResponse)
def get_vendor_endpoint(vendor_id: int, db: Session = Depends(get_db)):
    return get_vendor_by_id(db, vendor_id)
