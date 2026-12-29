"""Places that may be hot by themselves (oil, industry, mines, sawmills, dumps), from OpenStreetMap (ODbL).

sites.json is a copy, read by insight.py. To renew it, outside the containers: python3 nasa/sites.py > nasa/sites.json
"""
import json
import pathlib
import urllib.parse
import urllib.request

URL = "https://overpass-api.de/api/interpreter"
BOX = "(-4.2,8.3,2.5,14.8)"
QUERY = f"""[out:json][timeout:90];
(nwr["man_made"~"^(flare|petroleum_well|offshore_platform|works|storage_tank|kiln)$"]{BOX};
nwr["landuse"~"^(industrial|landfill|quarry)$"]{BOX};
nwr["industrial"]["man_made"!="water_well"]{BOX};
nwr["power"="plant"]{BOX};);
out tags bb;"""


def kind_of(tags):
    made, industry = tags.get("man_made"), tags.get("industrial")
    if tags.get("content") == "water" or tags.get("plant:source") in ("hydro", "solar"):
        return None
    if made in ("flare", "petroleum_well", "offshore_platform") or industry in ("oil", "refinery") or tags.get("content") == "oil":
        return "oil"
    if industry in ("sawmill", "timber"):
        return "wood"
    if industry in ("mine", "mineral_processing") or tags.get("landuse") == "quarry":
        return "mine"
    if tags.get("landuse") == "landfill":
        return "waste"
    return "power" if tags.get("power") == "plant" else "industry"


def load():
    return json.loads(pathlib.Path(__file__).with_name("sites.json").read_text())


def download():
    request = urllib.request.Request(
        URL, urllib.parse.urlencode({"data": QUERY}).encode(), {"User-Agent": "map-data-fetch/1.0"}
    )
    with urllib.request.urlopen(request, timeout=100) as answer:
        return json.load(answer)


def simplify(found):
    sites = []
    for item in found["elements"]:
        box, kind = item.get("bounds"), kind_of(item["tags"])
        if kind:
            west, south, east, north = (
                (box["minlon"], box["minlat"], box["maxlon"], box["maxlat"]) if box
                else (item["lon"], item["lat"], item["lon"], item["lat"])
            )
            sites.append([kind, item["tags"].get("name") or item["tags"].get("operator"), west, south, east, north])
    return {"date": found["osm3s"]["timestamp_osm_base"][:10], "sites": sites}


if __name__ == "__main__":
    print(json.dumps(simplify(download()), ensure_ascii=False).replace("], [", "],\n["))
