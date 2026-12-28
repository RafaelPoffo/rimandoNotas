"""Register simulated notices and standardize lesson durations."""
from collections import defaultdict
from itertools import combinations

from alembic import op
import sqlalchemy as sa

revision = "0009_notices_fixed_duration"
down_revision = "0008_attendance_lesson"
branch_labels = None
depends_on = None


def check_duration_conflicts(connection):
    lessons = connection.execute(sa.text(
        "SELECT id, teacher_id, lesson_date, lesson_time, duration_minutes, room "
        "FROM lessons WHERE status != 'cancelada'"
    )).mappings().all()
    participants = defaultdict(set)
    for row in connection.execute(sa.text("SELECT lesson_id, student_id FROM lesson_students")).mappings():
        participants[row["lesson_id"]].add(row["student_id"])
    days = defaultdict(list)
    for lesson in lessons:
        hour, minute = map(int, lesson["lesson_time"].split(":"))
        start = hour * 60 + minute
        if start + 50 > 24 * 60:
            raise RuntimeError(f"A aula {lesson['id']} termina após a meia-noite com 50 minutos; ajuste o horário antes da migração.")
        days[lesson["lesson_date"]].append((lesson, start))
    for daily_lessons in days.values():
        for (first, start_a), (second, start_b) in combinations(daily_lessons, 2):
            same_room = first["room"] and second["room"] and first["room"].strip().casefold() == second["room"].strip().casefold()
            shared = first["teacher_id"] == second["teacher_id"] or same_room or participants[first["id"]] & participants[second["id"]]
            old_overlap = start_a < start_b + second["duration_minutes"] and start_b < start_a + first["duration_minutes"]
            new_overlap = start_a < start_b + 50 and start_b < start_a + 50
            if shared and new_overlap and not old_overlap:
                raise RuntimeError(f"As aulas {first['id']} e {second['id']} entrariam em conflito com 50 minutos; ajuste os horários antes da migração.")


def upgrade() -> None:
    connection = op.get_bind()
    if connection.dialect.name == "sqlite" and not connection.connection.driver_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
    check_duration_conflicts(connection)
    op.create_table(
        "payment_notices",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("payment_id", sa.Integer(), sa.ForeignKey("payments.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("channel", sa.String(20), nullable=False),
        sa.Column("recipient", sa.String(254), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_payment_notices_payment_id", "payment_notices", ["payment_id"])
    connection.execute(sa.text("UPDATE lessons SET duration_minutes = 50 WHERE duration_minutes != 50"))
    connection.execute(sa.text("UPDATE attendances SET duration_minutes = 50 WHERE duration_minutes != 50"))


def downgrade() -> None:
    op.drop_index("ix_payment_notices_payment_id", table_name="payment_notices")
    op.drop_table("payment_notices")
