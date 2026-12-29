"""NASA forest loss over Gabon, as EarthRanger events: one event per place, with its outline, completed as it grows.

python /nasa/loss.py             every day
python /nasa/loss.py --days 90   once (first installation)
"""
from datetime import date, datetime, time, timedelta

import common
import forest
import opera
import relief
from django.contrib.gis.geos import GEOSGeometry
from django.db import transaction
from pyproj import Transformer
from shapely import from_wkt, set_precision, to_wkt
from shapely.geometry import Polygon
from shapely.ops import transform, unary_union

from activity.models import Event, EventDetails, EventGeometry, EventType
from utils.gis import get_polygon_info

# NASA confirms a loss after several passes, weeks later under clouds
WINDOW_DAYS = 90
EVERY_S = 24 * common.HOUR_S

MIN_HA = 1
SAME_PLACE_M = 45  # one pixel and a half
MIN_TREES = 0.5  # the NASA product follows all vegetation: grass fires in the savanna are not forest loss
EDGE_M = 16  # half a pixel: the grids of two neighbouring tiles do not fall together

WARNING = (
    "Perte de couvert vue par satellite, à vérifier sur le terrain. Ce n'est pas une preuve d'infraction : "
    "la coupe peut être autorisée. Contour et surface approximatifs (pixels de 30 m)."
)

to_degrees = Transformer.from_crs(opera.METRES, 4326, always_xy=True).transform


def outline(place):
    """One simple shape around the pixels: EarthRanger draws a single polygon per event."""
    reach = SAME_PLACE_M / 2 + 1  # joins the pieces of a place
    around = place.buffer(reach)
    for back in (reach - 1, reach / 2, 0):  # then as close to the pixels as one single shape allows
        drawn = around.buffer(-back).simplify(3)
        if drawn.geom_type == "Polygon":
            return Polygon(drawn.exterior)
    return around.convex_hull


def known_places(event_type):
    return [(event, from_wkt(event.attributes["shape"])) for event in Event.objects.filter(event_type=event_type)]


def new_part(place, near):
    """What no event covers yet."""
    if not near:
        return place
    return place.difference(unary_union([shape for _, shape in near]).buffer(EDGE_M))


def decide(place, near):
    """(event to complete or None, whole shape to save), or None when there is nothing to say.

    A place that a person has closed stays closed; if 1 ha or more is lost beside it, that is a new event.
    """
    added = new_part(place, near)
    hectares = added.area / 10000
    still_open = [(event, shape) for event, shape in near if event.state != Event.SC_RESOLVED]
    if still_open and hectares >= opera.PIXEL_HA:
        event, shape = min(still_open, key=lambda e: e[0].event_time)
        return event, unary_union([shape, added]), added
    if not still_open and hectares >= MIN_HA:
        return None, added, added
    return None


def at_noon(day):
    return datetime.combine(day, time(12), common.LOCAL)


def save_loss(event_type, loss, known):
    """Returns what happened to this place; None when it is too small."""
    near = [(event, shape) for event, shape in known if shape.dwithin(loss.shape, SAME_PLACE_M)]
    if not near and loss.hectares < MIN_HA:
        return None
    decision = decide(loss.shape, near)
    if decision is None:
        return "unchanged" if near else None
    event, whole, added = decision
    if forest.tree_share(transform(to_degrees, added)) < MIN_TREES:
        return "not forest"
    border = GEOSGeometry(transform(to_degrees, outline(whole)).wkt, srid=4326)
    areas = common.areas_at(border.point_on_surface)
    if "Provinces" not in areas:
        return "outside Gabon"

    created = event is None
    old = {} if created else event.attributes
    first = min(loss.first, date.fromisoformat(old["first"])) if old else loss.first
    last = max(loss.last, date.fromisoformat(old["last"])) if old else loss.last
    details = {
        "surface_ha": round(whole.area / 10000, 1),
        "province": areas["Provinces"],
        "aire_protegee": areas.get("Aires protégées"),
        "concession_forestiere": areas.get("Concessions forestières"),
        "concession_miniere": areas.get("Concessions minières"),
        "premiere_perte": f"{first:%d/%m/%Y}",
        "derniere_perte": f"{last:%d/%m/%Y}",
        **relief.describe(transform(to_degrees, whole)),
        "avertissement": WARNING,
    }
    details = {k: v for k, v in details.items() if v is not None}
    with transaction.atomic():
        if created:
            event = Event(
                event_type=event_type,
                provenance=Event.PC_ANALYZER,
                priority=Event.PRI_URGENT if "aire_protegee" in details else Event.PRI_IMPORTANT,
            )
        event.title = f"Perte de forêt · {common.short_place(details)}"
        event.event_time = at_noon(first)
        shape = to_wkt(set_precision(whole, 0.1), rounding_precision=1)
        event.attributes = {
            "shape": shape, "first": first.isoformat(), "last": last.isoformat(), "surface_ha": details["surface_ha"]
        }
        event.save()
        drawn = event.geometries.order_by("created_at").last() or EventGeometry(event=event)
        drawn.geometry = border
        # The area is the measured loss, as in the details, not that of the drawing around it
        drawn.properties = {"area": round(whole.area), "perimeter": get_polygon_info(border, "length")}
        drawn.save()
        record = event.event_details.order_by("created_at").last() or EventDetails(event=event)
        record.data = {"event_details": {**(record.data or {}).get("event_details", {}), **details}}
        record.save()
    known[:] = [k for k in known if k[0].pk != event.pk] + [(event, whole)]
    return "created" if created else "grown"


def add_relief(event_type):
    """Slope and streams of the events saved before the terrain was calculated."""
    done = 0
    for event in Event.objects.filter(event_type=event_type):
        record = event.event_details.order_by("created_at").last()
        details = (record.data or {}).get("event_details", {}) if record else {}
        if not details or "pente_pct" in details:
            continue
        found = relief.describe(transform(to_degrees, from_wkt(event.attributes["shape"])))
        if found:
            record.data = {**record.data, "event_details": {**details, **found}}
            record.save()
            done += 1
    if done:
        common.logger.info("Slope and streams added to %s places", done)


def run(days):
    today = datetime.now(common.LOCAL).date()
    files, pixels = opera.all_losses(common.token(), today - timedelta(days=days), today)
    event_type = EventType.objects.get_by_value("perte_foret_satellite")
    add_relief(event_type)
    known = known_places(event_type)
    counts = {}
    for loss in opera.join(pixels, SAME_PLACE_M):
        result = save_loss(event_type, loss, known)
        if result:
            counts[result] = counts.get(result, 0) + 1
    common.logger.info(
        "Forest loss, %s tiles: %s", len(files), ", ".join(f"{n} {what}" for what, n in sorted(counts.items())) or "none"
    )


if __name__ == "__main__":
    common.serve(run, WINDOW_DAYS, EVERY_S)
