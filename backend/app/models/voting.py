from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class MenuPoll(Base):
    __tablename__ = "menu_polls"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    week_start_date: Mapped[date] = mapped_column(Date, nullable=False)
    voting_deadline: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    options = relationship(
        "MenuOption", back_populates="poll", cascade="all, delete-orphan"
    )
    votes = relationship(
        "MenuVote", back_populates="poll", cascade="all, delete-orphan"
    )


class MenuOption(Base):
    __tablename__ = "menu_options"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_menu_options_meal_type_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    poll_id: Mapped[int] = mapped_column(
        ForeignKey("menu_polls.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meal_id: Mapped[int | None] = mapped_column(
        ForeignKey("meals.id", ondelete="SET NULL"), nullable=True
    )
    option_name: Mapped[str] = mapped_column(String(150), nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)

    poll = relationship("MenuPoll", back_populates="options")
    meal = relationship("Meal")


class MenuVote(Base):
    __tablename__ = "menu_votes"
    __table_args__ = (
        UniqueConstraint(
            "poll_id",
            "student_id",
            name="uq_menu_votes_poll_student",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    poll_id: Mapped[int] = mapped_column(
        ForeignKey("menu_polls.id", ondelete="CASCADE"), nullable=False, index=True
    )
    option_id: Mapped[int] = mapped_column(
        ForeignKey("menu_options.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    poll = relationship("MenuPoll", back_populates="votes")
    option = relationship("MenuOption")
    student = relationship("Student")


class MealSuggestion(Base):
    __tablename__ = "meal_suggestions"
    __table_args__ = (
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')",
            name="ck_meal_suggestions_meal_type_valid",
        ),
        CheckConstraint(
            "status IN ('pending', 'reviewed', 'approved', 'rejected')",
            name="ck_meal_suggestions_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dish_name: Mapped[str] = mapped_column(String(150), nullable=False)
    meal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), default="pending", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    student = relationship("Student")
