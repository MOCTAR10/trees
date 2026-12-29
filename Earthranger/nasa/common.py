"""What the NASA services share: token, areas, repeated runs. Starts Django: import it before any EarthRanger model."""
import argparse
import base64
import json
import logging
import pathlib
import re
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import site_context  # noqa: F401  (starts Django, chooses the site)
from django.db import close_old_connections

from mapping.models import SpatialFeature

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
logging.getLogger("datadog").setLevel(logging.CRITICAL)  # no statistics server here
logger = logging.getLogger("nasa")

TOKEN_FILE = pathlib.Path("/run/nasa-token")
LAST_SUCCESS = pathlib.Path("/tmp/nasa-last-success")  # read by the health checks of docker-compose.yml
TOKEN_WARNING = timedelta(days=21)
HOUR_S = 3600
LOCAL = ZoneInfo("Africa/Libreville")


def token():
    value = TOKEN_FILE.read_text().strip()
    try:
        payload = value.split(".")[1]
        expiry = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["exp"]
    except (IndexError, KeyError, ValueError):
        return value
    left = datetime.fromtimestamp(expiry, timezone.utc) - datetime.now(timezone.utc)
    if left < TOKEN_WARNING:
        logger.warning("The NASA token expires in %s days: create a new one on urs.earthdata.nasa.gov", left.days)
    return value


def areas_at(point):
    """Names of the areas around a point, by layer."""
    names = {}
    for name, layer in SpatialFeature.objects.filter(
        external_source="trees", feature_geometry__intersects=point
    ).values_list("name", "feature_type__name"):
        names.setdefault(layer, []).append(name)
    return {layer: ", ".join(sorted(set(found))) for layer, found in names.items()}


SHORT_NAMES = (  # the official names are long, and some lack their accents: titles are read on a map
    (r"^Parc national\s+(de la |de l'|des |de |du |d')?\s*", "Parc "),
    (r"^Parc marin de l'embouchure\s+(de la |de |d')?", "Parc marin "),
    (r"^Domaine de chasse (de |d')", "Domaine "),
    (r"^(Reserve aquatique|Rerserve aquatique)\s+(du |de l'|de |d')?", "Rés. aquatique "),
    (r"^Reserve de faune de la ", "Réserve "),
    (r"^Reserve Présidentielle Wonga Wongué$", "Wonga-Wongué"),
    (r"^Ecosystème et paysage culturel relique de ", ""),
    (r"^Rapides de Mboungou Badouma et de Doume$", "Rapides de Doumé"),
    (r"^Chute du Fleuve Ivindo$", "Chutes de l'Ivindo"),
    (r"^Arboretum Raponda-Walker$", "Arb. Raponda-Walker"),
    (r"^Ensemble historique (de |d')?", "Site "),
    (r"^Bas Ogooue$", "Bas-Ogooué"),
)


def short_place(areas):
    """Name for a title: the protected area, otherwise the province. Areas may overlap: the shortest name."""
    names = areas.get("aire_protegee", areas["province"]).split(", ")
    for pattern, short in SHORT_NAMES:
        names = [re.sub(pattern, short, name) for name in names]
    return min(names, key=len)


def days_to_read(usual_days, last_success, now):
    """The usual days, and every one missed since the last success (NASA keeps two months)."""
    return min(60, usual_days + max(0, (now - last_success).days))


def serve(run, usual_days, every_s, start_days=None):
    """Runs once with --days, otherwise for ever; after a failure, tries again within the hour.

    start_days: how far to look back at the start, for what came while the service was stopped.
    """
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, help="run once with this many days")
    days = parser.parse_args().days
    if days:
        return run(days)
    next_days, last_success = start_days or usual_days, None
    while True:
        close_old_connections()
        wait = every_s
        try:
            started = datetime.now(timezone.utc)
            run(max(next_days, days_to_read(usual_days, last_success or started, started)))
            next_days, last_success = usual_days, started
            LAST_SUCCESS.touch()
        except Exception:  # NASA or the database may be away for a while
            logger.exception("This run failed")
            wait = min(every_s, HOUR_S)
        time.sleep(wait)
