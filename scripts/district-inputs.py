"""Collect or verify one public district for district-survey.py. Offline by default."""

import argparse
from hashlib import file_digest, sha256
from io import BytesIO
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from urllib.parse import urlencode, urlsplit

import numpy as np
from PIL import Image
import requests

AREAS = {
    "troutdale": (-122.433, 45.505, -122.366, 45.567),
    "russian-hill": (-122.4282, 37.7948, -122.4054, 37.812),
}
TIGER = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query"
SF = "https://raw.githubusercontent.com/codeforamerica/click_that_hood/fb1c363b3624a256d42f00788fca96d9faf43a45/public/data/san-francisco.geojson"
TREES = "https://data.sfgov.org/resource/tkzw-k3nq.json"
OVERPASS = "https://overpass-api.de/api/interpreter"
ORTHO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
DOGAMI = "https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/"
EPT = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23/"
QUERIES = {
    "roads": ['way["highway"]', 'rel["type"="restriction"]'],
    "buildings": ['way["building"]', 'rel["building"]'],
    "places": [
        'nwr["shop"]',
        'nwr["amenity"]',
        'nwr["tourism"]',
        'nwr["office"]["name"]',
        'nwr["craft"]["name"]',
        'nwr["leisure"]["name"]',
    ],
    "controls": [
        'node["traffic_sign"]',
        'way["traffic_sign"]',
        'node["emergency"="fire_hydrant"]',
        'node["railway"="level_crossing"]',
        'node["man_made"="gantry"]',
        'way["man_made"="gantry"]',
        'way["advertising"]',
        'node["advertising"]',
        'node["information"="guidepost"]',
        'rel["type"="destination_sign"]',
    ],
    "features": [
        'node["natural"="tree"]',
        'node["highway"]',
        'node["barrier"]',
        'way["barrier"]',
        'way["natural"="tree_row"]',
        'way["landuse"]',
        'way["leisure"="park"]',
        'way["amenity"="parking"]',
    ],
}


def encoded(data):
    return json.dumps(data, separators=(",", ":"), allow_nan=False).encode()


def checked_json(data):
    value = json.loads(data)
    if isinstance(value, dict) and ("error" in value or "remark" in value):
        raise ValueError(str(value.get("error") or value.get("remark"))[:200])
    return value


def write(path, data):
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_bytes(data)
    tmp.replace(path)


def get(url):
    """Use only public, fixed endpoints. Never cache an error response."""
    for attempt in range(3):
        try:
            with requests.get(
                url,
                timeout=(10, 75),
                stream=True,
                allow_redirects=False,
                headers={
                    "User-Agent": "Byway district survey +https://github.com/ericksoa/byway"
                },
            ) as r:
                if (
                    r.status_code not in (408, 429, 500, 502, 503, 504)
                    and r.status_code != 200
                ):
                    raise ValueError(
                        f"HTTP {r.status_code} from {urlsplit(url).netloc}"
                    )
                r.raise_for_status()
                data = bytearray()
                for block in r.iter_content(256 * 1024):
                    data.extend(block)
                    if len(data) > 64 * 1024 * 1024:
                        raise ValueError("Unexpectedly large source response")
                return bytes(data)
        except requests.RequestException as error:
            if attempt == 2:
                raise
            delay = 4 * (2**attempt)
            if error.response is not None and error.response.status_code == 429:
                header = error.response.headers.get("Retry-After", "30")
                if not header.isdigit() or int(header) > 90:
                    raise
                delay = max(delay, int(header))
            time.sleep(delay)


class Cache:
    def __init__(self, args):
        self.area = args.area
        self.root = args.work.resolve()
        self.folder = self.root / args.area
        self.fetch = args.fetch
        self.folder.mkdir(parents=True, exist_ok=True)
        self.manifest = self.folder / "inputs-manifest.json"
        self.prior = (
            json.loads(self.manifest.read_text())["files"]
            if self.manifest.exists()
            else {}
        )
        self.files = {}

    def record(self, path, source, **metadata):
        key = path.relative_to(self.root).as_posix()
        with path.open("rb") as stream:
            digest = file_digest(stream, "sha256").hexdigest()
        if key in self.prior and self.prior[key]["sha256"] != digest:
            raise ValueError(
                f"{key} differs from the recorded snapshot. Refresh in a new work directory."
            )
        self.files[key] = dict(sha256=digest, source=source, **metadata)

    def read(self, path, url, decode=checked_json, transform=None, record=True):
        if path.is_file():
            result = decode(path.read_bytes())
        else:
            if not self.fetch:
                raise FileNotFoundError(
                    f"{path} is missing. Add --fetch to collect public data."
                )
            data = get(url)
            if transform:
                data = transform(data)
            result = decode(data)
            write(path, data)
            if url.startswith(OVERPASS):
                time.sleep(3)
        if record:
            self.record(path, url)
        return result


def outlines(cache):
    sf = cache.area == "russian-hill"
    url = (
        SF
        if sf
        else TIGER
        + "?"
        + urlencode(
            dict(
                where="STATE='41' AND BASENAME='Troutdale'",
                outFields="NAME,GEOID",
                returnGeometry="true",
                outSR=4326,
                geometryPrecision=7,
                f="geojson",
            )
        )
    )

    def extract(data):
        features = [
            f
            for f in checked_json(data)["features"]
            if f["properties"].get("name") == "Russian Hill"
        ]
        return encoded(dict(type="FeatureCollection", features=features))

    def validate(data):
        (feature,) = checked_json(data)["features"]
        if sf:
            if (
                sha256(data).hexdigest()
                != "2c970f986746966e63c78680dc688be3b721672f7654b15cfec20fae16d30252"
            ):
                raise ValueError(
                    "Russian Hill boundary differs from the pinned geometry"
                )
        elif feature["properties"]["GEOID"] != "4174850":
            raise ValueError("Unexpected Census place")
        return feature["geometry"]

    geometry = cache.read(
        cache.root / f"{cache.area}-boundary.json",
        url,
        validate,
        extract if sf else None,
    )
    polys = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        polys = [polys]
    x, y = zip(*(point for poly in polys for ring in poly for point in ring))
    bbox = ",".join(
        str(round(v, 6))
        for v in (min(y) - 0.00085, min(x) - 0.0012, max(y) + 0.00085, max(x) + 0.0012)
    )

    def osm(data):
        response = checked_json(data)
        if not response.get("elements") or not response.get("osm3s", {}).get(
            "timestamp_osm_base"
        ):
            raise ValueError("Missing Overpass records or timestamp")
        return response

    for kind, clauses in QUERIES.items():
        stem = cache.root / f"{cache.area}-{kind}"
        query = (
            (
                "[out:json][timeout:15];("
                if kind == "controls"
                else "[out:json][timeout:55];("
            )
            + "".join(f"{part}({bbox});" for part in clauses)
            + ");out "
            + ("center;" if kind == "places" else "body geom;")
        )
        q = stem.with_suffix(".query")
        if q.exists() and q.read_text().strip() != query:
            raise ValueError(f"{q} does not match the current boundary or query")
        if not q.exists():
            write(q, query.encode())
        path = stem.with_suffix(".json")
        response = cache.read(
            path, OVERPASS + "?" + urlencode({"data": query}), osm, record=False
        )
        cache.record(
            path,
            OVERPASS,
            query=q.name,
            osmBase=response["osm3s"]["timestamp_osm_base"],
        )
        cache.record(q, OVERPASS)


def rasters(cache):
    sf = cache.area == "russian-hill"
    n = 1 if sf else 2
    w, s, e, north = AREAS[cache.area]
    dx, dy = (e - w) / n, (north - s) / n

    def image(size, mode):
        def check(data):
            with Image.open(BytesIO(data)) as im:
                if im.size != size or im.mode != mode:
                    raise ValueError(f"Unexpected raster {im.size} {im.mode}")
                im.load()

        return check

    def extent(data):
        info = checked_json(data)
        ext = info.get("extent", info)
        if ext["spatialReference"].get("latestWkid") != 3857 or not (
            ext["xmin"] < ext["xmax"] and ext["ymin"] < ext["ymax"]
        ):
            raise ValueError("Unexpected USGS extent")
        return ext

    def tiff(data):
        export = checked_json(data)
        url = export["href"]
        if (
            urlsplit(url).scheme != "https"
            or urlsplit(url).netloc != urlsplit(DOGAMI).netloc
        ):
            raise ValueError("Unexpected DOGAMI download host")
        return get(url)

    for i in range(n):
        for j in range(n):
            bbox = ",".join(
                str(round(v, 6))
                for v in (w + i * dx, s + j * dy, w + (i + 1) * dx, s + (j + 1) * dy)
            )
            query = dict(
                bbox=bbox, bboxSR=4326, imageSR=3857, adjustAspectRatio="false"
            )
            size = (2900, 2800) if sf else (2770, 3350)
            url = (
                ORTHO
                + "?"
                + urlencode(dict(**query, size="%d,%d" % size, format="jpg", f="image"))
            )
            path = cache.folder / f"usgs-{i}{j}.jpg"
            cache.read(path, url, image(size, "RGB"))
            cache.read(
                path.with_suffix(".jpg.extent"),
                url.replace("f=image", "f=json"),
                extent,
                lambda d: encoded(extent(d)),
            )
            if sf:
                continue
            query["imageSR"] = 4326
            for name, size in (
                ("DIGITAL_TERRAIN", (1300, 1725)),
                ("CANOPY_HEIGHT", (2200, 2915)),
            ):
                url = (
                    DOGAMI
                    + name
                    + "_MODEL_MOSAIC/ImageServer/exportImage?"
                    + urlencode(
                        dict(
                            **query,
                            size="%d,%d" % size,
                            format="tiff",
                            pixelType="F32",
                            f="json",
                        )
                    )
                )
                cache.read(
                    cache.folder / f"{name}{i}{j}.tif", url, image(size, "F"), tiff
                )


def cloud_nodes(cache):
    info = cache.read(cache.folder / "ept.json", EPT + "ept.json", record=False)
    if str(info["srs"]["horizontal"]) != "3857" or info["dataType"] != "laszip":
        raise ValueError("Expected Web Mercator USGS LAZ")
    x, y, _, right, *_ = info["bounds"]

    def merc(lon, lat):
        return (
            lon * 111319.49079327357,
            6378137 * math.asinh(math.tan(math.radians(lat))),
        )

    left, south = merc(-122.428048, 37.794872)
    east, north = merc(-122.40551, 37.811649)
    nodes = {}

    def descend(key):
        page = cache.read(
            cache.folder / (key + ".json"),
            EPT + "ept-hierarchy/" + key + ".json",
            record=False,
        )
        for node, count in page.items():
            if not re.fullmatch(r"\d+-\d+-\d+-\d+", node):
                raise ValueError("Invalid EPT key")
            level, i, j, _ = map(int, node.split("-"))
            if level > 7:
                continue
            step = (right - x) / 2**level
            if (
                x + (i + 1) * step < left
                or x + i * step > east
                or y + (j + 1) * step < south
                or y + j * step > north
            ):
                continue
            if count < 0:
                if level <= int(key.split("-")[0]):
                    raise ValueError("Invalid EPT hierarchy")
                descend(node)
            else:
                nodes[node] = count

    descend("0-0-0-0")
    if not nodes or len(nodes) > 750:
        raise ValueError("Unexpected number of USGS tiles")
    return nodes


def lidar(cache):
    path = cache.root / "sfcloud.npy"
    if not path.exists():
        import laspy

        nodes = cloud_nodes(cache)
        # Spool one decoded tile at a time instead of holding two full point clouds in RAM.
        with tempfile.TemporaryFile(dir=cache.root) as raw:
            total = 0
            for key, count in sorted(nodes.items()):

                def clipped(data):
                    with BytesIO(data) as stream:
                        tile = laspy.read(stream)
                    if len(tile.points) != count:
                        raise ValueError(f"Incomplete lidar tile {key}")
                    a = np.column_stack(
                        [
                            tile.x,
                            tile.y,
                            tile.z,
                            tile.classification,
                            tile.return_number,
                            tile.number_of_returns,
                        ]
                    )
                    return a[
                        (a[:, 0] >= -13628635)
                        & (a[:, 0] < -13626100)
                        & (a[:, 1] >= 4550450)
                        & (a[:, 1] < 4552860)
                    ]

                points = cache.read(
                    cache.folder / (key + ".laz"),
                    EPT + "ept-data/" + key + ".laz",
                    clipped,
                    record=False,
                )
                raw.write(points.astype("<f8", copy=False).tobytes())
                total += len(points)
            if not total:
                raise ValueError("Empty lidar sample")
            raw.seek(0)
            tmp = path.with_suffix(".npy.part")
            with tmp.open("wb") as stream:
                np.lib.format.write_array_header_1_0(
                    stream, dict(descr="<f8", fortran_order=False, shape=(total, 6))
                )
                shutil.copyfileobj(raw, stream)
            tmp.replace(path)
    cloud = np.load(path, mmap_mode="r", allow_pickle=False)
    if (
        cloud.ndim != 2
        or cloud.shape[1] != 6
        or not len(cloud)
        or not np.isfinite(cloud[::10000]).all()
    ):
        raise ValueError("Invalid cached lidar cloud")
    cache.record(path, EPT, depth=7, points=len(cloud))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--area", choices=AREAS, required=True)
    parser.add_argument(
        "--work",
        type=Path,
        required=True,
        help="Raw cache root shared by the two districts",
    )
    parser.add_argument(
        "--fetch", action="store_true", help="Download missing public inputs"
    )
    parser.add_argument(
        "--release", default="2026-12-16.0", help="Dated Overture release"
    )
    args = parser.parse_args()
    if not re.fullmatch(r"20\d\d-\d\d-\d\d\.\d{1,3}", args.release):
        parser.error("Expected a dated Overture release")
    cache = Cache(args)
    outlines(cache)
    rasters(cache)
    if args.area == "russian-hill":
        url = (
            TREES
            + "?"
            + urlencode(
                {
                    "$where": "latitude between 37.7948 and 37.812 and longitude between -122.4282 and -122.4054",
                    "$limit": 22000,
                    "$select": "treeid,latitude,longitude,species,mapdbh,planttype,siteinfo",
                }
            )
        )

        def check_trees(data):
            trees = checked_json(data)
            if not isinstance(trees, list) or not 0 < len(trees) < 22000:
                raise ValueError("Check Street Tree Inventory completeness")

        cache.read(cache.folder / "dpw.json", url, check_trees)
        lidar(cache)
    subprocess.run(
        [
            "node",
            Path(__file__).with_name("district-places.mjs"),
            "--area",
            args.area,
            "--work",
            cache.root,
            "--release",
            args.release,
        ]
        + (["--fetch"] if args.fetch else []),
        check=True,
    )
    cache.record(
        cache.folder / "places.json",
        f"https://tiles.overturemaps.org/{args.release}/places.pmtiles",
        release=args.release,
    )
    receipt = dict(area=args.area, bbox=AREAS[args.area], files=cache.files)
    write(
        cache.manifest, json.dumps(receipt, indent=2, sort_keys=True).encode() + b"\n"
    )
    print(f"Verified {len(cache.files)} inputs in {cache.manifest}")


if __name__ == "__main__":
    main()
