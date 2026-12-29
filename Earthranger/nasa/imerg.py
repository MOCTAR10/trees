"""NASA IMERG rain by day (squares of 0.1 degree, about 11 km), and what it means for an unpaved road. No EarthRanger here."""
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import numpy as np
from opera import SEARCH, get

# Late is better, Early comes 10 hours sooner
PRODUCTS = (("GPM_3IMERGDL", "C2723754859-GES_DISC"), ("GPM_3IMERGDE", "C2723754850-GES_DISC"))
FILE = "https://opendap.earthdata.nasa.gov/collections/{collection}/granules/{name}.dap.csv"

WEST, SOUTH, COLUMNS, ROWS, STEP = 8.0, -4.2, 70, 68, 0.1  # Gabon
_x, _y = round((WEST + 180) / STEP), round((SOUTH + 90) / STEP)
PART = f"/precipitation[0][{_x}:1:{_x + COLUMNS - 1}][{_y}:1:{_y + ROWS - 1}]"

DAYS = 7
DRY, FRAGILE, WET = 0, 1, 2
# Millimetres. Working values, not official ones: to be replaced by the rules of the Ministry
LIMITS = ((WET, 50, 100), (FRAGILE, 20, 50))  # level, last day, last three days


class RainError(Exception):
    pass


def files(first, last):
    """{day: (collection, file name)}, the best product of each day."""
    found = {}
    for product, collection in PRODUCTS:
        answer = get(SEARCH, params={
            "short_name": product, "page_size": 100, "temporal": f"{first}T00:00:00Z,{last}T23:59:59Z",
        })
        for entry in answer.json()["feed"]["entry"]:
            day = re.search(r"3IMERG\.(\d{8})-", entry["title"])
            if day:
                found.setdefault(datetime.strptime(day.group(1), "%Y%m%d").date(), (collection, entry["title"]))
    return found


def parse(text):
    """Millimetres of the day, one row by latitude, from south to north."""
    lines = re.findall(r"^/precipitation\[0\]\[\d+\], (.+)$", text, re.M)
    rain = np.array([[float(v) for v in line.split(",")] for line in lines])
    if rain.shape != (COLUMNS, ROWS):
        raise RainError("NASA did not send rain: check the token and the licence")
    return np.where(rain < 0, np.nan, rain).T


def read(token, collection, name):
    url = FILE.format(collection=collection, name=name.replace(":", "%3A"))
    return parse(get(url, params={"dap4.ce": PART}, headers={"Authorization": f"Bearer {token}"}).text)


def last_days(token, today, count=DAYS):
    """(last day, rain of the last days, the newest first). Every day is needed: a gap would look like dry weather."""
    known = files(today - timedelta(days=count + 4), today)
    if not known:
        raise RainError("NASA lists no rain file")
    last = max(known)
    days = [last - timedelta(days=n) for n in range(count)]
    missing = [day for day in days if day not in known]
    if missing:
        raise RainError(f"No rain file for {', '.join(map(str, missing))}")
    with ThreadPoolExecutor(4) as pool:
        return last, np.stack(list(pool.map(lambda day: read(token, *known[day]), days)))


def levels(rain):
    """State of the unpaved roads of each square. Unknown rain stays unknown (-1)."""
    one, three = rain[0], rain[:3].sum(0)
    level = np.full(one.shape, DRY)
    for value, day_limit, three_limit in reversed(LIMITS):
        level[(one >= day_limit) | (three >= three_limit)] = value
    level[np.isnan(three)] = -1
    return level


def summary(last, rain):
    """What the map reads. Squares are numbered from the south-west, row by row, as in roads.py."""
    def numbers(values):
        return [None if np.isnan(v) else round(float(v)) for v in values.ravel()]

    return {
        "last_day": last.isoformat(), "west": WEST, "south": SOUTH, "step": STEP, "columns": COLUMNS, "rows": ROWS,
        "level": levels(rain).ravel().tolist(), "day": numbers(rain[0]), "three_days": numbers(rain[:3].sum(0)),
        "week": numbers(rain[:7].sum(0)),
    }
