"""Fetch selection boundaries for area.py into a local working directory.

The survey publishes the intersecting cell numbers only. Keep county and
state polygons out of the distribution. See docs/field/carmel-survey.md.
"""

import argparse
import json
from pathlib import Path

import requests
import shapely as sh
from shapely.geometry import shape

CENSUS = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer"
COUNTY = "https://maps.co.monterey.ca.us/server/rest/services/Planning/County_Planning_Areas/FeatureServer/1"
PARKS = "https://services2.arcgis.com/AhxrK3F6WM8ECvDi/arcgis/rest/services/ParkBoundaries/FeatureServer/0"


def query(layer, where, fields="*", **options):
    result = requests.get(
        layer + "/query",
        params=dict(
            f="geojson",
            where=where,
            outFields=fields,
            outSR=4326,
            returnGeometry="true",
            **options,
        ),
        timeout=90,
    )
    result.raise_for_status()
    data = result.json()
    if (
        not data.get("features")
        or data.get("exceededTransferLimit")
        or data.get("properties", {}).get("exceededTransferLimit")
    ):
        raise ValueError(f"Empty or truncated response for {layer}")
    return data


def build(target):
    target.mkdir(parents=True, exist_ok=True)
    for key, layer, code in [
        ("carmel", 4, "0611250"),
        ("carmel-valley-village", 5, "0611324"),
        ("carmel-valley", None, "12"),
    ]:
        if layer is None:
            result = query(COUNTY, "AREA_NAM_1='Carmel Valley Master Plan'")
            identifier = "AREA_PLAN1"
        else:
            result = query(f"{CENSUS}/{layer}", f"GEOID='{code}'", "GEOID,NAME")
            identifier = "GEOID"
        (feature,) = result["features"]
        if str(feature["properties"][identifier]) != code:
            raise ValueError(f"Unexpected boundary for {key}")
        geo = sh.make_valid(shape(feature["geometry"]))
        if geo.geom_type not in ("Polygon", "MultiPolygon") or geo.is_empty:
            raise ValueError(f"Check boundary geometry for {key}")
        feature["geometry"] = sh.geometry.mapping(geo)
        (target / (key + ".geojson")).write_text(json.dumps(feature))

    parks = query(
        PARKS,
        "1=1",
        inSR=4326,
        geometryType="esriGeometryEnvelope",
        geometry="-122.02,35.2,-120.6,36.68",
        spatialRel="esriSpatialRelIntersects",
    )
    (target / "parks.geojson").write_text(json.dumps(parks))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    build(parser.parse_args().target)
