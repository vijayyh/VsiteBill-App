import sqlalchemy as sa

from .extensions import db
from .models import Project, ProjectAssignment, User

DEMO_PASSWORD = "demo1234"

# The accounts made here, by the last 10 digits of their number: shared demo logins and the starter
# admin, not real people. The admin's Users screen lists them apart.
DEMO_ACCOUNTS = {
    "9820000001": "Try the demo: Site Supervisor",
    "9820000002": "Try the demo: Office / Accountant",
    "9820000009": "Starter admin made at setup",
}


def seed_if_empty():
    """Creates the two demo accounts and the starter project list on first run.

    Deliberately seeds no Delivery rows — those should only ever be real
    uploads made through the app, never fabricated demo history.
    """
    # Only the id column: this runs before `flask db upgrade` too, when newer columns may not exist yet.
    if db.session.query(User.id).first() is not None:
        return

    supervisor = User(name="Ramesh Patil", initials="RP", phone="+91 98200 00001", role="supervisor")
    supervisor.set_password(DEMO_PASSWORD)

    accountant = User(name="Priya Deshmukh", initials="PD", phone="+91 98200 00002", role="accountant")
    accountant.set_password(DEMO_PASSWORD)

    admin = User(name="Vijay", initials="VJ", phone="+91 98200 00009", role="admin")
    admin.set_password(DEMO_PASSWORD)

    db.session.add_all([supervisor, accountant, admin])

    projects = [
        Project(id="kh-014", code="KH-PRJ-014", name="Andheri Metro Depot, Phase 2", accent="accent"),
        Project(id="kh-021", code="KH-PRJ-021", name="Thane Warehouse Extension", accent="forest"),
        Project(id="sus-006", code="SUS-PRJ-006", name="Sustaniq - Kalyan Site Office", accent="clay"),
    ]
    db.session.add_all(projects)
    db.session.flush()
    # Supervisors see only the projects an admin assigned them; the demo supervisor gets them all.
    # (Skipped on a database older than that table, which only the migration tests build.)
    if sa.inspect(db.engine).has_table(ProjectAssignment.__tablename__):
        db.session.add_all(ProjectAssignment(user_id=supervisor.id, project_id=p.id) for p in projects)
    db.session.commit()
