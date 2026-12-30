"""read bills on arrival: reading_state on deliveries, and the bills waiting to be read

Revision ID: f7a2d91c4b38
Revises: e5c81a3f7d26
Create Date: 2026-12-30 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f7a2d91c4b38'
down_revision = 'e5c81a3f7d26'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.add_column(sa.Column('reading_state', sa.String(length=10), nullable=True))
    op.create_table(
        'waiting_readings',
        sa.Column('delivery_id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('type_chosen', sa.Boolean(), nullable=False),
        sa.Column('tries', sa.Integer(), nullable=False),
        sa.Column('due_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['delivery_id'], ['deliveries.id']),
        sa.PrimaryKeyConstraint('delivery_id'),
    )
    with op.batch_alter_table('waiting_readings', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_waiting_readings_due_at'), ['due_at'], unique=False)


def downgrade():
    op.drop_table('waiting_readings')
    with op.batch_alter_table('deliveries', schema=None) as batch_op:
        batch_op.drop_column('reading_state')
