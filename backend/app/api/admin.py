from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import bearer_scheme, get_current_admin
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models.admin_user import AdminUser
from app.models.meal import Meal
from app.models.meal_absence import MealAbsence
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.models.voting import MenuPoll, MenuVote
from app.models.wallet import WalletTransaction
from app.schemas.absence import MealAbsenceResponse
from app.schemas.admin import (
    AdminLoginRequest,
    AdminRegisterRequest,
    AdminResponse,
    AdminTokenResponse,
)
from app.schemas.dashboard import (
    AccountStatusUpdateRequest,
    AdminDashboardResponse,
    PopularMealStat,
)
from app.schemas.student import StudentResponse
from app.schemas.vendor import VendorResponse
from app.schemas.voting import PollOptionResult, PollResultsResponse
from app.schemas.wallet import WalletTransactionResponse

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.post(
    "/register",
    response_model=AdminResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_admin_endpoint(
    payload: AdminRegisterRequest,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    admin_count = db.scalar(select(func.count()).select_from(AdminUser)) or 0
    if admin_count > 0:
        if credentials is None or not credentials.credentials:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin registration requires an existing administrator.",
            )
        try:
            token_payload = decode_access_token(credentials.credentials)
            if token_payload.get("role") != "admin":
                raise ValueError("Not an admin")
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin registration requires an existing administrator.",
            )

    existing = db.scalar(select(AdminUser).where(AdminUser.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An administrator with this email already exists.",
        )

    admin = AdminUser(
        name=payload.name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


@router.post("/login", response_model=AdminTokenResponse)
def login_admin_endpoint(
    payload: AdminLoginRequest,
    db: Session = Depends(get_db),
):
    admin = db.scalar(select(AdminUser).where(AdminUser.email == payload.email))
    if admin is None or not verify_password(payload.password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator account is inactive.",
        )
    token = create_access_token(subject=admin.id, role="admin")
    return AdminTokenResponse(
        access_token=token,
        admin=AdminResponse.model_validate(admin),
    )


@router.get("/me", response_model=AdminResponse)
def get_my_admin_profile(current_admin: AdminUser = Depends(get_current_admin)):
    return current_admin


@router.get("/dashboard", response_model=AdminDashboardResponse)
def get_admin_dashboard(
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student_count = db.scalar(select(func.count()).select_from(Student)) or 0
    active_subscriptions = (
        db.scalar(
            select(func.count())
            .select_from(Subscription)
            .where(Subscription.status == "active")
        )
        or 0
    )
    vendor_count = db.scalar(select(func.count()).select_from(Vendor)) or 0

    status_counts = dict(
        db.execute(
            select(MealSchedule.status, func.count(MealSchedule.id)).group_by(
                MealSchedule.status
            )
        ).all()
    )
    scheduled_meals = int(status_counts.get("scheduled", 0))
    collected_meals = int(status_counts.get("collected", 0))
    missed_meals = int(status_counts.get("missed", 0))
    cancelled_meals = int(status_counts.get("cancelled", 0))

    total_credits = db.scalar(
        select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
            WalletTransaction.direction == "credit"
        )
    ) or Decimal("0.00")

    popular_rows = db.execute(
        select(Meal.id, Meal.name, func.count(MealSchedule.id).label("cnt"))
        .join(MealSchedule, MealSchedule.meal_id == Meal.id)
        .group_by(Meal.id, Meal.name)
        .order_by(func.count(MealSchedule.id).desc())
        .limit(5)
    ).all()
    popular_meals = [
        PopularMealStat(meal_id=row[0], meal_name=row[1], scheduled_count=int(row[2]))
        for row in popular_rows
    ]

    polls = list(
        db.scalars(
            select(MenuPoll)
            .options(selectinload(MenuPoll.options))
            .order_by(MenuPoll.id.desc())
            .limit(5)
        ).all()
    )
    poll_results: list[PollResultsResponse] = []
    for poll in polls:
        counts = dict(
            db.execute(
                select(MenuVote.option_id, func.count(MenuVote.id))
                .where(MenuVote.poll_id == poll.id)
                .group_by(MenuVote.option_id)
            ).all()
        )
        opts = [
            PollOptionResult(
                option_id=o.id,
                option_name=o.option_name,
                meal_type=o.meal_type,
                vote_count=int(counts.get(o.id, 0)),
            )
            for o in poll.options
        ]
        poll_results.append(
            PollResultsResponse(
                poll_id=poll.id,
                title=poll.title,
                total_votes=sum(o.vote_count for o in opts),
                results=opts,
            )
        )

    absences_count = db.scalar(select(func.count()).select_from(MealAbsence)) or 0

    return AdminDashboardResponse(
        student_count=int(student_count),
        active_subscriptions=int(active_subscriptions),
        vendor_count=int(vendor_count),
        scheduled_meals=scheduled_meals,
        collected_meals=collected_meals,
        missed_meals=missed_meals,
        cancelled_meals=cancelled_meals,
        total_credits_issued=Decimal(total_credits),
        popular_meals=popular_meals,
        poll_results=poll_results,
        estimated_meals_saved_via_absences=int(absences_count),
        missed_meal_waste_count=missed_meals,
    )


@router.patch("/students/{student_id}/status", response_model=StudentResponse)
def update_student_status(
    student_id: int,
    payload: AccountStatusUpdateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found."
        )
    student.is_active = payload.is_active
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


@router.patch("/vendors/{vendor_id}/status", response_model=VendorResponse)
def update_vendor_status(
    vendor_id: int,
    payload: AccountStatusUpdateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    vendor = db.get(Vendor, vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found."
        )
    vendor.is_active = payload.is_active
    db.add(vendor)
    db.commit()
    db.refresh(vendor)
    return vendor


@router.get(
    "/audit/wallet-transactions", response_model=list[WalletTransactionResponse]
)
def audit_wallet_transactions(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(WalletTransaction)
        .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


@router.get("/audit/absences", response_model=list[MealAbsenceResponse])
def audit_absences(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealAbsence)
        .order_by(MealAbsence.declared_at.desc(), MealAbsence.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
