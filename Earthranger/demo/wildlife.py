"""Demo animals: invented positions, but plausible ones. Never mix them with real collars: remove this service first.

python /demo/wildlife.py           adds the positions since the last one, then goes on every half hour
python /demo/wildlife.py --remove  deletes these animals and their positions

Each animal keeps to its park and goes between a few favourite places (clearing, river, fruit trees): long stays there
and quick walks between them, at the hours of its species.
"""
import argparse
import logging
import math
import random
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import site_context  # noqa: F401  (starts Django, chooses the site)
from django.contrib.gis.geos import Point
from django.db import close_old_connections, transaction

from mapping.models import SpatialFeature
from observations.models import Observation, Source, SourceProvider, Subject, SubjectGroup, SubjectSource, SubjectStatus

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
logging.getLogger("datadog").setLevel(logging.CRITICAL)  # no statistics server here
logger = logging.getLogger("demo.wildlife")

LOCAL = ZoneInfo("Africa/Libreville")
HISTORY = timedelta(days=60)
EVERY_S = 1800
GROUP = "Faune (démonstration)"
DEGREE_M = 111_320


@dataclass
class Species:
    subtype: str
    label: str
    latin: str
    status: str
    tracking: str
    color: str
    every_h: int  # between two positions
    hours: range  # local hours with positions
    active: tuple  # local hours of the long walks
    walk_m: float  # per hour, between two places
    stay_m: float  # per hour, around a place
    range_m: float  # distance of the places from the centre
    stay_h: tuple  # shortest and longest stay at a place


DAY = range(24)
ELEPHANT = Species(
    "forest_elephant", "Éléphant de forêt", "Loxodonta cyclotis", "En danger critique (UICN)", "Collier GPS",
    "217, 119, 6", 1, DAY, (0, 1, 2, 3, 4, 5, 6, 16, 17, 18, 19, 20, 21, 22, 23), 800, 130, 11000, (8, 40),
)
PANTHER = Species(
    "leopard", "Panthère (léopard)", "Panthera pardus", "Vulnérable (UICN)", "Collier GPS",
    "124, 58, 237", 2, DAY, (0, 1, 2, 3, 4, 5, 18, 19, 20, 21, 22, 23), 900, 60, 7000, (6, 30),
)
GORILLA = Species(
    "gorilla", "Gorille des plaines de l'Ouest", "Gorilla gorilla gorilla", "En danger critique (UICN)",
    "Groupe suivi à pied par les pisteurs", "13, 148, 136", 1, range(6, 18), tuple(range(7, 17)), 280, 45, 2500, (4, 20),
)

# name, species, sex, park, centre of its range (latitude, longitude)
ANIMALS = (
    ("Moabi", ELEPHANT, "male", "Parc national de la Lopé", (-0.45, 11.58)),
    ("Ozigo", ELEPHANT, "female", "Parc national de l'Ivindo", (0.12, 12.62)),
    ("Okala", ELEPHANT, "female", "Parc national de Loango", (-2.17, 9.63)),
    ("Ébène", PANTHER, "male", "Parc national de la Lopé", (-0.72, 11.48)),
    ("Padouk", PANTHER, "female", "Parc national de l'Ivindo", (0.02, 12.82)),
    ("Groupe Iboga", GORILLA, None, "Parc national de  Moukalaba - Doudou", (-2.42, 10.45)),
    ("Groupe Ilomba", GORILLA, None, "Parc national de Loango", (-2.05, 9.58)),
)

# Only these animals are counted and removed, not the others of the « demo » provider
SOURCE_IDS = [f"demo-{animal[0]}" for animal in ANIMALS]


def moved(lat, lon, metres, angle):
    return (
        lat + metres * math.sin(angle) / DEGREE_M,
        lon + metres * math.cos(angle) / (DEGREE_M * math.cos(math.radians(lat))),
    )


def favourite_places(rng, centre, species, inside):
    places = []
    while len(places) < 6:
        place = moved(*centre, species.range_m * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi))
        if inside(*place):
            places.append(place)
    return places


def step(rng, species, places, state, at, inside):
    """Next (latitude, longitude) and state {place, until}. until: the time to leave for another place."""
    lat, lon = state["at"]
    target = places[state["place"]]
    dy, dx = target[0] - lat, (target[1] - lon) * math.cos(math.radians(lat))
    away = math.hypot(dx, dy) * DEGREE_M
    hour = at.astimezone(LOCAL).hour

    if away > 4 * species.stay_m:  # on the way
        pace = species.walk_m if hour in species.active else species.stay_m
        metres = min(away, pace * species.every_h * rng.uniform(0.5, 1.3))
        spread = 0.5
    else:
        if state["until"] is None:
            state["until"] = (at + timedelta(hours=rng.uniform(*species.stay_h))).isoformat()
        elif at.isoformat() >= state["until"] and hour in species.active:
            state["place"] = rng.choice([i for i in range(len(places)) if i != state["place"]])
            state["until"] = None
        metres = species.stay_m * species.every_h * abs(rng.gauss(0, 1))
        spread = math.pi

    for _ in range(20):  # turn until the step stays in the park
        there = moved(lat, lon, metres, math.atan2(dy, dx) + rng.uniform(-spread, spread))
        if inside(*there):
            state["at"] = there
            break
        spread = math.pi
    return state


def ensure_animal(name, species, sex, park):
    provider = SourceProvider.objects.get(provider_key="demo")
    source, _ = Source.objects.get_or_create(
        provider=provider, manufacturer_id=f"demo-{name}", defaults={"source_type": "tracking-device"}
    )
    link = SubjectSource.objects.filter(source=source).select_related("subject").first()
    subject = link.subject if link else Subject(name=name)
    subject.subject_subtype_id = species.subtype
    subject.additional = {
        "rgb": species.color, "sex": sex or "", "region": " ".join(park.split()), "country": "Gabon",
        "espece": species.label, "nom_scientifique": species.latin, "statut": species.status,
        "suivi": species.tracking, "demonstration": True,
    }
    subject.save()
    if not link:
        SubjectSource.objects.create(subject=subject, source=source)
    group, _ = SubjectGroup.objects.get_or_create(name=GROUP)
    group.subjects.add(subject)
    return subject, source


def advance(name, species, sex, park, centre, now):
    subject, source = ensure_animal(name, species, sex, park)
    boundary = SpatialFeature.objects.get(external_source="trees", name=park).feature_geometry.prepared

    def inside(lat, lon):
        return boundary.contains(Point(lon, lat, srid=4326))

    places = favourite_places(random.Random(name), centre, species, inside)
    last = Observation.objects.filter(source=source).order_by("-recorded_at").first()
    if last:
        at, state = last.recorded_at, {**last.additional["walk"], "at": (last.location.y, last.location.x)}
    else:
        at = (now - HISTORY).replace(minute=0, second=0, microsecond=0)
        state = {"at": places[0], "place": 0, "until": None}

    new = []
    while (at := at + timedelta(hours=species.every_h)) <= now:
        if at.astimezone(LOCAL).hour not in species.hours:
            continue
        rng = random.Random(f"{name} {at.isoformat()}")
        state = step(rng, species, places, state, at, inside)
        lat, lon = state["at"]
        new.append(Observation(
            source=source, recorded_at=at + timedelta(minutes=rng.uniform(0, 4)) if at < now - timedelta(minutes=5) else at,
            location=Point(round(lon, 6), round(lat, 6), srid=4326),
            additional={"walk": {"place": state["place"], "until": state["until"]}},
        ))
        at = new[-1].recorded_at.replace(minute=0, second=0, microsecond=0)
    if len(new) > 5:  # the history: no live message for each
        Observation.objects.bulk_create(new[:-1], batch_size=500)
        new = new[-1:]
    for observation in new:
        observation.save()
    if new:
        SubjectStatus.objects.maintain_subject_status(str(subject.id))
    return len(new)


def run():
    now = datetime.now(timezone.utc)
    for animal in ANIMALS:
        with transaction.atomic():
            advance(*animal, now)
    logger.info("Demo animals: %s", Observation.objects.filter(source__manufacturer_id__in=SOURCE_IDS).count())


def remove():
    sources = Source.objects.filter(provider__provider_key="demo", manufacturer_id__in=SOURCE_IDS)
    Subject.objects.filter(subjectsource__source__in=sources).delete()
    Observation.objects.filter(source__in=sources).delete()
    sources.delete()
    SubjectGroup.objects.filter(name=GROUP).delete()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--remove", action="store_true")
    if parser.parse_args().remove:
        return remove()
    while True:
        close_old_connections()
        try:
            run()
        except Exception:
            logger.exception("The demo animals did not move")
        time.sleep(EVERY_S)


if __name__ == "__main__":
    main()
