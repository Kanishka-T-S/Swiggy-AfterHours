from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.database import Base


def validate_weekdays_list(weekdays: list[int]) -> list[int]:
    """Validate weekday numbers (0=Mon .. 6=Sun), rejecting non-ints, duplicates, or empty lists."""
    if not isinstance(weekdays, list) or len(weekdays) == 0:
        raise ValueError("Weekdays list must contain at least one weekday (0-6).")
    seen: set[int] = set()
    cleaned: list[int] = []
    for day in weekdays:
        if isinstance(day, bool) or not isinstance(day, int) or day < 0 or day > 6:
            raise ValueError("Each weekday must be an integer from 0 to 6.")
        if day in seen:
            raise ValueError("Duplicate weekdays are not allowed.")
        seen.add(day)
        cleaned.append(day)
    return cleaned


class MealPlan(Base):
    __tablename__ = "meal_plans"
    __table_args__ = (
        CheckConstraint(
            "duration_type IN ('daily', 'weekly', 'monthly', 'custom')",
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
        CheckConstraint(
            "daily_capacity IS NULL OR daily_capacity >= 1",
            name="ck_meal_plans_daily_capacity_positive",
        ),
        CheckConstraint(
            "max_subscribers IS NULL OR max_subscribers >= 1",
            name="ck_meal_plans_max_subscribers_positive",
        ),
        CheckConstraint(
            "valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from",
            name="ck_meal_plans_valid_dates_order",
        ),
        CheckConstraint(
            "cardinality(available_weekdays) >= 1",
            name="ck_meal_plans_weekdays_non_empty",
        ),
        CheckConstraint(
            "available_weekdays <@ ARRAY[0,1,2,3,4,5,6]::integer[]",
            name="ck_meal_plans_weekdays_valid_range",
        ),
        Index(
            "uq_meal_plans_vendor_name",
            "vendor_id",
            "name",
            unique=True,
            postgresql_where=text("vendor_id IS NOT NULL"),
        ),
        Index(
            "uq_meal_plans_legacy_name",
            "name",
            unique=True,
            postgresql_where=text("vendor_id IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vendor_id: Mapped[int | None] = mapped_column(
        ForeignKey("vendors.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    duration_type: Mapped[str] = mapped_column(String(20), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    included_meal_types: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
    )
    allowed_food_formats: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False
    )
    available_weekdays: Mapped[list[int]] = mapped_column(
        ARRAY(Integer),
        server_default=text("'{0,1,2,3,4,5,6}'"),
        default=lambda: [0, 1, 2, 3, 4, 5, 6],
        nullable=False,
    )
    daily_capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_subscribers: Mapped[int | None] = mapped_column(Integer, nullable=True)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    absence_credit_percentage: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("80.00"), nullable=False
    )
    cutoff_hours_before_meal: Mapped[int] = mapped_column(
        Integer, default=4, nullable=False
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean, server_default=text("true"), default=True, nullable=False
    )
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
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

    vendor = relationship("Vendor", back_populates="meal_plans")
    items = relationship(
        "MealPlanItem", back_populates="meal_plan", cascade="all, delete-orphan"
    )
    subscriptions = relationship("Subscription", back_populates="meal_plan")

    @validates("available_weekdays")
    def _validate_available_weekdays(
        self, _key: str, value: list[int]
    ) -> list[int]:
        return validate_weekdays_list(value)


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
