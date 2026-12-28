"""Create employee and occurrence tables.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "employees",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("department", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_employees_id", "employees", ["id"])
    op.create_index("ix_employees_name", "employees", ["name"])
    op.create_index("ix_employees_department", "employees", ["department"])
    op.create_index("ix_employees_email", "employees", ["email"], unique=True)

    op.create_table(
        "occurrences",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("employee_id", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("occurrence_date", sa.Date(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("time", sa.String(length=5), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_occurrences_id", "occurrences", ["id"])
    op.create_index("ix_occurrences_employee_id", "occurrences", ["employee_id"])
    op.create_index("ix_occurrences_category", "occurrences", ["category"])
    op.create_index("ix_occurrences_occurrence_date", "occurrences", ["occurrence_date"])
    op.create_index("ix_occurrences_status", "occurrences", ["status"])
    op.create_index("ix_occurrences_created_at", "occurrences", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_occurrences_created_at", table_name="occurrences")
    op.drop_index("ix_occurrences_status", table_name="occurrences")
    op.drop_index("ix_occurrences_occurrence_date", table_name="occurrences")
    op.drop_index("ix_occurrences_category", table_name="occurrences")
    op.drop_index("ix_occurrences_employee_id", table_name="occurrences")
    op.drop_index("ix_occurrences_id", table_name="occurrences")
    op.drop_table("occurrences")
    op.drop_index("ix_employees_email", table_name="employees")
    op.drop_index("ix_employees_department", table_name="employees")
    op.drop_index("ix_employees_name", table_name="employees")
    op.drop_index("ix_employees_id", table_name="employees")
    op.drop_table("employees")
