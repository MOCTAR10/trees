"""NASA FIRMS files (VIIRS, NOAA-20 and NOAA-21): reading, and grouping detections into fires. No EarthRanger here."""
import csv
import io
import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

HOST = "https://nrt3.modaps.eosdis.nasa.gov/api/v2/content/archives/FIRMS"
REGION = "Northern_and_Central_Africa"
SATELLITES = (
    ("NOAA-20", "noaa-20-viirs-c2", "J1_VIIRS_C2", "VJ114IMGTDL_NRT"),
    ("NOAA-21", "noaa-21-viirs-c2", "J2_VIIRS_C2", "VJ214IMGTDL_NRT"),
)
# Around Gabon; the provinces then decide
WEST, SOUTH, EAST, NORTH = 8.3, -4.2, 14.8, 2.5

# Two detections are the same fire within this distance and this silence (a cloudy day must not cut a fire in two)
SAME_FIRE_M = 750
SAME_FIRE_GAP = timedelta(hours=48)

CONFIDENCE = ("low", "nominal", "high")


class FirmsError(Exception):
    pass


@dataclass
class Detection:
    lat: float
    lon: float
    at: datetime
    satellite: str
    confidence: str
    frp: float


@dataclass
class Fire:
    detections: list = field(default_factory=list)

    @property
    def first(self):
        return min(d.at for d in self.detections)

    @property
    def last(self):
        return max(d.at for d in self.detections)

    @property
    def lat(self):
        return sum(d.lat for d in self.detections) / len(self.detections)

    @property
    def lon(self):
        return sum(d.lon for d in self.detections) / len(self.detections)


def file_url(day, satellite):
    _, folder, prefix, product = satellite
    return f"{HOST}/{folder}/{REGION}/{prefix}_{REGION}_{product}_{day:%Y%j}.txt"


def parse(text, satellite_name):
    """Detections around Gabon, without those NASA itself trusts little."""
    if not text.startswith("latitude,"):
        # An expired token or a licence to accept gives a web page with status 200
        raise FirmsError("NASA did not send a data file: check the token and the licence")
    found = []
    for row in csv.DictReader(io.StringIO(text)):
        lat, lon = float(row["latitude"]), float(row["longitude"])
        if SOUTH < lat < NORTH and WEST < lon < EAST and row["confidence"] != "low":
            at = datetime.strptime(f"{row['acq_date']} {row['acq_time']}", "%Y-%m-%d %H:%M")
            found.append(
                Detection(lat, lon, at.replace(tzinfo=timezone.utc), satellite_name, row["confidence"], float(row["frp"]))
            )
    return found


def distance_m(lat1, lon1, lat2, lon2):
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    return 6371000 * math.hypot(x, math.radians(lat2 - lat1))


def group(detections):
    """Fires: detections linked step by step by distance and time."""
    fires = []
    for d in sorted(detections, key=lambda d: d.at):
        near = [
            f for f in fires
            if any(
                d.at - o.at <= SAME_FIRE_GAP and distance_m(d.lat, d.lon, o.lat, o.lon) <= SAME_FIRE_M
                for o in f.detections
            )
        ]
        joined = Fire([o for f in near for o in f.detections] + [d])
        fires = [f for f in fires if f not in near] + [joined]
    return fires
