from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class MealPlan(Base):
    __tablename__ = "meal_plans"
    __table_args__ = (
        CheckConstraint(
            "duration_type IN ('weekly', 'monthly', 'custom')",
            name="ck_meal_plans_duration_type_valid",
        ),
        CheckConstraint(
            "duration_days >= 1",
            name="ck_meal_plans_duration_days_positive",
        ),
        CheckConstraint("price > 0", name="ck_meal_plans_price_positive"),
        CheckConstraint(
            "absence_credit_percentage >= 0 AND absence_credit_percentage <= 100",
            name="ck_meal_plans_credit_pct_range",
        ),
        CheckConstraint(
            "cutoff_hours_before_meal >= 0",
            name="ck_meal_plans_cutoff_non_negative",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    duration_type: Mapped[str] = mapped_column(String(20), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    included_meal_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
    )
    allowed_food_formats: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
    )
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    absence_credit_percentage: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("80.00"), nullable=False
    )
    cutoff_hours_before_meal: Mapped[int] = mapped_column(
        Integer, default=4, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    items = relationship(
        "MealPlanItem", back_populates="meal_plan", cascade="all, delete-orphan"
    )
    subscriptions = relationship("Subscription", back_populates="meal_plan")


class MealPlanItem(Base):
    __tablename__ = "meal_plan_items"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_meal_plan_items_meal_type_valid",
        ),
        CheckConstraint(
            "day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)",
            name="ck_meal_plan_items_day_of_week_range",
        ),
        UniqueConstraint(
            "meal_plan_id",
            "meal_id",
            "meal_type",
            "day_of_week",
            name="uq_meal_plan_items_slot",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    meal_plan_id: Mapped[int] = mapped_column(
        ForeignKey("meal_plans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_id: Mapped[int] = mapped_column(
        ForeignKey("meals.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    day_of_week: Mapped[int | None] = mapped_column(Integer, nullable=True)

    meal_plan = relationship("MealPlan", back_populates="items")
    meal = relationship("Meal")
