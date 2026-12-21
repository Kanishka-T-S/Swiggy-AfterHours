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
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint(
            "preferred_food_format IN ('ready_to_eat', 'ready_to_cook')",
            name="ck_subscriptions_food_format_valid",
        ),
        CheckConstraint(
            "status IN ('active', 'paused', 'cancelled', 'expired')",
            name="ck_subscriptions_status_valid",
        ),
        CheckConstraint(
            "end_date >= start_date",
            name="ck_subscriptions_date_order",
        ),
        CheckConstraint("total_price >= 0", name="ck_subscriptions_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_plan_id: Mapped[int] = mapped_column(
        ForeignKey("meal_plans.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    selected_meal_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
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
    meal_plan = relationship("MealPlan", back_populates="subscriptions")
    schedules = relationship(
        "MealSchedule", back_populates="subscription", cascade="all, delete-orphan"
    )
