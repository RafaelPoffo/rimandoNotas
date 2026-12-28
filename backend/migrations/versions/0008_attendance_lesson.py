"""Link attendance records to scheduled lessons."""
from alembic import op
import sqlalchemy as sa

revision = "0008_attendance_lesson"
down_revision = "0007_student_files"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("attendances") as batch:
        batch.add_column(sa.Column("lesson_id", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_attendances_lesson_id", "lessons", ["lesson_id"], ["id"], ondelete="RESTRICT")
        batch.create_unique_constraint("uq_attendance_student_scheduled_lesson", ["student_id", "lesson_id"])
        batch.create_index("ix_attendances_lesson_id", ["lesson_id"])


def downgrade() -> None:
    with op.batch_alter_table("attendances") as batch:
        batch.drop_index("ix_attendances_lesson_id")
        batch.drop_constraint("uq_attendance_student_scheduled_lesson", type_="unique")
        batch.drop_constraint("fk_attendances_lesson_id", type_="foreignkey")
        batch.drop_column("lesson_id")
