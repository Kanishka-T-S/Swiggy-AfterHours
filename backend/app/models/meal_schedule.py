from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class MealSchedule(Base):
    __tablename__ = "meal_schedules"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_meal_schedules_meal_type_valid",
        ),
        CheckConstraint(
            "status IN ('scheduled', 'collected', 'cancelled', 'missed')",
            name="ck_meal_schedules_status_valid",
        ),
        CheckConstraint(
            "unit_price >= 0",
            name="ck_meal_schedules_unit_price_non_negative",
        ),
        UniqueConstraint(
            "subscription_id",
            "scheduled_date",
            "meal_type",
            name="uq_meal_schedules_sub_date_type",
        ),
        Index(
            "ix_meal_schedules_student_scheduled_date",
            "student_id",
            "scheduled_date",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_id: Mapped[int] = mapped_column(
        ForeignKey("meals.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    vendor_id: Mapped[int] = mapped_column(
        ForeignKey("vendors.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    scheduled_datetime: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    cutoff_datetime: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default="scheduled", nullable=False, index=True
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

    subscription = relationship("Subscription", back_populates="schedules")
    student = relationship("Student")
    meal = relationship("Meal")
    vendor = relationship("Vendor")
