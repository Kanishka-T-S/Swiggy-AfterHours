import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import TokenPrincipal, get_current_admin, get_current_principal
from app.database import get_db
from app.models.admin_user import AdminUser
from app.models.delivery import DeliveryBatch, DeliveryBatchItem, PickupPoint
from app.models.meal_schedule import MealSchedule
from app.models.vendor import Vendor
from app.schemas.delivery import (
    DeliveryBatchGenerateRequest,
    DeliveryBatchResponse,
    DeliveryBatchStatusUpdateRequest,
    PickupPointCreateRequest,
    PickupPointResponse,
)

router = APIRouter(prefix="/delivery", tags=["Campus Delivery Batches & Pickup"])


@router.post(
    "/pickup-points",
    response_model=PickupPointResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_pickup_point_endpoint(
    payload: PickupPointCreateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(PickupPoint).where(PickupPoint.name == payload.name.strip())
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pickup point with this name already exists.",
        )
    point = PickupPoint(
        name=payload.name.strip(),
        location_description=payload.location_description.strip(),
        campus_zone=payload.campus_zone.strip(),
        is_active=True,
    )
    db.add(point)
    db.commit()
    db.refresh(point)
    return point


@router.get("/pickup-points", response_model=list[PickupPointResponse])
def list_pickup_points_endpoint(db: Session = Depends(get_db)):
    return list(
        db.scalars(
            select(PickupPoint)
            .where(PickupPoint.is_active.is_(True))
            .order_by(PickupPoint.id)
        ).all()
    )


@router.post(
    "/batches/generate",
    response_model=DeliveryBatchResponse,
    status_code=status.HTTP_201_CREATED,
)
def generate_delivery_batch_endpoint(
    payload: DeliveryBatchGenerateRequest,
    principal: TokenPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.role not in ("admin", "vendor"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only vendors or administrators can generate delivery batches.",
        )
    if principal.role == "vendor" and principal.user_id != payload.vendor_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendors can only generate delivery batches for their own kitchen.",
        )

    vendor = db.get(Vendor, payload.vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found."
        )
    pickup = db.get(PickupPoint, payload.pickup_point_id)
    if pickup is None or not pickup.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active pickup point not found.",
        )

    already_batched_ids = select(DeliveryBatchItem.meal_schedule_id)
    eligible_schedules = list(
        db.scalars(
            select(MealSchedule).where(
                MealSchedule.vendor_id == payload.vendor_id,
                MealSchedule.scheduled_date == payload.delivery_date,
                MealSchedule.meal_type == payload.meal_type,
                MealSchedule.status == "scheduled",
                MealSchedule.id.not_in(already_batched_ids),
            )
        ).all()
    )
    if not eligible_schedules:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No unbatched scheduled meals found for this vendor, date, and meal type.",
        )

    batch_code = (
        f"BATCH-{payload.delivery_date.strftime('%Y%m%d')}-"
        f"V{payload.vendor_id}-{uuid.uuid4().hex[:6].upper()}"
    )
    batch = DeliveryBatch(
        batch_code=batch_code,
        vendor_id=payload.vendor_id,
        pickup_point_id=payload.pickup_point_id,
        delivery_date=payload.delivery_date,
        meal_type=payload.meal_type,
        status="planned",
        simulated_partner_name=payload.simulated_partner_name,
    )
    db.add(batch)
    db.flush()

    for sched in eligible_schedules:
        db.add(
            DeliveryBatchItem(
                batch_id=batch.id,
                meal_schedule_id=sched.id,
                meal_id=sched.meal_id,
                student_id=sched.student_id,
            )
        )

    db.commit()
    db.refresh(batch)
    return DeliveryBatchResponse(
        id=batch.id,
        batch_code=batch.batch_code,
        vendor_id=batch.vendor_id,
        pickup_point_id=batch.pickup_point_id,
        delivery_date=batch.delivery_date,
        meal_type=batch.meal_type,
        status=batch.status,
        simulated_partner_name=batch.simulated_partner_name,
        item_count=len(eligible_schedules),
        created_at=batch.created_at,
        updated_at=batch.updated_at,
    )


@router.patch("/batches/{batch_id}/status", response_model=DeliveryBatchResponse)
def update_delivery_batch_status_endpoint(
    batch_id: int,
    payload: DeliveryBatchStatusUpdateRequest,
    principal: TokenPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.role not in ("admin", "vendor"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only vendors or administrators can update batch status.",
        )
    batch = db.get(DeliveryBatch, batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery batch not found.",
        )
    if principal.role == "vendor" and batch.vendor_id != principal.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vendors can only update their own delivery batches.",
        )

    batch.status = payload.status
    db.add(batch)
    db.commit()
    db.refresh(batch)

    item_count = (
        db.scalar(
            select(func.count())
            .select_from(DeliveryBatchItem)
            .where(DeliveryBatchItem.batch_id == batch.id)
        )
        or 0
    )
    return DeliveryBatchResponse(
        id=batch.id,
        batch_code=batch.batch_code,
        vendor_id=batch.vendor_id,
        pickup_point_id=batch.pickup_point_id,
        delivery_date=batch.delivery_date,
        meal_type=batch.meal_type,
        status=batch.status,
        simulated_partner_name=batch.simulated_partner_name,
        item_count=int(item_count),
        created_at=batch.created_at,
        updated_at=batch.updated_at,
    )


@router.get("/batches", response_model=list[DeliveryBatchResponse])
def list_delivery_batches_endpoint(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    principal: TokenPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.role not in ("admin", "vendor"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only vendors or administrators can view delivery batches.",
        )
    stmt = select(DeliveryBatch)
    if principal.role == "vendor":
        stmt = stmt.where(DeliveryBatch.vendor_id == principal.user_id)
    stmt = stmt.order_by(DeliveryBatch.id.desc()).offset(skip).limit(limit)
    batches = list(db.scalars(stmt).all())

    counts = dict(
        db.execute(
            select(DeliveryBatchItem.batch_id, func.count(DeliveryBatchItem.id)).group_by(
                DeliveryBatchItem.batch_id
            )
        ).all()
    )
    return [
        DeliveryBatchResponse(
            id=b.id,
            batch_code=b.batch_code,
            vendor_id=b.vendor_id,
            pickup_point_id=b.pickup_point_id,
            delivery_date=b.delivery_date,
            meal_type=b.meal_type,
            status=b.status,
            simulated_partner_name=b.simulated_partner_name,
            item_count=int(counts.get(b.id, 0)),
            created_at=b.created_at,
            updated_at=b.updated_at,
        )
        for b in batches
    ]
