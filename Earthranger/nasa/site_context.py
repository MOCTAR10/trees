"""Starts Django and chooses our site; import it before any EarthRanger model."""
import django

django.setup()

from django.conf import settings  # noqa: E402

from utils.tenant.managers import set_tenant  # noqa: E402

set_tenant(settings.SERVER_FQDN)
