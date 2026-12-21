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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class SubscriptionPayment(Base):
    __tablename__ = "subscription_payments"
    __table_args__ = (
        CheckConstraint(
            "amount >= 0",
            name="ck_subscription_payments_amount_non_negative",
        ),
        CheckConstraint(
            "payment_mode IN ('demo', 'real')",
            name="ck_subscription_payments_mode_valid",
        ),
        CheckConstraint(
            "payment_status IN ('pending', 'succeeded', 'failed', 'refunded')",
            name="ck_subscription_payments_status_valid",
        ),
        CheckConstraint(
            "payment_method IN ('demo_upi', 'demo_card', 'wallet_credit', 'admin_comp')",
            name="ck_subscription_payments_method_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(10), server_default=text("'INR'"), default="INR", nullable=False
    )
    payment_method: Mapped[str] = mapped_column(
        String(30), default="demo_upi", nullable=False
    )
    payment_mode: Mapped[str] = mapped_column(
        String(10), server_default=text("'demo'"), default="demo", nullable=False
    )
    payment_status: Mapped[str] = mapped_column(
        String(20),
        server_default=text("'pending'"),
        default="pending",
        nullable=False,
        index=True,
    )
    payment_reference: Mapped[str] = mapped_column(
        String(100), unique=True, nullable=False, index=True
    )
    failure_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(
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

    subscription = relationship("Subscription", back_populates="payments")
    student = relationship("Student")
