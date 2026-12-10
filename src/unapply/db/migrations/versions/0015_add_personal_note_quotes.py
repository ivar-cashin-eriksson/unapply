"""Add the quotes behind suggested personal notes.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.add_column(
        "personal_notes",
        sa.Column("quotes", sa.JSON(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    """Undo this migration."""
    op.drop_column("personal_notes", "quotes")
