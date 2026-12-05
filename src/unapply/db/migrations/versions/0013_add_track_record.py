"""Add track record items to roles and experience criteria to rubrics.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    with op.batch_alter_table("experiences", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("track_record", sa.JSON(), nullable=False, server_default="[]")
        )
    with op.batch_alter_table("criteria", schema=None) as batch_op:
        batch_op.add_column(sa.Column("experience", sa.String(200), nullable=True))
        batch_op.add_column(sa.Column("min_years", sa.Float(), nullable=True))


def downgrade() -> None:
    """Undo this migration."""
    with op.batch_alter_table("criteria", schema=None) as batch_op:
        batch_op.drop_column("min_years")
        batch_op.drop_column("experience")
    with op.batch_alter_table("experiences", schema=None) as batch_op:
        batch_op.drop_column("track_record")
