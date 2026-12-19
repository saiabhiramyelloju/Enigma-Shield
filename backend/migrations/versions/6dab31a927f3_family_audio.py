"""Store only temporary, sender-approved family playback clips."""
from alembic import op
import sqlalchemy as sa

revision = "6dab31a927f3"
down_revision = "58eaf3691cd2"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "emergency_audio",
        sa.Column("request_id", sa.String(32),
                  sa.ForeignKey("emergency_requests.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("pcm", sa.LargeBinary(), nullable=False),
        sa.CheckConstraint("octet_length(pcm) BETWEEN 2 AND 2880000 AND octet_length(pcm) % 2 = 0"),
    )


def downgrade():
    op.drop_table("emergency_audio")
