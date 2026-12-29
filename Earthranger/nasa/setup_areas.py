"""Boundaries and event types of the satellite alerts. Safe to run again: python /nasa/setup_areas.py

areas.geojson is a copy of the layers of Trees: provinces (geoBoundaries, CC BY-SA 3.0), protected areas and
concessions (Global Forest Watch), simplified to about 50 m.
"""
import json
import pathlib

import site_context  # noqa: F401  (starts Django, chooses the site)
from django.contrib.gis.geos import GEOSGeometry

from activity.models import EventCategory, EventType
from mapping.models import DisplayCategory, SpatialFeature, SpatialFeatureType

LAYERS = {
    "provinces": ("Provinces", "#444444", 0.0, 1.5),
    "protected_areas": ("Aires protégées", "#2E7D32", 0.15, 1.5),
    "logging_concessions": ("Concessions forestières", "#B7791F", 0.08, 1),
    "mining_concessions": ("Concessions minières", "#6B4FA0", 0.08, 1),
}

FIRE_FIELDS = {
    "nature": "Nature",
    "cause_probable": "Cause probable",
    "indices": "Indices",
    "province": "Province",
    "aire_protegee": "Aire protégée",
    "concession_forestiere": "Concession forestière (tracé public, à vérifier)",
    "concession_miniere": "Concession minière (tracé public, à vérifier)",
    "premiere_detection": "Première détection (heure de Libreville)",
    "derniere_detection": "Dernière détection (heure de Libreville)",
    "jours_detectes": "Jours avec détection sur 30 jours",
    "detections": "Nombre de détections",
    "puissance_max_mw": "Puissance maximale (MW)",
    "confiance": "Confiance de la NASA",
    "satellites": "Satellites",
    "avertissement": "À savoir",
}
LOSS_FIELDS = {
    "surface_ha": "Surface perdue (hectares)",
    "province": "Province",
    "aire_protegee": "Aire protégée",
    "concession_forestiere": "Concession forestière (tracé public, à vérifier)",
    "concession_miniere": "Concession minière (tracé public, à vérifier)",
    "premiere_perte": "Première perte vue le",
    "derniere_perte": "Dernière perte vue le",
    "pente_pct": "Pente médiane (%, approximative)",
    "pente_forte_part": "Part de la surface à plus de 30 % de pente (%)",
    "cours_eau_m": "Distance au cours d'eau probable le plus proche (m)",
    "avertissement": "À savoir",
}
NUMBERS = {
    "jours_detectes", "detections", "puissance_max_mw", "surface_ha", "pente_pct", "pente_forte_part", "cours_eau_m",
}

EVENT_TYPES = (
    ("feu_satellite", "Feu (NASA)", "Feu détecté par satellite", "fire_rep", "Point", FIRE_FIELDS),
    (
        "perte_foret_satellite", "Perte de forêt (NASA)", "Perte de forêt vue par satellite",
        "deforestation_rep", "Polygon", LOSS_FIELDS,
    ),
)


def load_areas():
    category, _ = DisplayCategory.objects.get_or_create(name="Gabon")
    types = {}
    for kind, (name, color, opacity, width) in LAYERS.items():
        types[kind], _ = SpatialFeatureType.objects.update_or_create(
            name=name,
            defaults={
                "display_category": category,
                "presentation": {
                    "stroke": color, "stroke-width": width, "stroke-opacity": 0.8,
                    "fill": color, "fill-opacity": opacity,
                },
            },
        )
    features = json.loads(pathlib.Path(__file__).with_name("areas.geojson").read_text())["features"]
    for feature in features:
        properties = feature["properties"]
        SpatialFeature.objects.update_or_create(
            external_id=properties["id"],
            defaults={
                "feature_type": types[properties["kind"]],
                "name": properties["name"] or LAYERS[properties["kind"]][0],
                "external_source": "trees",
                "attributes": properties["attrs"],
                "feature_geometry": GEOSGeometry(json.dumps(feature["geometry"]), srid=4326),
            },
        )
    print(f"{len(features)} areas loaded")


def create_event_types():
    category, _ = EventCategory.objects.get_or_create(value="satellite", defaults={"display": "Alertes satellite"})
    for value, display, title, icon, geometry, fields in EVENT_TYPES:
        properties = {
            key: {"type": "number" if key in NUMBERS else "string", "title": label, "readonly": True}
            for key, label in fields.items()
        }
        schema = {
            "schema": {
                "$schema": "http://json-schema.org/draft-04/schema#",
                "title": title,
                "type": "object",
                "properties": properties,
            },
            "definition": list(fields),
        }
        EventType.objects.update_or_create(
            value=value,
            defaults={
                "display": display,
                "category": category,
                "icon": icon,
                "geometry_type": geometry,
                "default_priority": 200,
                "schema": json.dumps(schema, ensure_ascii=False, indent=2),
            },
        )
    print(f"{len(EVENT_TYPES)} event types ready")


if __name__ == "__main__":
    load_areas()
    create_event_types()
