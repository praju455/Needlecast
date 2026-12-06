"""Persist published runs, activation, and authorized experiment jobs."""

import sqlalchemy as sa
from alembic import op

revision = "0001_runs_and_jobs"
down_revision = None


def upgrade() -> None:
    op.create_table(
        "published_runs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("report_path", sa.Text(), nullable=False),
        sa.Column("report_sha256", sa.String(64), nullable=False),
        sa.Column("seed", sa.Integer(), nullable=False),
        sa.Column("policy", sa.String(16), nullable=False),
    )
    op.create_table(
        "active_run",
        sa.Column("slot", sa.Integer(), primary_key=True),
        sa.Column("run_id", sa.String(64), sa.ForeignKey("published_runs.id"), nullable=False),
    )
    op.create_table(
        "experiment_jobs",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("retry_key", sa.String(128), unique=True),
        sa.Column("request_json", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False),
        sa.Column("result_url", sa.Text()),
        sa.Column("published_run_id", sa.String(64), sa.ForeignKey("published_runs.id")),
        sa.Column("error_code", sa.String(64)),
    )


def downgrade() -> None:
    op.drop_table("experiment_jobs")
    op.drop_table("active_run")
    op.drop_table("published_runs")
