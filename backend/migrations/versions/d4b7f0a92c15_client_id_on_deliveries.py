"""client id on deliveries, so a bill sent twice is stored once

Revision ID: d4b7f0a92c15
Revises: c23e6cb88068
Create Date: 2026-12-22 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd4b7f0a92c15'
down_revision = 'c23e6cb88068'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.add_column(sa.Column('client_id', sa.String(length=64), nullable=True))
        batch_op.create_index('ix_deliveries_client_id', ['client_id'], unique=True)


def downgrade():
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.drop_index('ix_deliveries_client_id')
        batch_op.drop_column('client_id')
