"""NASA fires over Gabon, as EarthRanger events: one event per place, completed as the satellites pass again.

The date of an event is its last detection: "last 24 h" means hot in the last 24 h. The first one is in its details.

python /nasa/fires.py            every hour, yesterday's and today's files; more after a stop, to miss no day
python /nasa/fires.py --days 8   once, with more past days (first installation)
"""
from datetime import datetime, timedelta, timezone

import firms
import insight
import requests
import sites
from common import HOUR_S, LOCAL, areas_at, logger, serve, short_place, token
from django.contrib.gis.geos import Point
from django.db import transaction

from activity.models import Event, EventDetails, EventGeometry, EventType

# A place hot on that many days within the history is a repeated source: gas flare, factory, or a long fire
REPEATED_DAYS = 3
# After such a silence, heat at the same place is another event
HISTORY = timedelta(days=30)
START_DAYS = 8
LOSS_NEAR_DEG = 0.009  # 1 km

FIRE, REPEATED = "Feu", "Source de chaleur répétée"
WARNING = (
    "Détection par satellite, à vérifier sur le terrain. La présence dans une concession ne prouve pas "
    "la responsabilité de son titulaire."
)


def download(days):
    today = datetime.now(timezone.utc).date()
    headers = {"Authorization": f"Bearer {token()}"}
    found = []
    for back in range(days):
        day = today - timedelta(days=back)
        for satellite in firms.SATELLITES:
            answer = requests.get(firms.file_url(day, satellite), headers=headers, timeout=60)
            if answer.status_code == 404:  # not published yet
                logger.info("%s %s: no file yet", satellite[0], day)
                continue
            answer.raise_for_status()
            found += firms.parse(answer.text, satellite[0])
    return found


def key(d):
    return f"{d.satellite}|{d.at:%Y-%m-%dT%H:%M}|{d.lat}|{d.lon}"


def first_of(event):
    return datetime.fromisoformat(event.attributes["first"])


def last_of(event):
    return datetime.fromisoformat(event.attributes["last"])


def events_at(event_type, fire):
    """Our events of the last weeks at the place of this fire, the nearest first."""
    found = []
    for event in Event.objects.filter(
        event_type=event_type,
        event_time__gte=fire.first - HISTORY,
        location__within=Point(fire.lon, fire.lat, srid=4326).buffer(0.05),
    ):
        away = min(firms.distance_m(event.location.y, event.location.x, d.lat, d.lon) for d in fire.detections)
        if away <= firms.SAME_FIRE_M and first_of(event) - HISTORY <= fire.last:
            found.append((away, event))
    return [event for _, event in sorted(found, key=lambda found_event: found_event[0])]


def goes_on(event, fire):
    """An event someone has closed is not reopened: heat that comes back after a silence is a new alert."""
    return event.state != Event.SC_RESOLVED or fire.first - last_of(event) <= firms.SAME_FIRE_GAP


def merged(old, new):
    """What we remember of a place, with new detections."""
    times = [d.at for d in new] + [datetime.fromisoformat(old[k]) for k in ("first", "last") if k in old]
    return {
        "first": min(times).isoformat(),
        "last": max(times).isoformat(),
        "seen": old["seen"] + [key(d) for d in new],
        "days": sorted({*old["days"], *(f"{d.at.astimezone(LOCAL):%Y-%m-%d}" for d in new)}),
        "frp": max([old["frp"]] + [d.frp for d in new]),
        "satellites": sorted({*old["satellites"], *(d.satellite for d in new)}),
        "confidence": sorted({*old["confidence"], *(d.confidence for d in new)}, key=firms.CONFIDENCE.index),
    }


def save_fire(event_type, fire):
    """Returns created, updated or unchanged; None outside Gabon."""
    near = events_at(event_type, fire)
    known = {k for e in near for k in e.attributes["seen"]}
    new = [d for d in fire.detections if key(d) not in known]
    if not new:
        return "unchanged"
    event = next((e for e in near if goes_on(e, fire)), None)
    point = event.location if event else Point(round(fire.lon, 5), round(fire.lat, 5), srid=4326)
    areas = areas_at(point)
    if "Provinces" not in areas:
        return None
    old = event.attributes if event else {"seen": [], "days": [], "frp": 0, "satellites": [], "confidence": []}
    write(event_type, event, point, merged(old, new), areas)
    return "updated" if event else "created"


def write(event_type, event, point, state, areas):
    first, last = datetime.fromisoformat(state["first"]), datetime.fromisoformat(state["last"])
    since = f"{(last - HISTORY).astimezone(LOCAL):%Y-%m-%d}"
    hot_days = [d for d in state["days"] if d >= since]
    nature = REPEATED if len(hot_days) >= REPEATED_DAYS else FIRE

    details = {
        "nature": nature,
        "province": areas["Provinces"],
        "aire_protegee": areas.get("Aires protégées"),
        "concession_forestiere": areas.get("Concessions forestières"),
        "concession_miniere": areas.get("Concessions minières"),
        "premiere_detection": f"{first.astimezone(LOCAL):%d/%m/%Y %H:%M}",
        "derniere_detection": f"{last.astimezone(LOCAL):%d/%m/%Y %H:%M}",
        "jours_detectes": len(hot_days),
        "detections": len(state["seen"]),
        "puissance_max_mw": round(state["frp"], 1),
        "confiance": {"nominal": "Normale", "high": "Élevée"}[state["confidence"][-1]],
        "satellites": ", ".join(state["satellites"]),
        "avertissement": WARNING,
    }
    details = {k: v for k, v in details.items() if v is not None}
    if "aire_protegee" in details:  # even repeated: a fire that lasts there matters more, not less
        priority = Event.PRI_URGENT
    else:
        priority = Event.PRI_REFERENCE if nature == REPEATED else Event.PRI_IMPORTANT

    with transaction.atomic():
        if event is None:
            event = Event(event_type=event_type, location=point, provenance=Event.PC_ANALYZER, priority=priority)
        elif event.attributes["nature"] != nature:  # otherwise the priority may have been changed by a person
            event.priority = priority
        event.title = f"{'Feu' if nature == FIRE else 'Chaleur répétée'} · {short_place(details)}"
        event.event_time = last
        event.attributes = {**(event.attributes or {}), **state, "nature": nature}
        event.save()
        save_details(event, details)


def save_details(event, details):
    record = event.event_details.order_by("created_at").last() or EventDetails(event=event)
    record.data = {"event_details": {**(record.data or {}).get("event_details", {}), **details}}
    record.save()


def forest_loss_near(point):
    """Hectares of the forest losses we know beside a fire."""
    near = EventGeometry.objects.filter(
        event__event_type__value="perte_foret_satellite", geometry__intersects=point.buffer(LOSS_NEAR_DEG)
    ).select_related("event")
    return round(sum(shape.event.attributes.get("surface_ha", 0) for shape in near), 1)


def explain_all(event_type):
    """The likely cause of each fire: seen again at each run, as the fires, the forest losses and the sites change."""
    known, changed = sites.load()["sites"], 0
    recent = datetime.now(timezone.utc) - HISTORY
    for event in Event.objects.filter(event_type=event_type, event_time__gte=recent).exclude(state=Event.SC_RESOLVED):
        seen = [k.split("|") for k in event.attributes["seen"]]
        found = insight.explain(
            [(float(lat), float(lon), int(at[11:13])) for _, at, lat, lon in seen], len(event.attributes["days"]),
            insight.site_near(event.location.y, event.location.x, known), forest_loss_near(event.location),
        )
        if event.attributes.get("insight") == found:
            continue
        cause, clues = insight.in_words(found)
        with transaction.atomic():
            event.attributes = {**event.attributes, "insight": found}
            event.save()
            save_details(event, {"cause_probable": cause, "indices": clues})
        changed += 1
    return changed


def problems(event_type, seen_by_nasa):
    """What must never be: said in the log at each run."""
    events = [e for e in Event.objects.filter(event_type=event_type) if "seen" in e.attributes]
    found = []
    keys = [k for e in events for k in e.attributes["seen"]]
    if len(keys) != len(set(keys)):
        found.append(f"{len(keys) - len(set(keys))} detections saved twice")

    # Whole files are read: what we have of their days and satellites must be in them
    files = {tuple(k.split("T")[0].split("|")) for k in seen_by_nasa}
    withdrawn = [k for k in keys if tuple(k.split("T")[0].split("|")) in files and k not in seen_by_nasa]
    if withdrawn:
        found.append(f"{len(withdrawn)} detections no longer in NASA's files: {', '.join(withdrawn[:5])}")

    still_open = [e for e in events if e.state != Event.SC_RESOLVED]
    twice = [
        f"{a.serial_number} and {b.serial_number}" for i, a in enumerate(still_open) for b in still_open[i + 1:]
        if firms.distance_m(a.location.y, a.location.x, b.location.y, b.location.x) <= firms.SAME_FIRE_M
        and first_of(a) - HISTORY <= last_of(b) and first_of(b) - HISTORY <= last_of(a)
    ]
    if twice:
        found.append(f"same place in two events: {', '.join(twice)}")
    return found


def run(days):
    event_type = EventType.objects.get_by_value("feu_satellite")
    counts = {}
    detections = download(days)
    for fire in sorted(firms.group(detections), key=lambda f: f.first):
        result = save_fire(event_type, fire) or "outside Gabon"
        counts[result] = counts.get(result, 0) + 1
    logger.info("Fires: %s", ", ".join(f"{n} {what}" for what, n in sorted(counts.items())) or "none")
    logger.info("Causes: %s changed", explain_all(event_type))
    for problem in problems(event_type, {key(d) for d in detections}):
        logger.warning("Check: %s", problem)


if __name__ == "__main__":
    serve(run, 2, HOUR_S, START_DAYS)
