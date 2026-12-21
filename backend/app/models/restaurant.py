
from sqlalchemy import Boolean, Integer, String, Time
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Restaurant(Base):
    __tablename__ = "restaurants"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    open_time: Mapped[Time] = mapped_column(
        Time, nullable=False
    )

    close_time: Mapped[Time] = mapped_column(
        Time, nullable=False
    )

    opening_days: Mapped[list[int]] = mapped_column(
        ARRAY(Integer), nullable=False
    )

    accepting_orders: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
