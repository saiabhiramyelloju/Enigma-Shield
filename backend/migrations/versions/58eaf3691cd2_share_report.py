"""Allow senders to attach a limited report to a family request."""
from alembic import op
import sqlalchemy as sa

revision = "58eaf3691cd2"
down_revision = "0cdd250d1912"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "emergency_requests",
        sa.Column("share_report", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade():
    op.drop_column("emergency_requests", "share_report")
