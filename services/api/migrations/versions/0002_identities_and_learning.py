"""identities and learning"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "identities",
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("user_id", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("provider", "subject"),
    )
    op.create_index(op.f("ix_identities_user_id"), "identities", ["user_id"], unique=False)
    op.add_column("users", sa.Column("hint_seen", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("guides_done", sa.JSON(), nullable=False, server_default="[]"))
    # The defaults were only for users who already existed.
    op.alter_column("users", "hint_seen", server_default=None)
    op.alter_column("users", "guides_done", server_default=None)


def downgrade() -> None:
    op.drop_column("users", "guides_done")
    op.drop_column("users", "hint_seen")
    op.drop_index(op.f("ix_identities_user_id"), table_name="identities")
    op.drop_table("identities")
