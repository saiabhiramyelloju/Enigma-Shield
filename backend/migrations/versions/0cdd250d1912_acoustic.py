"""Optional audio metadata. Existing assessments stay intact."""

from alembic import op
import sqlalchemy as sa

revision = "0cdd250d1912"
down_revision = "eeee8f1fe80b"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("analyses", sa.Column("acoustic", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("analyses", "acoustic")
