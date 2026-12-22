"""photo_unclear on deliveries: sent although the phone found the photo hard to read

Revision ID: e5c81a3f7d26
Revises: d4b7f0a92c15
Create Date: 2026-12-22 21:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e5c81a3f7d26'
down_revision = 'd4b7f0a92c15'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.add_column(sa.Column('photo_unclear', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.drop_column('photo_unclear')
