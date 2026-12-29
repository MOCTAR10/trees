"""Tells EarthRanger about its only site, in place of the company's private tenant service.

core.tms.DjangoSettingsClient is meant for this but is unusable as published: it is defined twice
and the second definition has no list_tenants.
"""
from django.conf import settings

from utils.tenant.exceptions import TenantNotFoundException


class SingleSiteClient:
    def __init__(self, config):
        pass

    def list_tenants(self):
        from utils.tenant.builder import DjangoSettingsTenantBuilder

        return [DjangoSettingsTenantBuilder().build().to_dict()]

    def get_tenant_data(self, lookup: str):
        site = self.list_tenants()[0]
        if lookup in (site["id"], site["domain"]):
            return site
        raise TenantNotFoundException(f"Not this site: {lookup}", domain=lookup)
