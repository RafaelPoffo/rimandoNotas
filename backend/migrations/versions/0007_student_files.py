"""Add metadata for locally stored student files."""
from alembic import op
import sqlalchemy as sa

revision = "0007_student_files"
down_revision = "0006_lessons"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "student_files",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("student_id", sa.Integer(), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("uploaded_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("filename", sa.String(200), nullable=False),
        sa.Column("storage_name", sa.String(64), nullable=False, unique=True),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_student_files_student_id", "student_files", ["student_id"])


def downgrade() -> None:
    op.drop_index("ix_student_files_student_id", table_name="student_files")
    op.drop_table("student_files")
