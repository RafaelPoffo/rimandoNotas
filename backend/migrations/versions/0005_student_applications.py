"""Add public student applications for admin review.

Revision ID: 0005_student_applications
Revises: 0004_username_login
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_student_applications"
down_revision = "0004_username_login"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "student_applications",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("username", sa.String(length=32), nullable=False),
        sa.Column("password_hash", sa.String(length=512), nullable=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("instrument", sa.String(length=80), nullable=False),
        sa.Column("level", sa.String(length=40), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("phone", sa.String(length=30), nullable=True),
        sa.Column("guardian_name", sa.String(length=160), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by_id", sa.Integer(), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_student_applications_id", "student_applications", ["id"])
    op.create_index("ix_student_applications_username", "student_applications", ["username"], unique=True)
    op.create_index("ix_student_applications_status", "student_applications", ["status"])
    op.create_index("ix_student_applications_submitted_at", "student_applications", ["submitted_at"])


def downgrade() -> None:
    op.drop_index("ix_student_applications_submitted_at", table_name="student_applications")
    op.drop_index("ix_student_applications_status", table_name="student_applications")
    op.drop_index("ix_student_applications_username", table_name="student_applications")
    op.drop_index("ix_student_applications_id", table_name="student_applications")
    op.drop_table("student_applications")
