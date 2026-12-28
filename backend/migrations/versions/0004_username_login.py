"""Use usernames instead of email addresses for account login.

Revision ID: 0004_username_login
Revises: 0003_auth_sessions
Create Date: 2026-12-28
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_username_login"
down_revision = "0003_auth_sessions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    index_names = {index["name"] for index in sa.inspect(op.get_bind()).get_indexes("users")}
    if "ix_users_email" in index_names:
        op.drop_index("ix_users_email", table_name="users")
    op.alter_column(
        "users",
        "email",
        new_column_name="username",
        existing_type=sa.String(length=254),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_username", table_name="users")
    op.alter_column(
        "users",
        "username",
        new_column_name="email",
        existing_type=sa.String(length=254),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
