"""Cache the CDFW VegCAMP polygons queried along the public Highway 1 drive.

Sources ds3193 and ds2945, CC BY 4.0. See docs/field/coastal-vegetation.md.
Keep the original responses outside the repository.
"""

import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
import time

import numpy as np
import requests
from shapely import LineString

ROUTE = Path(__file__).resolve().parents[2] / "data/corridors/highway-1-south.json"
SERVICE = "https://services2.arcgis.com/Uq9r85Potqm3MfRV/arcgis/rest/services"
# Kilometres along the public route. Shorter sections keep even the winding
# stretches under the server's URL length limit. Garrapata has a separate map.
BREAKS = (0, 21, 36, 51, 71, 91, 112, 134, 167, 194, 207, 214, 221)
WINDOWS = [(3193, a, b) for a, b in zip(BREAKS, BREAKS[1:])] + [(2945, 7, 21)]
SCALE = np.array([90400.0, 111320.0])


def stations():
    route = json.loads(ROUTE.read_text())
    xy = np.array(route["coordinates"])
    lon, lat = xy.T
    dx = np.diff(lon) * np.cos(np.radians((lat[1:] + lat[:-1]) / 2))
    d = np.r_[0, np.cumsum(np.hypot(dx, np.diff(lat)) * 111195)]
    return xy, d * (route["distance"] / d[-1])


def parameters(xy, d, code, start, end):
    # Simplification applies only to the spatial filter. The drive keeps
    # every vertex, and the service returns complete source polygons.
    points = xy[(d >= start * 1000 - 220) & (d < end * 1000 + 220)]
    line = LineString(points * SCALE).simplify(51)
    coords = np.round(np.array(line.coords) / SCALE, 5)
    geometry = {"paths": [coords.tolist()], "spatialReference": {"wkid": 4326}}
    fields = "OBJECTID,MCVName,MapClass,CalVegType,CWHRType"
    if code == 3193:
        fields += ",TreeCover,ShrubCover,Height"
    return dict(
        geometry=json.dumps(geometry, separators=(",", ":")),
        geometryType="esriGeometryPolyline",
        inSR=4326,
        outSR=4326,
        distance=160,
        units="esriSRUnit_Meter",
        spatialRel="esriSpatialRelIntersects",
        returnGeometry="true",
        outFields=fields,
        orderByFields="OBJECTID",
        f="geojson",
        geometryPrecision=6,
    )


def validate(body, path):
    data = json.loads(body)
    if (
        data.get("type") != "FeatureCollection"
        or not isinstance(data.get("features"), list)
        or data.get("exceededTransferLimit")
        or data.get("properties", {}).get("exceededTransferLimit")
        or any(
            not row.get("geometry")
            or "OBJECTID" not in row["properties"]
            or "MapClass" not in row["properties"]
            for row in data["features"]
        )
    ):
        raise ValueError(f"Invalid or incomplete CDFW response for {path.name}")


def retrieve(directory):
    target = Path(directory)
    target.mkdir(parents=True, exist_ok=True)
    xy, d = stations()
    for code, start, end in WINDOWS:
        path = target / f"habitat{code}-{start}.geojson"
        if path.exists():
            validate(path.read_bytes(), path)
            continue
        url = f"{SERVICE}/biosds{code}_fpu/FeatureServer/0/query"
        response = requests.get(url, params=parameters(xy, d, code, start, end), timeout=50)
        response.raise_for_status()
        validate(response.content, path)
        with NamedTemporaryFile(dir=target, delete=False) as temp:
            temp.write(response.content)
        Path(temp.name).replace(path)
        time.sleep(0.6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Regional work directory's veg/ subfolder")
    retrieve(parser.parse_args().directory)
