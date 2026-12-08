"""Add when an interview question was skipped.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.add_column(
        "interview_questions", sa.Column("skipped_at", sa.DateTime, nullable=True)
    )


def downgrade() -> None:
    """Undo this migration."""
    op.drop_column("interview_questions", "skipped_at")
