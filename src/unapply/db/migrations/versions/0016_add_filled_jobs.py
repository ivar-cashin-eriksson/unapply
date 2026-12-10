"""Add filled jobs and who was hired.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.add_column("jobs", sa.Column("filled_at", sa.DateTime(), nullable=True))
    op.add_column("job_progress", sa.Column("hired_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    """Undo this migration."""
    op.drop_column("job_progress", "hired_at")
    op.drop_column("jobs", "filled_at")
