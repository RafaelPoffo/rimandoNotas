"""Add music-school students, attendance, payments, and exercises.

Revision ID: 0002_music_school
Revises: 0001_initial_schema
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_music_school"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "students",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("instrument", sa.String(length=80), nullable=False),
        sa.Column("level", sa.String(length=40), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=True),
        sa.Column("phone", sa.String(length=30), nullable=True),
        sa.Column("guardian_name", sa.String(length=160), nullable=True),
        sa.Column("enrolled_at", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_students_id", "students", ["id"])
    op.create_index("ix_students_name", "students", ["name"])
    op.create_index("ix_students_instrument", "students", ["instrument"])
    op.create_index("ix_students_email", "students", ["email"], unique=True)
    op.create_index("ix_students_status", "students", ["status"])

    op.create_table(
        "attendances",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("lesson_date", sa.Date(), nullable=False),
        sa.Column("lesson_time", sa.String(length=5), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["student_id"], ["students.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("student_id", "lesson_date", "lesson_time", name="uq_attendance_student_lesson"),
    )
    op.create_index("ix_attendances_id", "attendances", ["id"])
    op.create_index("ix_attendances_student_id", "attendances", ["student_id"])
    op.create_index("ix_attendances_lesson_date", "attendances", ["lesson_date"])
    op.create_index("ix_attendances_status", "attendances", ["status"])

    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("reference_month", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["student_id"], ["students.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("student_id", "reference_month", name="uq_payment_student_month"),
    )
    op.create_index("ix_payments_id", "payments", ["id"])
    op.create_index("ix_payments_student_id", "payments", ["student_id"])
    op.create_index("ix_payments_reference_month", "payments", ["reference_month"])
    op.create_index("ix_payments_due_date", "payments", ["due_date"])

    op.create_table(
        "exercises",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("teacher_notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["student_id"], ["students.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_exercises_id", "exercises", ["id"])
    op.create_index("ix_exercises_student_id", "exercises", ["student_id"])
    op.create_index("ix_exercises_due_date", "exercises", ["due_date"])
    op.create_index("ix_exercises_status", "exercises", ["status"])


def downgrade() -> None:
    op.drop_index("ix_exercises_status", table_name="exercises")
    op.drop_index("ix_exercises_due_date", table_name="exercises")
    op.drop_index("ix_exercises_student_id", table_name="exercises")
    op.drop_index("ix_exercises_id", table_name="exercises")
    op.drop_table("exercises")

    op.drop_index("ix_payments_due_date", table_name="payments")
    op.drop_index("ix_payments_reference_month", table_name="payments")
    op.drop_index("ix_payments_student_id", table_name="payments")
    op.drop_index("ix_payments_id", table_name="payments")
    op.drop_table("payments")

    op.drop_index("ix_attendances_status", table_name="attendances")
    op.drop_index("ix_attendances_lesson_date", table_name="attendances")
    op.drop_index("ix_attendances_student_id", table_name="attendances")
    op.drop_index("ix_attendances_id", table_name="attendances")
    op.drop_table("attendances")

    op.drop_index("ix_students_status", table_name="students")
    op.drop_index("ix_students_email", table_name="students")
    op.drop_index("ix_students_instrument", table_name="students")
    op.drop_index("ix_students_name", table_name="students")
    op.drop_index("ix_students_id", table_name="students")
    op.drop_table("students")
