from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.database import Base
from app.models.meal_plan import validate_weekdays_list


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint(
            "preferred_food_format IN ('ready_to_eat', 'ready_to_cook')",
            name="ck_subscriptions_food_format_valid",
        ),
        CheckConstraint(
            "status IN ('pending_payment', 'active', 'paused', 'cancelled', 'expired')",
            name="ck_subscriptions_status_valid",
        ),
        CheckConstraint(
            "payment_status IN ('pending', 'paid', 'failed', 'not_required')",
            name="ck_subscriptions_payment_status_valid",
        ),
        CheckConstraint(
            "end_date >= start_date",
            name="ck_subscriptions_date_order",
        ),
        CheckConstraint("total_price >= 0", name="ck_subscriptions_price_non_negative"),
        CheckConstraint(
            "cardinality(selected_weekdays) >= 1",
            name="ck_subscriptions_weekdays_non_empty",
        ),
        CheckConstraint(
            "selected_weekdays <@ ARRAY[0,1,2,3,4,5,6]::integer[]",
            name="ck_subscriptions_weekdays_valid_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vendor_id: Mapped[int | None] = mapped_column(
        ForeignKey("vendors.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    meal_plan_id: Mapped[int] = mapped_column(
        ForeignKey("meal_plans.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    renewed_from_subscription_id: Mapped[int | None] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    selected_meal_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
    )
    selected_weekdays: Mapped[list[int]] = mapped_column(
        ARRAY(Integer),
        server_default=text("'{0,1,2,3,4,5,6}'"),
        default=lambda: [0, 1, 2, 3, 4, 5, 6],
        nullable=False,
    )
    preferred_food_format: Mapped[str] = mapped_column(
        String(20), default="ready_to_eat", nullable=False
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    total_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default="active", nullable=False, index=True
    )
    payment_status: Mapped[str] = mapped_column(
        String(20),
        server_default=text("'paid'"),
        default="paid",
        nullable=False,
        index=True,
    )
    paused_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expired_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    student = relationship("Student")
    vendor = relationship("Vendor")
    meal_plan = relationship("MealPlan", back_populates="subscriptions")
    renewed_from = relationship("Subscription", remote_side=[id])
    schedules = relationship(
        "MealSchedule", back_populates="subscription", cascade="all, delete-orphan"
    )
    payments = relationship("SubscriptionPayment", back_populates="subscription")

    @validates("selected_weekdays")
    def _validate_selected_weekdays(
        self, _key: str, value: list[int]
    ) -> list[int]:
        return validate_weekdays_list(value)
