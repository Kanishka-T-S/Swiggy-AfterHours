from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class MealAbsence(Base):
    __tablename__ = "meal_absences"
    __table_args__ = (
        CheckConstraint(
            "credit_percentage >= 0 AND credit_percentage <= 100",
            name="ck_meal_absences_credit_pct_range",
        ),
        CheckConstraint(
            "credit_amount >= 0",
            name="ck_meal_absences_credit_amount_non_negative",
        ),
        CheckConstraint(
            "status IN ('credited', 'rejected')",
            name="ck_meal_absences_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_schedule_id: Mapped[int] = mapped_column(
        ForeignKey("meal_schedules.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    declared_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    credit_percentage: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False
    )
    credit_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default="credited", nullable=False
    )

    student = relationship("Student")
    meal_schedule = relationship("MealSchedule")
