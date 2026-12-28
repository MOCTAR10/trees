"""Rules of the open projects, shared by the projects API, the home summary and the scan.

A project is an open field campaign (optional circle). Participation is ``open`` (anyone joins)
or ``invitation`` (the creator invites, the person accepts). A scan made "for a project" is
attached only if the person is an active participant, the project is open, and the tree lies
inside the circle when one is set. The work on an AAC is not a project: see ``aac_team``.
"""

import math

from app.services import db

KINDS = {"participatif"}
PARTICIPATIONS = {"open", "invitation"}


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    rad = math.pi / 180
    d_lat = (lat2 - lat1) * rad
    d_lon = (lon2 - lon1) * rad
    h = (
        math.sin(d_lat / 2) ** 2
        + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin(d_lon / 2) ** 2
    )
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def in_zone(project: dict, latitude: float, longitude: float) -> bool:
    """True when the project has no zone, or the point lies inside its circle."""
    lat, lon, radius = project.get("latitude"), project.get("longitude"), project.get("radius_km")
    if lat is None or lon is None or not radius:
        return True
    return distance_km(lat, lon, latitude, longitude) <= radius


async def participant_status(project_id: int, user_id: int) -> str | None:
    row = await db.fetch_one(
        "SELECT status FROM project_participants WHERE project_id=$1 AND user_id=$2",
        project_id,
        user_id,
    )
    return row["status"] if row else None


async def resolve_scan_project(
    project_id: int | None, user: dict | None, latitude: float, longitude: float
) -> tuple[int | None, str | None, str | None]:
    """(project id to store, project title, note) for a scan made for a project."""
    if project_id is None:
        return None, None, None
    if user is None:
        return None, None, "project_login_required"
    project = await db.fetch_one(
        "SELECT id, title, status, latitude, longitude, radius_km FROM projects WHERE id=$1",
        project_id,
    )
    if project is None:
        return None, None, "project_unknown"
    project = dict(project)
    if project["status"] != "open":
        return None, project["title"], "project_closed"
    if await participant_status(project_id, user["id"]) != "active":
        return None, project["title"], "project_not_member"
    if not in_zone(project, latitude, longitude):
        return None, project["title"], "project_out_of_zone"
    return project_id, project["title"], None
