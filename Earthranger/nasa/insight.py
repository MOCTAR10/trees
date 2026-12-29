"""What may have caused a fire: simple clues, each with a weight. An estimate to help choose what to check, never a proof."""
from firms import distance_m

SITE_M = 500  # a VIIRS pixel is 375 m wide
STILL_M = 750
LONG_DAYS = 3

# Which cause each clue speaks for, and how much
WEIGHTS = {
    "site": ("fixed", 3), "many_days": ("fixed", 2), "still": ("fixed", 1),
    "forest_loss": ("vegetation", 3), "one_day": ("vegetation", 1), "day_only": ("vegetation", 1), "spreads": ("vegetation", 1),
}
ENOUGH = 2
LIKELY, VERY_LIKELY = 3, 4

SITES = {
    "oil": "Installation pétrolière ou torchère", "wood": "Scierie", "mine": "Mine ou carrière", "waste": "Décharge",
    "power": "Centrale électrique", "industry": "Installation industrielle",
}
LIKELIHOOD = {1: "faible", 2: "moyenne", 3: "forte"}


def site_near(lat, lon, sites):
    """The nearest known site, one of a precise kind first: (kind, name, metres), or None."""
    found = []
    for kind, name, west, south, east, north in sites:
        away = distance_m(lat, lon, min(max(lat, south), north), min(max(lon, west), east))
        if away <= SITE_M:
            found.append((kind == "industry", away, kind, name))
    if not found:
        return None
    _, away, kind, name = min(found, key=lambda site: site[:2])
    return kind, name, away


def explain(seen, days, site, loss_ha):
    """seen: (lat, lon, hour UTC) of each detection; days: how many days hot; loss_ha: forest lost beside it."""
    clues = []
    if site:
        clues.append({"key": "site", "site": site[0], "name": site[1]})
    if days >= LONG_DAYS:
        clues.append({"key": "many_days", "count": days})
    spread = max(distance_m(a[0], a[1], b[0], b[1]) for a in seen for b in seen)
    if spread > STILL_M:
        clues.append({"key": "spreads"})
    elif days >= LONG_DAYS:
        clues.append({"key": "still"})
    if loss_ha:
        clues.append({"key": "forest_loss", "ha": loss_ha})
    if days == 1:
        clues.append({"key": "one_day"})
    if all(6 <= hour < 18 for _, _, hour in seen):
        clues.append({"key": "day_only"})

    scores = {"fixed": 0, "vegetation": 0}
    for clue in clues:
        side, weight = WEIGHTS[clue["key"]]
        clue["for"] = side
        scores[side] += weight
    cause = max(scores, key=scores.get)
    lead = scores[cause] - min(scores.values())
    if scores[cause] < ENOUGH or not lead:
        return {"cause": "unknown", "likelihood": 0, "clues": clues}
    return {"cause": cause, "likelihood": 3 if lead >= VERY_LIKELY else 2 if lead >= LIKELY else 1, "clues": clues}


def in_words(insight):
    """For the form of the event, in French as its other fields: the cause, then the clues."""
    words = {
        "site": lambda c: f"{SITES[c['site']]} à moins de {SITE_M} m" + (f" ({c['name']})" if c["name"] else ""),
        "many_days": lambda c: f"chaleur sur {c['count']} jours",
        "still": lambda c: "reste au même endroit",
        "spreads": lambda c: "s'étend ou se déplace",
        "forest_loss": lambda c: f"perte de forêt à côté ({c['ha']} ha)",
        "one_day": lambda c: "vu un seul jour",
        "day_only": lambda c: "vu seulement de jour",
    }
    site = next((c for c in insight["clues"] if c["key"] == "site"), None)
    cause = {
        "fixed": SITES[site["site"]] if site else "Source fixe non répertoriée (torchère, usine, camp…)",
        "vegetation": "Feu de végétation ou brûlage",
        "unknown": "Indéterminée",
    }[insight["cause"]]
    if insight["likelihood"]:
        cause += f", probabilité {LIKELIHOOD[insight['likelihood']]} (estimation)"
    return cause, " ; ".join(words[c["key"]](c) for c in insight["clues"])
