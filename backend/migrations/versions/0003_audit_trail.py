"""Record model predictions and analyst reviews for traceability."""

import sqlalchemy as sa
from alembic import op

revision = "0003_audit_trail"
down_revision = "0002_activation_events"


def upgrade() -> None:
    op.create_table(
        "prediction_records",
        sa.Column("request_id", sa.String(64), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("mode", sa.String(8), nullable=False),
        sa.Column("bundle_id", sa.String(64), nullable=False),
        sa.Column("policy_id", sa.String(64), nullable=False),
        sa.Column("classical_score", sa.Float(), nullable=False),
        sa.Column("quantum_score", sa.Float()),
        sa.Column("final_score", sa.Float(), nullable=False),
        sa.Column("threshold", sa.Float()),
        sa.Column("decision", sa.String(8), nullable=False),
        sa.Column("route", sa.String(24), nullable=False),
        sa.Column("route_reason", sa.String(200), nullable=False),
        sa.Column("fallback_reason", sa.String(32)),
    )
    op.create_index("ix_prediction_records_occurred_at", "prediction_records", ["occurred_at"])
    op.create_table(
        "case_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("request_id", sa.String(64), nullable=False),
        sa.Column("case_ref", sa.String(60), nullable=False),
        sa.Column("analyst_id", sa.String(64), nullable=False),
        sa.Column("analyst_verified", sa.Boolean(), nullable=False),
        sa.Column("action", sa.String(8), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("ai_decision", sa.String(8), nullable=False),
        sa.Column("ai_score", sa.Float(), nullable=False),
        sa.Column("ai_route", sa.String(24), nullable=False),
        sa.Column("bundle_id", sa.String(64), nullable=False),
        sa.Column("policy_id", sa.String(64), nullable=False),
        sa.Column("ai_verified", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_case_reviews_occurred_at", "case_reviews", ["occurred_at"])
    op.create_index("ix_case_reviews_request_id", "case_reviews", ["request_id"])


def downgrade() -> None:
    op.drop_table("case_reviews")
    op.drop_table("prediction_records")
