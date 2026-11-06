"""Which projects a user may see and send bills to.

Supervisors work on the projects an admin assigned them (ProjectAssignment); the office and admins
see every project. A supervisor's own bills stay visible to them in "My bills" whatever project
they're on, since that list is about who sent the bill, not about the project.
"""

from .models import ProjectAssignment

NOT_ASSIGNED = "You're not assigned to this project. Ask your admin to add you to it."


def assigned_project_ids(user):
    """The ids of the projects this user works on, or None when they may see every project."""
    if user.role != "supervisor":
        return None
    return {a.project_id for a in ProjectAssignment.query.filter_by(user_id=user.id)}


def can_use_project(user, project_id) -> bool:
    ids = assigned_project_ids(user)
    return ids is None or project_id in ids
