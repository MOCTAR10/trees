"""Rain of the last days for the roads of the map: writes rain.json, that the web client reads. No event, no alert.

python /nasa/rain.py            every three hours
python /nasa/rain.py --days 7   once
"""
import json
import pathlib
from datetime import datetime

import common
import imerg

OUT = pathlib.Path("/live/rain.json")
EVERY_S = 3 * common.HOUR_S


def run(_days):
    last, rain = imerg.last_days(common.token(), datetime.now(common.LOCAL).date())
    found = imerg.summary(last, rain)
    fresh = OUT.with_suffix(".tmp")  # the map never reads half a file
    fresh.write_text(json.dumps(found, separators=(",", ":")))
    fresh.chmod(0o644)
    fresh.replace(OUT)
    wet = sum(level == imerg.WET for level in found["level"])
    common.logger.info("Rain until %s: %s very wet squares of %s", last, wet, len(found["level"]))


if __name__ == "__main__":
    common.serve(run, imerg.DAYS, EVERY_S)
