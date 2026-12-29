"""Account used by Gundi to send positions and events, run with `manage.py shell < gundi_account.py`; safe to run again.

It cannot log in with a password, and may add messages, and add or update events, but not read or delete them.
Positions need no permission.
Prints `TOKEN=…` on its last line, for a file outside the project. With NEW_TOKEN=1 the old token stops working.
"""
import os
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import Permission
from django.db import transaction
from django.utils import timezone
from oauth2_provider.models import get_access_token_model, get_application_model

from accounts.models import PermissionSet
from utils.tenant.managers import set_tenant

CATEGORIES = ("monitoring", "logistics", "security")
VALID = timedelta(days=365)

set_tenant(settings.SERVER_FQDN)
with transaction.atomic():
    user, _ = get_user_model().objects.get_or_create(
        username="gundi_service_account",
        defaults={"first_name": "Gundi", "last_name": "Service Account", "password": make_password(None)},
    )
    rights, _ = PermissionSet.objects.get_or_create(name="Gundi (envoi de données)")
    found = [
        Permission.objects.get(codename__endswith=f":{category}_{action}", content_type__app_label="activity")
        for category in CATEGORIES
        for action in ("create", "update")
    ]
    # Radios and inReach also send text messages
    found.append(Permission.objects.get(codename="add_message", content_type__app_label="observations"))
    rights.permissions.set(found)
    user.permission_sets.add(rights)

    tokens = get_access_token_model().objects.filter(user=user)
    if os.environ.get("NEW_TOKEN"):
        tokens.delete()
    token = tokens.filter(expires__gt=timezone.now()).order_by("-expires").first()
    if not token:
        token = get_access_token_model().objects.create(
            user=user,
            token=secrets.token_urlsafe(40),
            application=get_application_model().objects.get(client_id="das_web_client"),
            expires=timezone.now() + VALID,
            scope="read write",
        )
print(f"{user.username}: {len(found)} permissions, token valid until {token.expires:%Y-%m-%d}")
print(f"TOKEN={token.token}")
