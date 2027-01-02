"""Collect and classify northern California vegetation along a drive.

Read only the field observations for species associations and stand structure.
We never infer the age of any given tree. See docs/field/redwood-forest.md.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import time

import numpy as np
import requests
import shapely as sh
from shapely.geometry import shape

CDFW = "https://services2.arcgis.com/Uq9r85Potqm3MfRV/arcgis/rest/services/biosds3196_fpu/FeatureServer/0/query"
STRUCTURE = "https://services8.arcgis.com/1KPhtIUf7Se5uLao/arcgis/rest/services/Redwood_forest_and_protection_2026_12/FeatureServer/1/query"
SCALE = np.array([85350.0, 111320.0])


def windows(paths):
    # Query each common stretch only once. Paths are simplified only for
    # selecting polygons, with enough extra margin to cover the road.
    seen = set()
    for path in paths:
        coords = np.array(json.loads(path.read_bytes())["coordinates"])
        d = np.r_[
            0.0, np.cumsum(np.linalg.norm(np.diff(coords * SCALE, axis=0), axis=1))
        ]
        for start in np.arange(0, d[-1], 8000):
            subset = coords[(d >= start - 500) & (d < start + 8500)]
            if len(subset) < 2 or subset[:, 1].max() < 38.7:
                continue
            line = sh.LineString(subset * SCALE).simplify(40)
            outline = np.round(np.array(line.coords) / SCALE, 5)
            # Substantially overlapping routes can still differ around
            # exits. De-duplicate returned polygons on object ID as well.
            raw = json.dumps(
                dict(paths=[outline.tolist()], spatialReference=dict(wkid=4326)),
                separators=(",", ":"),
            )
            if raw not in seen:
                seen.add(raw)
                yield raw


def collect(folder, paths):
    folder.mkdir(exist_ok=True, parents=True)

    def query(row):
        key, index, geometry = row
        kind = key == "cdfw"
        service = CDFW if kind else STRUCTURE
        opts = dict(
            geometry=geometry,
            geometryType="esriGeometryPolyline",
            spatialRel="esriSpatialRelIntersects",
            distance=465,
            units="esriSRUnit_Meter",
            inSR=4326,
            outSR=4326,
            where="1=1",
            geometryPrecision=6,
            f="geojson",
            returnGeometry="true",
            outFields="OBJECTID,MCVName,CWHRType,HtClass" if kind else "fid,Forest",
            orderByFields="OBJECTID" if kind else "fid",
        )
        file = folder / f"{key}-{index:03}.geojson"
        if (
            file.exists()
            and file.with_suffix(".query").exists()
            and file.with_suffix(".query").read_text() == geometry
        ):
            return
        for attempt in range(4):
            try:
                response = requests.get(service, params=opts, timeout=60)
                response.raise_for_status()
                r = response.json()
                if (
                    r.get("type") != "FeatureCollection"
                    or r.get("exceededTransferLimit")
                    or r.get("properties", {}).get("exceededTransferLimit")
                ):
                    raise ValueError("Incomplete service response: " + str(r)[:180])
                file.write_bytes(response.content)
                file.with_suffix(".query").write_text(geometry)
                print(file.name, len(r["features"]), len(response.content), flush=True)
                return
            except (ValueError, requests.RequestException) as err:
                if attempt == 3:
                    raise
                print(key, index, str(err)[:180], flush=True)
                time.sleep(1 + attempt * 2)

    tasks = [
        (key, i, w) for i, w in enumerate(windows(paths)) for key in ("cdfw", "forest")
    ]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(query, tasks))
    (folder / "index.json").write_text(
        json.dumps([f"{key}-{i:03}.geojson" for key, i, _ in tasks])
    )


def classifier(folder):
    """Read only forest structure from the generalized layer, never tenure."""
    groups = {"cdfw": {}, "forest": {}}
    for key in json.loads((folder / "index.json").read_text()):
        source = key.split("-")[0]
        field = "OBJECTID" if source == "cdfw" else "fid"
        for f in json.loads((folder / key).read_bytes())["features"]:
            props = f["properties"]
            idx = props[field]
            if idx not in groups[source]:
                g = shape(f["geometry"])
                if not g.is_valid:
                    g = sh.make_valid(g)
                sh.prepare(g)
                groups[source][idx] = g, props

    if not all(groups.values()):
        raise ValueError("Missing Northern California vegetation or forest structure")
    indexes = []
    for records in groups.values():
        geometries, props = zip(*(records[k] for k in sorted(records)))
        indexes.append((sh.STRtree(geometries), geometries, props))
    regional = {
        "Redwood": 1,
        "Douglas Fir": 2,
        "Closed-Cone Pine-Cypress": 2,
        "Klamath Mixed Conifer": 2,
        "Montane Hardwood": 3,
        "Montane Riparian": 4,
        "Valley Foothill Riparian": 4,
        "Urban": 0,
        "Cropland": 0,
        "Orchard - Vineyard": 0,
        "Coastal Scrub": 6,
        "Mixed Chaparral": 6,
        "Chamise-Redshank Chaparral": 6,
        "Annual Grassland": 7,
        "Perennial Grassland": 7,
        "Wet Meadow": 7,
        "Pasture": 7,
        "Barren": 8,
        "Eucalyptus": 9,
        "Fresh Emergent Wetland": 4,
        "Saline Emergent Wetland": 10,
    }

    def classify(x, y, types, evt):
        # Douglas-fir/madrone and California mixed-evergreen labels lack
        # the word "conifer" in the national legend. Keep local hardwoods.
        types[np.isin(evt, (7035, 7037, 7039, 7043))] = 2
        types[np.isin(evt, (7014, 7029))] = 3
        if y.max() < 38.7:
            return
        bounds = sh.box(x.min(), y.min(), x.max(), y.max())
        covered = np.zeros_like(x, dtype=bool)
        local_redwood = np.zeros_like(x, dtype=bool)
        tree, areas, props = indexes[0]
        for idx in sorted(tree.query(bounds)):
            p = props[idx]
            name = p.get("MCVName") or ""
            category = p.get("CWHRType")
            kind = regional.get(category)
            if "Sequoia sempervirens" in name:
                kind = 1
            if "Arctostaphylos" in name:
                kind = 11
            if kind is None:
                continue
            mask = sh.contains_xy(areas[idx], x, y)
            types[mask] = kind
            covered[mask] = True
            local_redwood[mask] = kind == 1
        # The structure product is much coarser. It may refine known
        # redwood or a mapped conifer stand in a gap in the regional map.
        # It cannot replace a meadow, settlement, hardwood or river.
        supported = local_redwood | ((~covered) & np.isin(types, [1, 2]))
        tree, areas, props = indexes[1]
        for idx in sorted(tree.query(bounds)):
            kind = {"Old growth": 13, "Second growth": 14}.get(props[idx]["Forest"])
            if kind:
                types[supported & sh.contains_xy(areas[idx], x, y)] = kind

    return classify


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("paths", type=Path, nargs="+")
    collect(**vars(parser.parse_args()))
