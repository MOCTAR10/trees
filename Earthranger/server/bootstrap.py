"""First start of the site, run with `manage.py shell < bootstrap.py`; safe to run again.

Creates the site, loads EarthRanger's starting data once and sets our own admin password.
EarthRanger's start_load_initial_data.sh does not run as published (names it never imports).
"""
import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.gis.geos import Point
from django.core.management import call_command

from mapping.models import Map
from utils.tenant.managers import set_tenant

FIXTURES = (
    "initial_admin",
    "initial_groups",
    "initial_eventdata",
    "initial_dev_map",
    "initial_features",
    "initial_tilelayers",
    "event_data_model",
)

call_command("create_tenant", settings.SERVER_FQDN)
set_tenant(settings.SERVER_FQDN)
users = get_user_model().objects
if users.filter(username="admin").exists():
    print("Starting data already loaded")
else:
    call_command("loaddata_with_tenant", *FIXTURES)
    # The starting view of the starting data is Seattle
    Map.objects.filter(name="Earth").update(
        name="Gabon",
        center=Point(11.7, -0.8, srid=4326),
        zoom=6,
        attributes={"default": True, "id": "gabon", "title": "Gabon"},
    )

# The admin password of the starting data is public: ours replaces it, unless it was changed since
admin = users.get(username="admin")
if admin.email == "das.admin@pamdas.org":
    admin.set_password(os.environ["ADMIN_PASSWORD"])
    admin.email = os.environ["ADMIN_EMAIL"]
    admin.save()
    print("Admin password replaced")
