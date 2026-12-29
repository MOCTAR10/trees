"""Our settings for one self-hosted site. The public repository refers to this file but does not include it.

Every value comes from the environment (docker-compose.yml, .env). Secrets have no default on purpose.
"""
from .settings import *  # noqa: F401,F403
from .settings import DEFAULT_CACHE_ALIAS, REDIS_SERVER, SHARED_CACHE_ALIAS, TMS_API, VECTOR_TILE_CACHE_ALIAS, env

SECRET_KEY = env.str("SECRET_KEY")
DEBUG = False
DEV = False

SERVER_FQDN = env.str("FQDN")
UI_SITE_NAME = env.str("SITE_NAME", "EarthRanger")
UI_SITE_URL = f"https://{SERVER_FQDN}"
METRICS_SITE_NAME = SERVER_FQDN
DAILY_REPORT_TEMPLATE_SUBFOLDER = SERVER_FQDN
TIME_ZONE = env.str("TIME_ZONE", "UTC")
APPEND_SLASH = False
MAPPING_FEATURES_V2 = True
# The alert rules page is a separate EarthRanger program that is not published: without it the menu opens a broken page
ALERTS_ENABLED = False

# Our own description of the only site, see single_site.py
TMS_API = {**TMS_API, "CLIENT": "das_server.single_site.SingleSiteClient"}
TENANT_ID = env.str("TENANT_ID")

# "localhost" is for the SSH tunnel and the health checks
_LOCAL_PORT = env.int("LOCAL_PORT", 18090)
ALT_SERVER_NAMES = ["localhost"]
ALLOWED_HOSTS = [SERVER_FQDN, *ALT_SERVER_NAMES]
SERVER_NAMES = ALLOWED_HOSTS
CORS_ORIGIN_ALLOW_ALL = False
CORS_ALLOWED_ORIGINS = [f"https://{SERVER_FQDN}", f"http://localhost:{_LOCAL_PORT}"]
CORS_ORIGIN_WHITELIST = CORS_ALLOWED_ORIGINS
CSRF_TRUSTED_ORIGINS = [SERVER_FQDN]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

DATABASES = {
    "default": {
        "ENGINE": "utils.db.backends.postgis",
        "NAME": env.str("DB_NAME", "das"),
        "USER": env.str("DB_USER", "das"),
        "PASSWORD": env.str("DB_PASSWORD"),
        "HOST": env.str("DB_HOST", "db"),
        "PORT": env.int("DB_PORT", 5432),
        "OPTIONS": {"application_name": env.str("SERVICE_NAME", "earthranger")},
    },
}


def _redis_cache(**options):
    return {
        "BACKEND": "django_redis.cache.RedisCache",
        "LOCATION": f"{REDIS_SERVER}/4",
        "OPTIONS": {"CLIENT_CLASS": "django_redis.client.DefaultClient"},
        **options,
    }


# Shared by every process; Redis databases 0 to 3 are used by EarthRanger itself
CACHES = {
    DEFAULT_CACHE_ALIAS: _redis_cache(KEY_FUNCTION="utils.tenant.cache.make_cache_key"),
    SHARED_CACHE_ALIAS: _redis_cache(KEY_PREFIX="shared"),
    VECTOR_TILE_CACHE_ALIAS: _redis_cache(KEY_PREFIX="vector-tiles"),
}

# Uploads stay on this server, no Google Cloud
DEFAULT_FILE_STORAGE = "django.core.files.storage.FileSystemStorage"
MEDIA_ROOT = env.str("MEDIA_ROOT", "/var/lib/earthranger/media")
MEDIA_URL = "/media/"
GS_BUCKET_NAME = ""

# E-mails are written to the log until a mail server is configured
EMAIL_BACKEND = env.str("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
FROM_EMAIL = DEFAULT_FROM_EMAIL = env.str("FROM_EMAIL", f"notifications@{SERVER_FQDN}")
