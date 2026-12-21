from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class PickupPoint(Base):
    __tablename__ = "pickup_points"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False)
    location_description: Mapped[str] = mapped_column(String(300), nullable=False)
    campus_zone: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class DeliveryBatch(Base):
    __tablename__ = "delivery_batches"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_delivery_batches_meal_type_valid",
        ),
        CheckConstraint(
            "status IN ('planned', 'preparing', 'dispatched', 'arrived_at_pickup', 'completed')",
            name="ck_delivery_batches_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    batch_code: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    vendor_id: Mapped[int] = mapped_column(
        ForeignKey("vendors.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    pickup_point_id: Mapped[int] = mapped_column(
        ForeignKey("pickup_points.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    delivery_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(30), default="planned", nullable=False
    )
    simulated_partner_name: Mapped[str | None] = mapped_column(
        String(100), nullable=True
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

    vendor = relationship("Vendor")
    pickup_point = relationship("PickupPoint")
    items = relationship(
        "DeliveryBatchItem", back_populates="batch", cascade="all, delete-orphan"
    )


class DeliveryBatchItem(Base):
    __tablename__ = "delivery_batch_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    batch_id: Mapped[int] = mapped_column(
        ForeignKey("delivery_batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    meal_schedule_id: Mapped[int] = mapped_column(
        ForeignKey("meal_schedules.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    meal_id: Mapped[int] = mapped_column(
        ForeignKey("meals.id", ondelete="RESTRICT"), nullable=False
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False
    )

    batch = relationship("DeliveryBatch", back_populates="items")
    meal_schedule = relationship("MealSchedule")
    meal = relationship("Meal")
    student = relationship("Student")
