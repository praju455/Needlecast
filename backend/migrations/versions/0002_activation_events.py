"""Record each committed activation or rollback alongside the active pointer."""

import sqlalchemy as sa
from alembic import op

revision = "0002_activation_events"
down_revision = "0001_runs_and_jobs"


def upgrade() -> None:
    op.create_table(
        "model_activation_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("previous_run_id", sa.String(64), sa.ForeignKey("published_runs.id")),
        sa.Column("run_id", sa.String(64), sa.ForeignKey("published_runs.id"), nullable=False),
        sa.Column("report_sha256", sa.String(64), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("model_activation_events")
