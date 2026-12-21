"""add_meal_schedules_student_date_index

Revision ID: d5e6f7a8b9c0
Revises: c4d1e2f3a5b6
Create Date: 2026-12-21 22:18:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, Sequence[str], None] = "c4d1e2f3a5b6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index(
        "ix_meal_schedules_student_scheduled_date",
        "meal_schedules",
        ["student_id", "scheduled_date"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "ix_meal_schedules_student_scheduled_date",
        table_name="meal_schedules",
    )
