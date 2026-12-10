"""Add the email a candidate registered with and signs in by.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-10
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
    op.add_column("candidates", sa.Column("email", sa.String(254), nullable=True))
    op.create_index("ix_candidates_email", "candidates", ["email"], unique=True)


def downgrade() -> None:
    """Undo this migration."""
    op.drop_index("ix_candidates_email", table_name="candidates")
    op.drop_column("candidates", "email")
