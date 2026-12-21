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
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Meal(Base):
    __tablename__ = "meals"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_meals_meal_type_valid",
        ),
        CheckConstraint(
            "food_format IN ('ready_to_eat', 'ready_to_cook')",
            name="ck_meals_food_format_valid",
        ),
        CheckConstraint("price > 0", name="ck_meals_price_positive"),
        CheckConstraint(
            "calories IS NULL OR calories >= 0",
            name="ck_meals_calories_non_negative",
        ),
        CheckConstraint(
            "protein_grams IS NULL OR protein_grams >= 0",
            name="ck_meals_protein_non_negative",
        ),
        UniqueConstraint(
            "vendor_id",
            "name",
            "meal_type",
            name="uq_meals_vendor_name_type",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vendor_id: Mapped[int] = mapped_column(
        ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    food_format: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    calories: Mapped[int | None] = mapped_column(Integer, nullable=True)
    protein_grams: Mapped[Decimal | None] = mapped_column(
        Numeric(6, 2), nullable=True
    )
    is_available: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    vendor = relationship("Vendor", back_populates="meals")
