from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import IST
from app.core.deps import bearer_scheme, get_current_admin, get_current_principal
from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models.admin_audit_log import AdminAuditLog
from app.models.admin_user import AdminUser
from app.models.collection_token import MealCollectionToken
from app.models.feedback import MealFeedback
from app.models.meal import Meal
from app.models.meal_absence import MealAbsence
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor import Vendor
from app.models.voting import MenuPoll, MenuVote
from app.models.wallet import StudentWallet, WalletTransaction
from app.schemas.absence import MealAbsenceResponse
from app.schemas.admin import (
    AdminAuditLogResponse,
    AdminDashboardSummaryResponse,
    AdminLoginRequest,
    AdminRecentSubscriptionItem,
    AdminRegisterRequest,
    AdminResponse,
    AdminStudentDetailResponse,
    AdminStudentListItem,
    AdminSubscriptionDetailResponse,
    AdminSubscriptionListItem,
    AdminSubscriptionStatusUpdateRequest,
    AdminTokenResponse,
    AdminVendorDetailResponse,
    AdminVendorListItem,
    PaginatedAdminStudentsResponse,
    PaginatedAdminSubscriptionsResponse,
    PaginatedAdminVendorsResponse,
)
from app.schemas.dashboard import (
    AccountStatusUpdateRequest,
    AdminDashboardResponse,
    PopularMealStat,
)
from app.schemas.student import StudentResponse
from app.schemas.subscription import SubscriptionResponse
from app.schemas.vendor import VendorResponse
from app.schemas.voting import PollOptionResult, PollResultsResponse
from app.schemas.wallet import WalletTransactionResponse
from app.services.subscription_service import resume_subscription_locked

router = APIRouter(prefix="/admin", tags=["Admin"])


def _record_audit_log(
    db: Session,
    *,
    admin_id: int,
    action: str,
    target_type: str,
    target_id: int,
    details: str | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            admin_id=admin_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
        )
    )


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
        principal = get_current_principal(credentials)
        get_current_admin(principal=principal, db=db)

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


@router.get("/dashboard/summary", response_model=AdminDashboardSummaryResponse)
def get_admin_dashboard_summary(
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    today_ist = datetime.now(IST).date()

    student_agg = db.execute(
        select(
            func.count(Student.id),
            func.coalesce(
                func.sum(case((Student.is_active.is_(True), 1), else_=0)), 0
            ),
        )
    ).one()
    total_students = int(student_agg[0] or 0)
    active_students = int(student_agg[1] or 0)
    inactive_students = total_students - active_students

    vendor_agg = db.execute(
        select(
            func.count(Vendor.id),
            func.coalesce(
                func.sum(case((Vendor.is_active.is_(True), 1), else_=0)), 0
            ),
        )
    ).one()
    total_vendors = int(vendor_agg[0] or 0)
    active_vendors = int(vendor_agg[1] or 0)
    inactive_vendors = total_vendors - active_vendors

    active_subscriptions = int(
        db.scalar(
            select(func.count())
            .select_from(Subscription)
            .where(Subscription.status == "active")
        )
        or 0
    )

    today_counts = dict(
        db.execute(
            select(MealSchedule.status, func.count(MealSchedule.id))
            .where(MealSchedule.scheduled_date == today_ist)
            .group_by(MealSchedule.status)
        ).all()
    )
    today_scheduled = int(today_counts.get("scheduled", 0))
    today_collected = int(today_counts.get("collected", 0))
    today_cancelled = int(today_counts.get("cancelled", 0))
    today_missed = int(today_counts.get("missed", 0))

    recent_sub_rows = db.execute(
        select(
            Subscription,
            Student.name,
            Student.registration_number,
            MealPlan.name,
        )
        .join(Student, Student.id == Subscription.student_id)
        .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
        .order_by(Subscription.created_at.desc(), Subscription.id.desc())
        .limit(5)
    ).all()
    recent_subscriptions = [
        AdminRecentSubscriptionItem(
            id=sub.id,
            student_id=sub.student_id,
            student_name=s_name,
            student_registration_number=s_reg,
            meal_plan_name=plan_name,
            status=sub.status,
            start_date=sub.start_date,
            end_date=sub.end_date,
            total_price=sub.total_price,
            created_at=sub.created_at,
        )
        for sub, s_name, s_reg, plan_name in recent_sub_rows
    ]

    recent_students = list(
        db.scalars(
            select(Student)
            .order_by(Student.created_at.desc(), Student.id.desc())
            .limit(5)
        ).all()
    )
    recent_vendors = list(
        db.scalars(
            select(Vendor)
            .order_by(Vendor.created_at.desc(), Vendor.id.desc())
            .limit(5)
        ).all()
    )

    return AdminDashboardSummaryResponse(
        campus_date_ist=today_ist,
        total_students=total_students,
        active_students=active_students,
        inactive_students=inactive_students,
        total_vendors=total_vendors,
        active_vendors=active_vendors,
        inactive_vendors=inactive_vendors,
        active_subscriptions=active_subscriptions,
        today_scheduled_meals=today_scheduled,
        today_collected_meals=today_collected,
        today_pending_collections=today_scheduled,
        today_cancelled_meals=today_cancelled,
        today_missed_meals=today_missed,
        recent_subscriptions=recent_subscriptions,
        recent_students=recent_students,
        recent_vendors=recent_vendors,
    )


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


@router.get("/students", response_model=PaginatedAdminStudentsResponse)
def list_admin_students(
    search: str | None = None,
    is_active: bool | None = None,
    has_active_subscription: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    active_sub_exists = (
        select(Subscription.id)
        .where(
            Subscription.student_id == Student.id,
            Subscription.status == "active",
        )
        .exists()
    )

    stmt = select(Student)
    count_stmt = select(func.count(Student.id))

    if search is not None and search.strip():
        pattern = f"%{search.strip()}%"
        cond = or_(
            Student.name.ilike(pattern),
            Student.registration_number.ilike(pattern),
            Student.email.ilike(pattern),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if is_active is not None:
        stmt = stmt.where(Student.is_active == is_active)
        count_stmt = count_stmt.where(Student.is_active == is_active)

    if has_active_subscription is True:
        stmt = stmt.where(active_sub_exists)
        count_stmt = count_stmt.where(active_sub_exists)
    elif has_active_subscription is False:
        stmt = stmt.where(~active_sub_exists)
        count_stmt = count_stmt.where(~active_sub_exists)

    total = int(db.scalar(count_stmt) or 0)
    students = list(
        db.scalars(
            stmt.order_by(Student.created_at.desc(), Student.id.desc())
            .offset(skip)
            .limit(limit)
        ).all()
    )

    student_ids = [s.id for s in students]
    active_subs_by_student: dict[int, list[str]] = {}
    if student_ids:
        sub_rows = db.execute(
            select(Subscription.student_id, MealPlan.name)
            .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
            .where(
                Subscription.student_id.in_(student_ids),
                Subscription.status == "active",
            )
            .order_by(Subscription.id.desc())
        ).all()
        for sid, plan_name in sub_rows:
            active_subs_by_student.setdefault(sid, []).append(plan_name)

    items = [
        AdminStudentListItem(
            id=s.id,
            registration_number=s.registration_number,
            name=s.name,
            email=s.email,
            department=s.department,
            year_of_study=s.year_of_study,
            is_active=s.is_active,
            created_at=s.created_at,
            updated_at=s.updated_at,
            active_subscription_count=len(active_subs_by_student.get(s.id, [])),
            active_plan_name=(
                active_subs_by_student[s.id][0]
                if active_subs_by_student.get(s.id)
                else None
            ),
        )
        for s in students
    ]
    return PaginatedAdminStudentsResponse(
        items=items, total=total, skip=skip, limit=limit
    )


@router.get("/students/{student_id}", response_model=AdminStudentDetailResponse)
def get_admin_student_detail(
    student_id: int,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found."
        )

    subscriptions = list(
        db.scalars(
            select(Subscription)
            .where(Subscription.student_id == student.id)
            .order_by(Subscription.id.desc())
        ).all()
    )
    recent_schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(MealSchedule.student_id == student.id)
            .order_by(MealSchedule.scheduled_date.desc(), MealSchedule.id.desc())
            .limit(20)
        ).all()
    )
    wallet = db.scalar(
        select(StudentWallet).where(StudentWallet.student_id == student.id)
    )
    wallet_balance = Decimal(wallet.balance) if wallet else Decimal("0.00")
    recent_transactions = list(
        db.scalars(
            select(WalletTransaction)
            .where(WalletTransaction.student_id == student.id)
            .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc())
            .limit(10)
        ).all()
    )

    return AdminStudentDetailResponse(
        student=student,
        subscriptions=subscriptions,
        recent_schedules=recent_schedules,
        wallet_balance=wallet_balance,
        recent_transactions=recent_transactions,
    )


@router.patch("/students/{student_id}/status", response_model=StudentResponse)
def update_student_status(
    student_id: int,
    payload: AccountStatusUpdateRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Student not found."
        )
    old_status = student.is_active
    student.is_active = payload.is_active
    db.add(student)
    _record_audit_log(
        db,
        admin_id=current_admin.id,
        action="student_status_updated",
        target_type="student",
        target_id=student.id,
        details=f"is_active changed from {old_status} to {payload.is_active}",
    )
    db.commit()
    db.refresh(student)
    return student


@router.get("/vendors", response_model=PaginatedAdminVendorsResponse)
def list_admin_vendors(
    search: str | None = None,
    is_active: bool | None = None,
    food_category: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = select(Vendor)
    count_stmt = select(func.count(Vendor.id))

    if search is not None and search.strip():
        pattern = f"%{search.strip()}%"
        cond = or_(
            Vendor.name.ilike(pattern),
            Vendor.email.ilike(pattern),
            Vendor.contact_person.ilike(pattern),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if is_active is not None:
        stmt = stmt.where(Vendor.is_active == is_active)
        count_stmt = count_stmt.where(Vendor.is_active == is_active)

    if food_category is not None and food_category.strip():
        cat_cond = Vendor.food_category.ilike(f"%{food_category.strip()}%")
        stmt = stmt.where(cat_cond)
        count_stmt = count_stmt.where(cat_cond)

    total = int(db.scalar(count_stmt) or 0)
    vendors = list(
        db.scalars(
            stmt.order_by(Vendor.created_at.desc(), Vendor.id.desc())
            .offset(skip)
            .limit(limit)
        ).all()
    )

    vendor_ids = [v.id for v in vendors]
    meal_stats: dict[int, tuple[int, int]] = {}
    sched_stats: dict[int, int] = {}
    if vendor_ids:
        for vid, tot_m, avail_m in db.execute(
            select(
                Meal.vendor_id,
                func.count(Meal.id),
                func.coalesce(
                    func.sum(case((Meal.is_available.is_(True), 1), else_=0)), 0
                ),
            )
            .where(Meal.vendor_id.in_(vendor_ids))
            .group_by(Meal.vendor_id)
        ).all():
            meal_stats[vid] = (int(tot_m or 0), int(avail_m or 0))

        for vid, sched_cnt in db.execute(
            select(MealSchedule.vendor_id, func.count(MealSchedule.id))
            .where(
                MealSchedule.vendor_id.in_(vendor_ids),
                MealSchedule.status == "scheduled",
            )
            .group_by(MealSchedule.vendor_id)
        ).all():
            sched_stats[vid] = int(sched_cnt or 0)

    items = [
        AdminVendorListItem(
            id=v.id,
            name=v.name,
            contact_person=v.contact_person,
            email=v.email,
            phone=v.phone,
            food_category=v.food_category,
            is_active=v.is_active,
            created_at=v.created_at,
            updated_at=v.updated_at,
            total_meals=meal_stats.get(v.id, (0, 0))[0],
            available_meals=meal_stats.get(v.id, (0, 0))[1],
            scheduled_meals_count=sched_stats.get(v.id, 0),
        )
        for v in vendors
    ]
    return PaginatedAdminVendorsResponse(
        items=items, total=total, skip=skip, limit=limit
    )


@router.get("/vendors/{vendor_id}", response_model=AdminVendorDetailResponse)
def get_admin_vendor_detail(
    vendor_id: int,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    vendor = db.get(Vendor, vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found."
        )

    meals = list(
        db.scalars(
            select(Meal).where(Meal.vendor_id == vendor.id).order_by(Meal.id)
        ).all()
    )
    sched_counts = dict(
        db.execute(
            select(MealSchedule.status, func.count(MealSchedule.id))
            .where(MealSchedule.vendor_id == vendor.id)
            .group_by(MealSchedule.status)
        ).all()
    )
    fb_agg = db.execute(
        select(func.count(MealFeedback.id), func.avg(MealFeedback.rating)).where(
            MealFeedback.vendor_id == vendor.id
        )
    ).one()
    fb_count = int(fb_agg[0] or 0)
    avg_rating = round(float(fb_agg[1]), 2) if fb_agg[1] is not None else None

    return AdminVendorDetailResponse(
        vendor=vendor,
        meals=meals,
        scheduled_count=int(sched_counts.get("scheduled", 0)),
        collected_count=int(sched_counts.get("collected", 0)),
        cancelled_count=int(sched_counts.get("cancelled", 0)),
        missed_count=int(sched_counts.get("missed", 0)),
        average_rating=avg_rating,
        feedback_count=fb_count,
    )


@router.patch("/vendors/{vendor_id}/status", response_model=VendorResponse)
def update_vendor_status(
    vendor_id: int,
    payload: AccountStatusUpdateRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    vendor = db.get(Vendor, vendor_id)
    if vendor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found."
        )
    old_status = vendor.is_active
    vendor.is_active = payload.is_active
    db.add(vendor)
    _record_audit_log(
        db,
        admin_id=current_admin.id,
        action="vendor_status_updated",
        target_type="vendor",
        target_id=vendor.id,
        details=f"is_active changed from {old_status} to {payload.is_active}",
    )
    db.commit()
    db.refresh(vendor)
    return vendor


@router.get("/subscriptions", response_model=PaginatedAdminSubscriptionsResponse)
def list_admin_subscriptions(
    search: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    meal_type: str | None = None,
    meal_plan_id: int | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    today_ist = datetime.now(IST).date()
    base_query = (
        select(
            Subscription,
            Student.name,
            Student.registration_number,
            MealPlan.name,
        )
        .join(Student, Student.id == Subscription.student_id)
        .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
    )
    count_query = (
        select(func.count(Subscription.id))
        .join(Student, Student.id == Subscription.student_id)
        .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
    )

    conditions = []
    if search is not None and search.strip():
        q = search.strip()
        pattern = f"%{q}%"
        search_cond = or_(
            Student.name.ilike(pattern),
            Student.registration_number.ilike(pattern),
        )
        if q.isdigit():
            search_cond = or_(search_cond, Subscription.id == int(q))
        conditions.append(search_cond)

    if status_filter is not None:
        if status_filter == "upcoming":
            conditions.append(Subscription.status == "active")
            conditions.append(Subscription.start_date > today_ist)
        else:
            conditions.append(Subscription.status == status_filter)

    if meal_type is not None and meal_type.strip():
        conditions.append(
            Subscription.selected_meal_types.contains([meal_type.strip()])
        )
    if meal_plan_id is not None:
        conditions.append(Subscription.meal_plan_id == meal_plan_id)
    if from_date is not None:
        conditions.append(Subscription.start_date >= from_date)
    if to_date is not None:
        conditions.append(Subscription.end_date <= to_date)

    for cond in conditions:
        base_query = base_query.where(cond)
        count_query = count_query.where(cond)

    total = int(db.scalar(count_query) or 0)
    rows = db.execute(
        base_query.order_by(Subscription.created_at.desc(), Subscription.id.desc())
        .offset(skip)
        .limit(limit)
    ).all()

    items = [
        AdminSubscriptionListItem(
            id=sub.id,
            student_id=sub.student_id,
            student_name=s_name,
            student_registration_number=s_reg,
            meal_plan_id=sub.meal_plan_id,
            meal_plan_name=plan_name,
            selected_meal_types=sub.selected_meal_types,
            preferred_food_format=sub.preferred_food_format,
            start_date=sub.start_date,
            end_date=sub.end_date,
            total_price=sub.total_price,
            status=sub.status,
            created_at=sub.created_at,
        )
        for sub, s_name, s_reg, plan_name in rows
    ]
    return PaginatedAdminSubscriptionsResponse(
        items=items, total=total, skip=skip, limit=limit
    )


@router.get(
    "/subscriptions/{subscription_id}",
    response_model=AdminSubscriptionDetailResponse,
)
def get_admin_subscription_detail(
    subscription_id: int,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sub = db.get(Subscription, subscription_id)
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )
    student = db.get(Student, sub.student_id)
    plan = db.get(MealPlan, sub.meal_plan_id)

    counts = dict(
        db.execute(
            select(MealSchedule.status, func.count(MealSchedule.id))
            .where(MealSchedule.subscription_id == sub.id)
            .group_by(MealSchedule.status)
        ).all()
    )
    schedule_summary = {
        "scheduled": int(counts.get("scheduled", 0)),
        "collected": int(counts.get("collected", 0)),
        "cancelled": int(counts.get("cancelled", 0)),
        "missed": int(counts.get("missed", 0)),
    }
    recent_schedules = list(
        db.scalars(
            select(MealSchedule)
            .where(MealSchedule.subscription_id == sub.id)
            .order_by(MealSchedule.scheduled_date, MealSchedule.id)
            .limit(30)
        ).all()
    )

    return AdminSubscriptionDetailResponse(
        subscription=sub,
        student=student,
        meal_plan_name=plan.name if plan else f"Plan #{sub.meal_plan_id}",
        schedule_summary=schedule_summary,
        recent_schedules=recent_schedules,
    )


_ALLOWED_SUBSCRIPTION_TRANSITIONS: dict[str, set[str]] = {
    "active": {"paused", "cancelled"},
    "paused": {"active", "cancelled"},
    "cancelled": set(),
    "expired": set(),
}


@router.patch(
    "/subscriptions/{subscription_id}/status",
    response_model=SubscriptionResponse,
)
def update_admin_subscription_status(
    subscription_id: int,
    payload: AdminSubscriptionStatusUpdateRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sub_preview = db.get(Subscription, subscription_id)
    if sub_preview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )

    # Only lock MealPlan & Student when resuming (paused -> active) to enforce
    # subscriber limits and overlap checks; pause/cancel must not lock Student before
    # Subscription because PostgreSQL FK checks on MealCollectionToken insert acquire
    # FOR KEY SHARE on Student after locking Subscription.
    plan_for_resume = None
    if sub_preview.status == "paused" and payload.status == "active":
        plan_for_resume = db.scalar(
            select(MealPlan)
            .where(MealPlan.id == sub_preview.meal_plan_id)
            .with_for_update()
        )
        db.scalar(
            select(Student.id)
            .where(Student.id == sub_preview.student_id)
            .with_for_update()
        )
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.id == subscription_id)
        .with_for_update()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subscription not found.",
        )

    if payload.status == sub.status:
        return sub

    allowed = _ALLOWED_SUBSCRIPTION_TRANSITIONS.get(sub.status, set())
    if payload.status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot transition subscription from '{sub.status}' "
                f"to '{payload.status}'."
            ),
        )

    old_status = sub.status
    now_ist = datetime.now(IST)
    if sub.status == "paused" and payload.status == "active":
        resume_subscription_locked(db, sub, plan_for_resume, commit=False)
    else:
        sub.status = payload.status
        if payload.status == "paused":
            sub.paused_at = now_ist
        elif payload.status == "active":
            sub.paused_at = None
        elif payload.status == "cancelled":
            sub.cancelled_at = now_ist
            sub.paused_at = None
        db.add(sub)

    cancelled_schedules_count = 0
    invalidated_tokens_count = 0
    if payload.status == "cancelled":
        now_ist = datetime.now(IST)
        today_ist = now_ist.date()
        future_schedules = list(
            db.scalars(
                select(MealSchedule)
                .where(
                    MealSchedule.subscription_id == sub.id,
                    MealSchedule.status == "scheduled",
                    MealSchedule.scheduled_date >= today_ist,
                )
                .with_for_update()
            ).all()
        )
        future_schedule_ids = [s.id for s in future_schedules]
        for sched in future_schedules:
            sched.status = "cancelled"
            db.add(sched)
        cancelled_schedules_count = len(future_schedules)

        if future_schedule_ids:
            unused_tokens = list(
                db.scalars(
                    select(MealCollectionToken)
                    .where(
                        MealCollectionToken.meal_schedule_id.in_(future_schedule_ids),
                        MealCollectionToken.is_used.is_(False),
                    )
                    .with_for_update()
                ).all()
            )
            expired_at = now_ist - timedelta(seconds=1)
            for tok in unused_tokens:
                if tok.expires_at > expired_at:
                    tok.expires_at = expired_at
                    db.add(tok)
                    invalidated_tokens_count += 1

    extra = []
    if cancelled_schedules_count:
        extra.append(f"cancelled_schedules={cancelled_schedules_count}")
    if invalidated_tokens_count:
        extra.append(f"invalidated_tokens={invalidated_tokens_count}")
    if payload.reason and payload.reason.strip():
        extra.append(payload.reason.strip())

    _record_audit_log(
        db,
        admin_id=current_admin.id,
        action="subscription_status_updated",
        target_type="subscription",
        target_id=sub.id,
        details=(
            f"status changed from {old_status} to {payload.status}"
            + (f" ({'; '.join(extra)})" if extra else "")
        ),
    )
    db.commit()
    db.refresh(sub)
    return sub


@router.get("/audit/logs", response_model=list[AdminAuditLogResponse])
def list_admin_audit_logs(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(AdminAuditLog)
        .order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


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
