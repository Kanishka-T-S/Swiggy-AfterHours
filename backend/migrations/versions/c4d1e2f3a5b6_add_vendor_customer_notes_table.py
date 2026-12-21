"""add_vendor_customer_notes_table

Revision ID: c4d1e2f3a5b6
Revises: 59631bc215f4
Create Date: 2026-12-21 21:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c4d1e2f3a5b6"
down_revision: Union[str, Sequence[str], None] = "59631bc215f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "vendor_customer_notes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("vendor_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("subscription_id", sa.Integer(), nullable=True),
        sa.Column(
            "note_type",
            sa.String(length=30),
            server_default=sa.text("'general'"),
            nullable=False,
        ),
        sa.Column(
            "follow_up_status",
            sa.String(length=20),
            server_default=sa.text("'none'"),
            nullable=False,
        ),
        sa.Column("note_text", sa.String(length=1000), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "note_type IN ('general', 'renewal_followup', 'issue')",
            name="ck_vendor_customer_notes_type_valid",
        ),
        sa.CheckConstraint(
            "follow_up_status IN ('none', 'open', 'resolved')",
            name="ck_vendor_customer_notes_followup_valid",
        ),
        sa.ForeignKeyConstraint(
            ["student_id"],
            ["students.id"],
            name="fk_vendor_customer_notes_student_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subscription_id"],
            ["subscriptions.id"],
            name="fk_vendor_customer_notes_subscription_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["vendor_id"],
            ["vendors.id"],
            name="fk_vendor_customer_notes_vendor_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_vendor_customer_notes_id"),
        "vendor_customer_notes",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vendor_customer_notes_vendor_id"),
        "vendor_customer_notes",
        ["vendor_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vendor_customer_notes_student_id"),
        "vendor_customer_notes",
        ["student_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vendor_customer_notes_subscription_id"),
        "vendor_customer_notes",
        ["subscription_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vendor_customer_notes_follow_up_status"),
        "vendor_customer_notes",
        ["follow_up_status"],
        unique=False,
    )
    op.create_index(
        "ix_vendor_customer_notes_vendor_student_created",
        "vendor_customer_notes",
        ["vendor_id", "student_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "ix_vendor_customer_notes_vendor_student_created",
        table_name="vendor_customer_notes",
    )
    op.drop_index(
        op.f("ix_vendor_customer_notes_follow_up_status"),
        table_name="vendor_customer_notes",
    )
    op.drop_index(
        op.f("ix_vendor_customer_notes_subscription_id"),
        table_name="vendor_customer_notes",
    )
    op.drop_index(
        op.f("ix_vendor_customer_notes_student_id"),
        table_name="vendor_customer_notes",
    )
    op.drop_index(
        op.f("ix_vendor_customer_notes_vendor_id"),
        table_name="vendor_customer_notes",
    )
    op.drop_index(
        op.f("ix_vendor_customer_notes_id"),
        table_name="vendor_customer_notes",
    )
    op.drop_table("vendor_customer_notes")
