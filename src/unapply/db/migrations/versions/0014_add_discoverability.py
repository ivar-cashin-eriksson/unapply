"""Add candidates who let employers find them, and invitations.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this migration."""
    op.create_table(
        "discoverability",
        sa.Column("candidate_id", sa.Uuid(), nullable=False),
        sa.Column("criteria", sa.JSON(), nullable=False),
        sa.Column("enabled_at", sa.DateTime(), nullable=False),
        sa.Column("disabled_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["candidate_id"],
            ["candidates.id"],
            name=op.f("fk_discoverability_candidate_id_candidates"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("candidate_id", name=op.f("pk_discoverability")),
    )
    with op.batch_alter_table("job_progress", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "source", sa.String(16), nullable=False, server_default="connected"
            )
        )
        batch_op.add_column(sa.Column("invited_at", sa.DateTime(), nullable=True))
        batch_op.add_column(
            sa.Column("invitation_answer", sa.String(16), nullable=True)
        )


def downgrade() -> None:
    """Undo this migration."""
    with op.batch_alter_table("job_progress", schema=None) as batch_op:
        batch_op.drop_column("invitation_answer")
        batch_op.drop_column("invited_at")
        batch_op.drop_column("source")
    op.drop_table("discoverability")
