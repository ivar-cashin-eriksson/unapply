"""Add employers' accounts: a company, who registered it and their email.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.create_table(
        "employer_accounts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("company", sa.String(200), nullable=False),
        sa.Column("company_key", sa.String(200), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employer_accounts")),
        sa.UniqueConstraint(
            "company_key", name=op.f("uq_employer_accounts_company_key")
        ),
    )
    op.create_index(
        op.f("ix_employer_accounts_email"),
        "employer_accounts",
        ["email"],
        unique=True,
    )


def downgrade() -> None:
    """Undo this migration."""
    op.drop_index(op.f("ix_employer_accounts_email"), table_name="employer_accounts")
    op.drop_table("employer_accounts")
