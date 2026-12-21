from datetime import date, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, case, exists, func, or_, select
from sqlalchemy.orm import Session

from app.core.config import IST
from app.models.collection_token import MealCollectionToken
from app.models.delivery import DeliveryBatch, DeliveryBatchItem, PickupPoint
from app.models.meal import Meal
from app.models.meal_plan import MealPlan
from app.models.meal_schedule import MealSchedule
from app.models.student import Student
from app.models.subscription import Subscription
from app.models.vendor_customer_note import VendorCustomerNote
from app.schemas.dashboard import VendorOrderItemResponse
from app.schemas.vendor_crm import (
    CustomerSegmentLiteral,
    CustomerSortByLiteral,
    VendorCustomerDetailResponse,
    VendorCustomerDirectoryItem,
    VendorCustomerDirectoryResponse,
    VendorCustomerNoteCreateRequest,
    VendorCustomerNoteResponse,
    VendorCustomerNoteUpdateRequest,
    VendorCustomerSubscriptionItem,
    VendorPermittedStudentProfile,
)


def _today_ist() -> date:
    return datetime.now(IST).date()


def evaluate_renewal_eligibility(
    sub: Subscription,
    plan: MealPlan | None,
    today_ist: date,
) -> tuple[bool, str | None]:
    """Evaluate structural renewal eligibility matching subscription_service.renew_subscription."""
    if sub.status == "pending_payment":
        return False, "Subscriptions pending payment cannot be renewed."
    if plan is None:
        return False, "Original meal plan is no longer available."
    if not plan.is_active:
        return False, "Meal plan is currently inactive."
    if not plan.is_published:
        return False, "Meal plan is currently unpublished."

    default_start = max(today_ist, sub.end_date + timedelta(days=1))
    effective_start = (
        max(default_start, plan.valid_from)
        if plan.valid_from is not None
        else default_start
    )
    if plan.valid_until is not None and effective_start > plan.valid_until:
        return False, "Meal plan validity window has ended for renewal."
    return True, None


def _ensure_vendor_customer(db: Session, vendor_id: int, student_id: int) -> Student:
    student = db.scalar(
        select(Student)
        .where(
            Student.id == student_id,
            exists(
                select(Subscription.id).where(
                    Subscription.vendor_id == vendor_id,
                    Subscription.student_id == Student.id,
                )
            ),
        )
    )
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found for this vendor",
        )
    return student


def list_vendor_customers(
    db: Session,
    vendor_id: int,
    *,
    search: str | None = None,
    segment: CustomerSegmentLiteral = "all",
    status_filter: str | None = None,
    meal_plan_id: int | None = None,
    sort_by: CustomerSortByLiteral = "urgency",
    skip: int = 0,
    limit: int = 20,
) -> VendorCustomerDirectoryResponse:
    today_ist = _today_ist()

    status_priority = case(
        (Subscription.status == "active", 0),
        (Subscription.status == "paused", 1),
        (Subscription.status == "pending_payment", 2),
        else_=3,
    )

    primary_sub_sq = (
        select(
            Subscription.student_id.label("student_id"),
            Subscription.id.label("latest_subscription_id"),
            Subscription.meal_plan_id.label("latest_meal_plan_id"),
            Subscription.status.label("subscription_status"),
            Subscription.start_date.label("start_date"),
            Subscription.end_date.label("end_date"),
            Subscription.created_at.label("created_at"),
        )
        .distinct(Subscription.student_id)
        .where(Subscription.vendor_id == vendor_id)
        .order_by(
            Subscription.student_id.asc(),
            status_priority.asc(),
            Subscription.end_date.desc(),
            Subscription.id.desc(),
        )
        .subquery("primary_sub")
    )

    sub_agg_sq = (
        select(
            Subscription.student_id.label("student_id"),
            func.count(Subscription.id).label("total_subscriptions_count"),
            func.coalesce(
                func.sum(case((Subscription.status == "active", 1), else_=0)), 0
            ).label("active_subscriptions_count"),
        )
        .where(Subscription.vendor_id == vendor_id)
        .group_by(Subscription.student_id)
        .subquery("sub_agg")
    )

    sched_agg_sq = (
        select(
            MealSchedule.student_id.label("student_id"),
            func.coalesce(
                func.sum(case((MealSchedule.status == "collected", 1), else_=0)), 0
            ).label("collected_count"),
            func.coalesce(
                func.sum(
                    case(
                        (
                            and_(
                                MealSchedule.status == "scheduled",
                                Subscription.status == "active",
                            ),
                            1,
                        ),
                        else_=0,
                    )
                ),
                0,
            ).label("scheduled_count"),
        )
        .join(Subscription, Subscription.id == MealSchedule.subscription_id)
        .where(MealSchedule.vendor_id == vendor_id)
        .group_by(MealSchedule.student_id)
        .subquery("sched_agg")
    )

    note_agg_sq = (
        select(
            VendorCustomerNote.student_id.label("student_id"),
            func.coalesce(
                func.sum(
                    case((VendorCustomerNote.follow_up_status == "open", 1), else_=0)
                ),
                0,
            ).label("open_follow_up_notes_count"),
            func.max(VendorCustomerNote.created_at).label("latest_note_at"),
        )
        .where(VendorCustomerNote.vendor_id == vendor_id)
        .group_by(VendorCustomerNote.student_id)
        .subquery("note_agg")
    )

    collected_expr = func.coalesce(sched_agg_sq.c.collected_count, 0)
    scheduled_expr = func.coalesce(sched_agg_sq.c.scheduled_count, 0)
    open_notes_expr = func.coalesce(note_agg_sq.c.open_follow_up_notes_count, 0)
    active_subs_expr = func.coalesce(sub_agg_sq.c.active_subscriptions_count, 0)
    total_subs_expr = func.coalesce(sub_agg_sq.c.total_subscriptions_count, 0)

    filters = []
    if search:
        cleaned_search = search.strip()
        if cleaned_search:
            pattern = f"%{cleaned_search}%"
            filters.append(
                or_(
                    Student.name.ilike(pattern),
                    Student.registration_number.ilike(pattern),
                )
            )

    if meal_plan_id is not None:
        filters.append(
            exists(
                select(Subscription.id).where(
                    Subscription.vendor_id == vendor_id,
                    Subscription.student_id == Student.id,
                    Subscription.meal_plan_id == meal_plan_id,
                )
            )
        )

    if status_filter:
        filters.append(primary_sub_sq.c.subscription_status == status_filter)

    if segment == "active":
        filters.append(primary_sub_sq.c.subscription_status == "active")
    elif segment == "expiring_soon":
        filters.append(
            and_(
                primary_sub_sq.c.subscription_status == "active",
                primary_sub_sq.c.end_date >= today_ist,
                primary_sub_sq.c.end_date <= today_ist + timedelta(days=3),
            )
        )
    elif segment == "paused":
        filters.append(primary_sub_sq.c.subscription_status == "paused")
    elif segment == "cancelled_or_expired":
        filters.append(
            primary_sub_sq.c.subscription_status.in_(["cancelled", "expired"])
        )
    elif segment == "pending_payment":
        filters.append(primary_sub_sq.c.subscription_status == "pending_payment")

    base_stmt = (
        select(
            Student.id.label("student_id"),
            Student.name.label("student_name"),
            Student.registration_number.label("registration_number"),
            Student.department.label("department"),
            Student.year_of_study.label("year_of_study"),
            Student.is_active.label("is_student_active"),
            total_subs_expr.label("total_subscriptions_count"),
            active_subs_expr.label("active_subscriptions_count"),
            primary_sub_sq.c.latest_subscription_id,
            primary_sub_sq.c.latest_meal_plan_id,
            MealPlan.name.label("current_plan_name"),
            primary_sub_sq.c.subscription_status,
            primary_sub_sq.c.start_date,
            primary_sub_sq.c.end_date,
            collected_expr.label("collected_count"),
            scheduled_expr.label("scheduled_count"),
            open_notes_expr.label("open_follow_up_notes_count"),
            note_agg_sq.c.latest_note_at.label("latest_note_at"),
        )
        .select_from(primary_sub_sq)
        .join(Student, Student.id == primary_sub_sq.c.student_id)
        .join(MealPlan, MealPlan.id == primary_sub_sq.c.latest_meal_plan_id)
        .join(sub_agg_sq, sub_agg_sq.c.student_id == Student.id)
        .outerjoin(sched_agg_sq, sched_agg_sq.c.student_id == Student.id)
        .outerjoin(note_agg_sq, note_agg_sq.c.student_id == Student.id)
    )

    if filters:
        base_stmt = base_stmt.where(*filters)

    total = int(
        db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    )

    if sort_by == "recent":
        order_clauses = [
            primary_sub_sq.c.created_at.desc(),
            Student.id.desc(),
        ]
    elif sort_by == "name":
        order_clauses = [
            func.lower(Student.name).asc(),
            Student.id.asc(),
        ]
    elif sort_by == "collections":
        order_clauses = [
            collected_expr.desc(),
            Student.id.asc(),
        ]
    else:
        urgency_bucket = case((active_subs_expr > 0, 0), else_=1)
        active_end_date_sort = case(
            (primary_sub_sq.c.subscription_status == "active", primary_sub_sq.c.end_date),
            else_=None,
        )
        order_clauses = [
            urgency_bucket.asc(),
            active_end_date_sort.asc().nulls_last(),
            primary_sub_sq.c.end_date.desc(),
            Student.id.asc(),
        ]

    rows = db.execute(base_stmt.order_by(*order_clauses).offset(skip).limit(limit)).all()

    items: list[VendorCustomerDirectoryItem] = []
    for row in rows:
        days_until_expiry = (
            (row.end_date - today_ist).days
            if row.subscription_status == "active"
            else None
        )
        items.append(
            VendorCustomerDirectoryItem(
                student_id=row.student_id,
                student_name=row.student_name,
                registration_number=row.registration_number,
                department=row.department,
                year_of_study=row.year_of_study,
                is_student_active=row.is_student_active,
                total_subscriptions_count=int(row.total_subscriptions_count),
                active_subscriptions_count=int(row.active_subscriptions_count),
                latest_subscription_id=row.latest_subscription_id,
                latest_meal_plan_id=row.latest_meal_plan_id,
                current_plan_name=row.current_plan_name,
                subscription_status=row.subscription_status,
                start_date=row.start_date,
                end_date=row.end_date,
                days_until_expiry=days_until_expiry,
                collected_count=int(row.collected_count),
                scheduled_count=int(row.scheduled_count),
                open_follow_up_notes_count=int(row.open_follow_up_notes_count),
                latest_note_at=row.latest_note_at,
            )
        )

    return VendorCustomerDirectoryResponse(
        items=items,
        total=total,
        skip=skip,
        limit=limit,
    )


def get_vendor_customer_detail(
    db: Session,
    vendor_id: int,
    student_id: int,
    *,
    schedule_status: str | None = None,
    schedule_skip: int = 0,
    schedule_limit: int = 20,
) -> VendorCustomerDetailResponse:
    student = _ensure_vendor_customer(db, vendor_id, student_id)
    today_ist = _today_ist()

    sub_rows = db.execute(
        select(Subscription, MealPlan)
        .join(MealPlan, MealPlan.id == Subscription.meal_plan_id)
        .where(
            Subscription.vendor_id == vendor_id,
            Subscription.student_id == student_id,
        )
        .order_by(Subscription.created_at.desc(), Subscription.id.desc())
    ).all()

    subscriptions: list[VendorCustomerSubscriptionItem] = []
    for sub, plan in sub_rows:
        eligible, reason = evaluate_renewal_eligibility(sub, plan, today_ist)
        subscriptions.append(
            VendorCustomerSubscriptionItem(
                id=sub.id,
                meal_plan_id=sub.meal_plan_id,
                meal_plan_name=plan.name,
                duration_type=plan.duration_type,
                status=sub.status,
                payment_status=sub.payment_status,
                start_date=sub.start_date,
                end_date=sub.end_date,
                total_price=sub.total_price,
                selected_meal_types=list(sub.selected_meal_types or []),
                selected_weekdays=list(sub.selected_weekdays or []),
                preferred_food_format=sub.preferred_food_format,
                renewed_from_subscription_id=sub.renewed_from_subscription_id,
                paused_at=sub.paused_at,
                cancelled_at=sub.cancelled_at,
                expired_at=sub.expired_at,
                created_at=sub.created_at,
                is_renew_eligible=eligible,
                renewal_ineligible_reason=reason,
            )
        )

    sched_filters = [
        MealSchedule.vendor_id == vendor_id,
        MealSchedule.student_id == student_id,
    ]
    if schedule_status:
        sched_filters.append(MealSchedule.status == schedule_status)

    total_schedules = int(
        db.scalar(
            select(func.count(MealSchedule.id)).where(*sched_filters)
        )
        or 0
    )

    sched_rows = db.execute(
        select(
            MealSchedule,
            Meal.name,
            MealCollectionToken.used_at,
            PickupPoint.name,
            DeliveryBatch.batch_code,
            DeliveryBatch.status,
        )
        .join(Meal, Meal.id == MealSchedule.meal_id)
        .outerjoin(
            MealCollectionToken,
            MealCollectionToken.meal_schedule_id == MealSchedule.id,
        )
        .outerjoin(
            DeliveryBatchItem,
            DeliveryBatchItem.meal_schedule_id == MealSchedule.id,
        )
        .outerjoin(
            DeliveryBatch,
            DeliveryBatch.id == DeliveryBatchItem.batch_id,
        )
        .outerjoin(PickupPoint, PickupPoint.id == DeliveryBatch.pickup_point_id)
        .where(*sched_filters)
        .order_by(
            MealSchedule.scheduled_date.desc(),
            MealSchedule.scheduled_datetime.desc(),
            MealSchedule.id.desc(),
        )
        .offset(schedule_skip)
        .limit(schedule_limit)
    ).all()

    schedules = [
        VendorOrderItemResponse(
            schedule_id=sched.id,
            meal_id=sched.meal_id,
            meal_name=meal_name,
            meal_type=sched.meal_type,
            student_registration_number=student.registration_number,
            scheduled_date=sched.scheduled_date,
            scheduled_datetime=sched.scheduled_datetime,
            status=sched.status,
            collected_at=used_at,
            pickup_point_name=pickup_point_name,
            batch_code=batch_code,
            batch_status=batch_status,
        )
        for sched, meal_name, used_at, pickup_point_name, batch_code, batch_status in sched_rows
    ]

    note_rows = db.scalars(
        select(VendorCustomerNote)
        .where(
            VendorCustomerNote.vendor_id == vendor_id,
            VendorCustomerNote.student_id == student_id,
        )
        .order_by(VendorCustomerNote.created_at.asc(), VendorCustomerNote.id.asc())
    ).all()

    return VendorCustomerDetailResponse(
        student=VendorPermittedStudentProfile.model_validate(student),
        subscriptions=subscriptions,
        schedules=schedules,
        total_schedules=total_schedules,
        notes=[VendorCustomerNoteResponse.model_validate(n) for n in note_rows],
    )


def create_vendor_customer_note(
    db: Session,
    vendor_id: int,
    student_id: int,
    payload: VendorCustomerNoteCreateRequest,
) -> VendorCustomerNoteResponse:
    _ensure_vendor_customer(db, vendor_id, student_id)

    if payload.subscription_id is not None:
        sub = db.scalar(
            select(Subscription).where(
                Subscription.id == payload.subscription_id,
                Subscription.vendor_id == vendor_id,
                Subscription.student_id == student_id,
            )
        )
        if sub is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Subscription not found for this vendor and customer",
            )

    note = VendorCustomerNote(
        vendor_id=vendor_id,
        student_id=student_id,
        subscription_id=payload.subscription_id,
        note_type=payload.note_type,
        follow_up_status=payload.follow_up_status,
        note_text=payload.note_text,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return VendorCustomerNoteResponse.model_validate(note)


def update_vendor_customer_note(
    db: Session,
    vendor_id: int,
    student_id: int,
    note_id: int,
    payload: VendorCustomerNoteUpdateRequest,
) -> VendorCustomerNoteResponse:
    _ensure_vendor_customer(db, vendor_id, student_id)

    note = db.scalar(
        select(VendorCustomerNote).where(
            VendorCustomerNote.id == note_id,
            VendorCustomerNote.vendor_id == vendor_id,
            VendorCustomerNote.student_id == student_id,
        )
    )
    if note is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer note not found",
        )

    if payload.note_type is not None:
        note.note_type = payload.note_type
    if payload.follow_up_status is not None:
        note.follow_up_status = payload.follow_up_status
    if payload.note_text is not None:
        note.note_text = payload.note_text

    db.commit()
    db.refresh(note)
    return VendorCustomerNoteResponse.model_validate(note)
