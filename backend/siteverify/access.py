"""Which projects a user may see and send bills to.

Demo accounts (DEMO_ACCOUNTS) only see DEMO_PROJECT_IDS, and real users never see
DEMO_PROJECT_IDS so demo data never mixes with real work. Within their world,
supervisors see only the projects an admin assigned them (ProjectAssignment),
while the office and admins see every project. A supervisor's own bills stay
visible to them in "My bills" whatever project they're on, since that list is
about who sent the bill, not about the project.
"""

from .models import Delivery, Project, ProjectAssignment
from .phones import match_key
from .seed import DEMO_ACCOUNTS

NOT_ASSIGNED = "You're not assigned to this project. Ask your admin to add you to it."

# Starter / demo projects kept separate from real company projects.
DEMO_PROJECT_IDS = frozenset({"kh-014", "kh-021", "sus-006", "sustaniq-pr-01"})


def is_demo_user(user) -> bool:
    """True when `user` is one of the shared demo / starter logins."""
    return match_key(user.phone) in DEMO_ACCOUNTS


def world_project_ids(user) -> set[str]:
    """All project ids in this user's world (demo vs real), regardless of supervisor assignment."""
    all_ids = {pid for (pid,) in Project.query.with_entities(Project.id)}
    return (all_ids & DEMO_PROJECT_IDS) if is_demo_user(user) else (all_ids - DEMO_PROJECT_IDS)


def assigned_project_ids(user):
    """The ids of the projects this user may see, or None when unrestricted."""
    world = world_project_ids(user)
    if user.role == "supervisor":
        return {a.project_id for a in ProjectAssignment.query.filter_by(user_id=user.id)} & world
    return world


def can_use_project(user, project_id) -> bool:
    ids = assigned_project_ids(user)
    return ids is None or project_id in ids


def filter_by_visible_projects(query, user, project_id_col=None):
    """Restrict a Delivery or Project query to projects in `user`'s demo/real world."""
    col = project_id_col if project_id_col is not None else Delivery.project_id
    return query.filter(col.in_(world_project_ids(user)))
