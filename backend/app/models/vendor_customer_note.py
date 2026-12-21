from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class VendorCustomerNote(Base):
    __tablename__ = "vendor_customer_notes"
    __table_args__ = (
        CheckConstraint(
            "note_type IN ('general', 'renewal_followup', 'issue')",
            name="ck_vendor_customer_notes_type_valid",
        ),
        CheckConstraint(
            "follow_up_status IN ('none', 'open', 'resolved')",
            name="ck_vendor_customer_notes_followup_valid",
        ),
        Index(
            "ix_vendor_customer_notes_vendor_student_created",
            "vendor_id",
            "student_id",
            "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vendor_id: Mapped[int] = mapped_column(
        ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    subscription_id: Mapped[int | None] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    note_type: Mapped[str] = mapped_column(
        String(30),
        server_default=text("'general'"),
        default="general",
        nullable=False,
    )
    follow_up_status: Mapped[str] = mapped_column(
        String(20),
        server_default=text("'none'"),
        default="none",
        nullable=False,
        index=True,
    )
    note_text: Mapped[str] = mapped_column(String(1000), nullable=False)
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
    student = relationship("Student")
    subscription = relationship("Subscription")
