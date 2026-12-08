"""Add the kind of an experience.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.add_column("experiences", sa.Column("kind", sa.String(16), nullable=True))


def downgrade() -> None:
    """Undo this migration."""
    op.drop_column("experiences", "kind")
