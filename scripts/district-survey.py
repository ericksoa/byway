"""Compile public geographic observations into route-independent zoom-16 tiles.

See docs/field/districts.md for the inputs and their licenses. Use source
coordinates throughout, never starting addresses or a recorded journey.
"""

from collections import defaultdict, Counter
from pathlib import Path
import argparse
import base64
import hashlib
import json
import math
import re

import numpy as np
from PIL import Image
from scipy import ndimage as nd
import shapely as sh

N = 65536
R = 6378137
L = 2 * np.pi * R
SIDE = 64


def load(path):
    return json.loads(path.read_text())


def dumps(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)


def tile(lon, lat):
    return int((lon + 180) * N / 360), int((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * N / 2)


def bounds(i, j):
    def lat(y):
        return np.degrees(np.arctan(np.sinh((1 - 2 * y / N) * np.pi)))

    return [i * 360 / N - 180, lat(j + 1), (i + 1) * 360 / N - 180, lat(j)]


def coord(point):
    return [round(float(v), 7) for v in point]


def length(value):
    if not value:
        return None
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(m|ft|')?", str(value))
    if m:
        return round(float(m[1]) * (0.3048 if m[2] in ("'", "ft") else 1), 2)


def named(s):
    return s and len(s) <= 95 and not re.search(r"[<>\[\]\x00-\x1f]|://", s)


def mosaic(folder, name, ext):
    size = 1 if folder.name == "russian-hill" else 2
    return np.concatenate(
        [
            np.concatenate(
                [np.asarray(Image.open(folder / f"{name}{i}{j}.{ext}")) for i in range(size)], axis=1
            )
            for j in reversed(range(size))
        ],
        axis=0,
    )


def aerial(folder, box):
    # ArcGIS MapServer can pad either axis to retain square pixels. Use
    # each response's actual output extent, then stitch the requested crop.
    w, s, e, n = box
    cols = 1 if folder.name == "russian-hill" else 2
    rows = []
    for j in reversed(range(cols)):
        parts = []
        for i in range(cols):
            path = folder / f"usgs-{i}{j}.jpg"
            extent = load(path.with_suffix(".jpg.extent"))
            if extent["spatialReference"]["latestWkid"] != 3857:
                raise ValueError("Expected Web Mercator")
            img = Image.open(path)
            x = (w + np.array([i, i + 1]) * (e - w) / cols) * L / 360
            y = R * np.arcsinh(np.tan(np.radians(s + np.array([j + 1, j]) * (n - s) / cols)))
            u = (x - extent["xmin"]) / (extent["xmax"] - extent["xmin"])
            v = (extent["ymax"] - y) / (extent["ymax"] - extent["ymin"])
            if min(*u, *v) < -0.0001 or max(*u, *v) > 1.0001:
                raise ValueError("Incomplete imagery")
            left, right = np.clip(u, 0, 1) * img.width
            top, bottom = np.clip(v, 0, 1) * img.height
            parts.append(
                np.asarray(img.resize(img.size, Image.Resampling.BILINEAR, (left, top, right, bottom)))
            )
        rows.append(np.concatenate(parts, axis=1))
    return np.concatenate(rows, axis=0)


def sf_lidar(path, box):
    # The USGS EPT uses Web Mercator XY and ellipsoid-independent metre Z.
    # Keep class 2 ground separate from canopy and roof returns.
    cloud = np.load(path, mmap_mode="r")
    w, s, e, n = box
    height, width = 1980, 2220
    i = np.floor((cloud[:, 0] * 360 / L - w) / (e - w) * width).astype(int)
    j = np.floor((n - np.degrees(np.arctan(np.sinh(cloud[:, 1] / R)))) / (n - s) * height).astype(int)
    valid = (i >= 0) & (i < width) & (j >= 0) & (j < height)

    def raster(kind, op):
        arr = np.full((height, width), np.nan, dtype="f")
        keep = valid & (cloud[:, 3] == kind)
        op.at(arr, (j[keep], i[keep]), cloud[keep, 2])
        return arr

    ground = raster(2, np.fmin)
    index = nd.distance_transform_edt(np.isnan(ground), return_distances=False, return_indices=True)
    ground = nd.gaussian_filter(ground[tuple(index)], 2.2)
    surface = raster(1, np.fmax)
    return ground, np.nan_to_num(surface - ground)


def sample(img, box, lon, lat, mercator=False):
    w, s, e, n = box
    if mercator:
        s, n, lat = [np.arcsinh(np.tan(np.radians(y))) for y in (s, n, lat)]
    h, width = img.shape[:2]
    i = np.clip(((lon - w) * width / (e - w)).astype(int), 0, width - 1)
    j = np.clip(((n - lat) * h / (n - s)).astype(int), 0, h - 1)
    return img[j, i]


closures = []


def retired(p, r):
    pt = p["point"]
    if math.hypot((pt[0] - r["point"][0]) * 78000, (pt[1] - r["point"][1]) * 111320) > 40:
        return False
    words = re.sub(r"[^a-z0-9]", "", r["name"].lower())
    return len(words) >= 9 and re.sub(r"[^a-z0-9]", "", p["name"].lower()).startswith(words)


def summary(key, root):
    sf = key == "russian-hill"
    folder = root / key

    def source(name):
        return load(root / f"{key}-{name}.json")

    clip = sh.from_geojson((root / f"{key}-boundary.json").read_text())
    # Short fringe for buildings and canopies on the far side of a boundary road.
    edge = clip.buffer(0.00048)
    sh.prepare(edge)
    box = (-122.4282, 37.7948, -122.4054, 37.812) if sf else (-122.433, 45.505, -122.366, 45.567)
    w, s, e, n = box
    rgb = aerial(folder, box)
    if sf:
        dtm, chm = sf_lidar(root / "sfcloud.npy", box)
    else:
        dtm = mosaic(folder, "DIGITAL_TERRAIN", "tif") * 0.3048
        chm = mosaic(folder, "CANOPY_HEIGHT", "tif") * 0.3048
    chm[(chm < 0) | (chm > 85)] = 0
    dtm = nd.gaussian_filter(nd.median_filter(np.clip(dtm, -5, 500), size=3), 1)

    def inside(pt):
        return sh.contains_xy(edge, *pt)

    def center(pt):
        x, y = tile(*pt)
        return packets[(x, y)]

    def points(obj):
        return [[a["lon"], a["lat"]] for a in obj.get("geometry", [])]

    def values(pts):
        x, y = np.transpose(pts)
        return sample(rgb, box, x, y, True), sample(chm, box, x, y)

    packets = defaultdict(
        lambda: dict(buildings=[], places=[], trees=[], barriers=[], roads=[], objects=[], lamps=[])
    )
    ways, features, places, roads = [source(k) for k in ("buildings", "features", "places", "roads")]
    overture = load(folder / "places.json")
    sources = dict(
        osm={
            k: src["osm3s"]["timestamp_osm_base"]
            for k, src in zip(
                ["buildings", "features", "places", "roads"], [ways, features, places, roads]
            )
        },
        overture=overture["release"],
        image="USGSImageryOnly",
        terrain="USGS CA_SanFrancisco_1_B23" if sf else "DOGAMI DTM and CHM",
    )
    if sf:
        sources["trees"] = "DataSF tkzw-k3nq"
    else:
        sources["boundary"] = "TIGERweb 4174850"
    # Catalog cities can predate a park opening. Keep the actual paths
    # crossing those parks and ground-level retaining walls. A generalized
    # map outside an OpenCities catalog already provides its own path layer.
    parks = []
    zones = []
    for o in features["elements"]:
        tags = o["tags"]
        line = points(o)
        if len(line) < 2:
            continue
        if sf and tags.get("leisure") == "park" and len(line) >= 4 and line[0] == line[-1]:
            ring = sh.Polygon(line)
            if ring.is_valid and ring.intersects(edge):
                parks.append(ring)
                center(line[len(line) // 2]).setdefault("parks", []).append(["w" + str(o["id"]), line])
        if (
            sf
            and tags.get("barrier") == "retaining_wall"
            and any(inside(a) for a in line)
            and not tags.get("tunnel")
        ):
            props = dict(kind="fence", material="masonry", evidence="mapped retaining wall")
            if height := length(tags.get("height")):
                props["height"] = height
            center(line[len(line) // 2])["barriers"].append(["w" + str(o["id"]), line, props])
        typ = tags.get("landuse")
        if (
            typ in ("residential", "industrial", "commercial", "retail")
            and len(line) > 3
            and line[0] == line[-1]
        ):
            ring = sh.Polygon(line)
            if ring.is_valid:
                sh.prepare(ring)
                zones.append((ring.area, typ, ring))
        if tags.get("barrier") in ("hedge", "fence") and any(inside(p) for p in line):
            props = dict(kind=tags["barrier"], evidence="mapped")
            if tags.get("fence_type") in ("chain_link", "chain_link_fence"):
                props["material"] = "chain_link"
            elif tags.get("material") == "wood":
                props["material"] = "wood"
            center(line[len(line) // 2])["barriers"].append(["w" + str(o["id"]), line, props])
    zones.sort(key=lambda z: z[0])
    index = sh.STRtree([z[2] for z in zones])
    buildings = []
    for obj in ways["elements"]:
        line = points(obj)
        t = obj.get("tags", {})
        kind = t.get("building")
        if (
            not kind
            or kind in ("no", "roof", "ruins", "construction", "bridge")
            or len(line) < 4
            or line[0] != line[-1]
            or t.get("location") == "underground"
        ):
            continue
        poly = sh.Polygon(line)
        if not poly.is_valid or not poly.intersects(edge):
            continue
        mid = poly.representative_point()
        pt = coord((mid.x, mid.y))
        attrs = {}
        h = length(t.get("height"))
        if h and 1.8 < h < 300:
            attrs["height"] = h
        lv = t.get("building:levels", "")
        if lv.isdigit() and 1 <= int(lv) <= 80:
            attrs["levels"] = int(lv)
        zone = next((zones[i][1] for i in sorted(index.query(mid)) if zones[i][2].contains(mid)), None)
        if zone:
            attrs["zone"] = zone
        if t.get("amenity") in (
            "library",
            "fire_station",
            "school",
            "college",
            "place_of_worship",
            "hospital",
            "police",
        ):
            kind = t["amenity"]
        elif t.get("shop") or t.get("amenity") in ("restaurant", "cafe", "bar", "fast_food", "pub"):
            kind = "retail"
        if kind not in ("yes", "building"):
            attrs["use"] = kind
        # Interior samples reject pixels from adjacent parcels and most eaves.
        a, b, c, d = poly.bounds
        xx, yy = np.meshgrid(np.linspace(a, c, 11)[1:-1], np.linspace(b, d, 11)[1:-1])
        mask = sh.contains_xy(poly, xx, yy)
        if mask.sum() >= 8:
            pix, z = values(np.column_stack([xx[mask], yy[mask]]))
            pix = pix.astype("f")
            clean = (
                (pix[:, 1] < pix[:, 0] * 1.12 + 4) & (pix.max(axis=1) > 42) & (pix.max(axis=1) < 245)
            )
            if clean.sum() >= max(6, len(pix) * 0.34):
                tone = np.clip(np.median(pix[clean], axis=0), 48, 216).astype(int)
                attrs["roofColor"] = "#%02x%02x%02x" % tuple(tone)
            nz = z[(z > 2.5) & (z < 70)]
            if len(nz) >= max(10, len(z) * 0.46):
                lo, hi = np.percentile(nz, [15, 82])
                if hi - lo < max(4, hi * 0.48) and not h and not attrs.get("levels"):
                    attrs["surfaceHeight"] = round(float(hi), 1)
        if t.get("disused:amenity") and named(t.get("disused:name")):
            closures.append(
                dict(
                    area=key,
                    point=pt,
                    name=t["disused:name"],
                    id="w" + str(obj["id"]),
                    date=sources["osm"]["buildings"][:10],
                )
            )
        buildings.append(poly)
        center(pt)["buildings"].append(["w" + str(obj["id"]), line[:-1], attrs])
    footprints = sh.STRtree(buildings)
    park_index = sh.STRtree(parks)
    for obj in roads["elements"]:
        t = obj.get("tags", {})
        row = points(obj)
        if (
            sf
            and len(row) >= 2
            and t.get("highway") in ("footway", "path")
            and t.get("footway") not in ("crossing", "sidewalk")
            and not t.get("tunnel")
            and not t.get("bridge")
            and not t.get("indoor")
            and t.get("access") != "private"
            and len(park_index.query(sh.LineString(row), predicate="intersects"))
        ):
            path = dict(
                kind="path",
                material="asphalt" if t.get("surface") == "asphalt" else "concrete",
                evidence="mapped park path",
                width=length(t.get("width")) or 1.9,
            )
            center(row[len(row) // 2])["barriers"].append(["w" + str(obj["id"]), row, path])
        if (
            len(row) < 2
            or not t.get("name")
            or t.get("highway")
            not in ("residential", "tertiary", "secondary", "primary", "unclassified", "living_street")
            or not any(inside(p) for p in row)
        ):
            continue
        center(row[len(row) // 2])["roads"].append(["w" + str(obj["id"]), row, t["name"]])
    for obj in places["elements"]:
        t = obj["tags"]
        if (
            t.get("access") in ("no", "private")
            or t.get("level", "0") != "0"
            or t.get("disused") == "yes"
            or t.get("indoor") == "yes"
        ):
            continue
        c = obj.get("center", obj)
        pt = [c["lon"], c["lat"]]
        if not inside(pt):
            continue
        sid = obj["type"][0] + str(obj["id"])
        if obj["type"] == "node" and t.get("amenity") in ("bench", "waste_basket", "bicycle_parking"):
            center(pt)["objects"].append(
                [
                    sid,
                    pt,
                    {
                        k: v
                        for k, v in t.items()
                        if k in ("amenity", "bicycle_parking", "direction", "backrest", "colour")
                    },
                ]
            )
        category = t.get("shop") or t.get("amenity") or t.get("tourism")
        if (
            not named(t.get("name"))
            or not category
            or category
            in (
                "vacant",
                "no",
                "parking",
                "parking_entrance",
                "artwork",
                "viewpoint",
                "bicycle_parking",
                "bench",
                "atm",
                "drinking_water",
                "fountain",
                "charging_station",
            )
        ):
            continue
        record = dict(id=sid, point=pt, name=t["name"], category=category)
        if re.fullmatch("Q[0-9]+", t.get("brand:wikidata", "")):
            record["brandId"] = t["brand:wikidata"]
        if t.get("addr:housenumber") and t.get("addr:street"):
            record["address"] = t["addr:housenumber"] + " " + t["addr:street"]
        if obj["type"] == "way" and t.get("building"):
            record["buildingId"] = sid
        elif obj["type"] != "node":
            continue
        center(pt)["places"].append(record)
    for p in overture["places"]:
        # Omit a stale directory listing when a later map has retired the
        # named business on the same site. Retain dated architectural photos.
        if any(r["area"] == key and retired(p, r) for r in closures):
            continue
        if (
            p["confidence"] >= 0.9
            and p["operatingStatus"] == "open"
            and p.get("address")
            and named(p.get("name"))
            and inside(p["point"])
        ):
            center(p["point"])["places"].append(
                {**p, "id": "overture:" + p["id"], "point": coord(p["point"])}
            )

    def tree(pt, h, shape, id):
        center(pt)["trees"].append([*coord(pt), round(float(h), 1), shape, id])

    if key == "troutdale":
        detail = load(Path(__file__).resolve().parents[1] / "data/districts/troutdale-center.json")
        for row in detail["samples"]:
            left, south, right, north = row["bbox"]
            width, height = row["size"]
            for i, j, h in row["crowns"]:
                pt = [left + (right - left) * i / width, north - (north - south) * j / height]
                tree(pt, h, 1, "osip2024")
        for way, a, b in detail["parallel"]:
            center(a).setdefault("parallel", []).append([way, a, b])
    if sf:
        for t in load(folder / "dpw.json"):
            if t.get("planttype") != "Tree" or re.search(
                "vacant|stump|empty site|removed", t.get("species", ""), re.I
            ):
                continue
            pt = [float(t["longitude"]), float(t["latitude"])]
            if not inside(pt):
                continue
            a, b = pt
            data = values(
                [[a + i * 0.000012, b + j * 0.00001] for i in range(-2, 3) for j in range(-2, 3)]
            )[1]
            h = np.percentile(data, 75)
            if not 3 < h < 24:
                h = min(14, 4 + float(t.get("mapdbh") or 7) * 0.28)
            tree(
                pt,
                h,
                2 if re.search("pine|cypress|cedar", t.get("species", ""), re.I) else 1,
                "sf" + t["treeid"],
            )
    for o in features["elements"]:
        t = o["tags"]
        if o["type"] != "node":
            continue
        pt = [o["lon"], o["lat"]]
        if not inside(pt):
            continue
        if t.get("natural") == "tree":
            tree(
                pt,
                length(t.get("height")) or 8,
                2 if t.get("leaf_type") == "needleleaved" else 1,
                "n" + str(o["id"]),
            )
        if t.get("highway") == "street_lamp":
            center(pt)["lamps"].append(["n" + str(o["id"]), pt, length(t.get("height"))])
        if t.get("barrier") == "bollard":
            center(pt)["objects"].append(
                ["n" + str(o["id"]), pt, {"barrier": "bollard", "bollard": t.get("bollard")}]
            )
    # Separate vegetation from roofs by combining height peaks and green
    # optical samples. These are candidates only, screened again by the renderer.
    sm = nd.gaussian_filter(chm, 0.95)
    j, i = np.nonzero((sm > 4.4) & (sm == nd.maximum_filter(sm, 9)))
    x = w + (i + 0.5) * (e - w) / chm.shape[1]
    y = n - (j + 0.5) * (n - s) / chm.shape[0]
    colors = sample(rgb, box, x, y, True).astype(float)
    green = (
        (colors[:, 1] > colors[:, 0] * 1.06 + 1)
        & (colors[:, 1] > colors[:, 2] * 1.05)
        & (colors[:, 1] > 33)
    )
    for q in np.flatnonzero(green & sh.contains_xy(edge, x, y)):
        pt = coord((x[q], y[q]))
        if len(footprints.query(sh.Point(pt), predicate="within")):
            continue
        h = sm[j[q], i[q]]
        tree(pt, min(39, h), 2 if h > 17 and not sf else 1, None)
    # Smooth ground only. Adjacent tiles share the exact same 65 edge values.
    left, south, right, north = edge.bounds
    output = []
    for i in range(tile(left, north)[0], tile(right, south)[0] + 1):
        for j in range(tile(left, north)[1], tile(right, south)[1] + 1):
            rect = bounds(i, j)
            if edge.intersects(sh.box(*rect)):
                row = packets[i, j]
                x, y = np.meshgrid(
                    (i + np.arange(SIDE + 1) / SIDE) * 360 / N - 180,
                    np.degrees(
                        np.arctan(np.sinh((1 - 2 * (j + np.arange(SIDE + 1) / SIDE) / N) * np.pi))
                    ),
                )
                v = nd.map_coordinates(
                    dtm,
                    [(n - y) / (n - s) * dtm.shape[0] - 0.5, (x - w) / (e - w) * dtm.shape[1] - 0.5],
                    order=1,
                    mode="nearest",
                )
                raw = np.rint(v * 10).astype(int)
                raw[(x < w) | (x > e) | (y < s) | (y > n)] = -9999
                row["ground"] = np.diff(raw.ravel(), prepend=0).tolist()
                # Two-bit classification only. No aerial pixels are republished.
                mask = np.zeros((SIDE * 2, SIDE * 2), dtype="uint8")
                for off in (0.25, 0.75):
                    a0, b0 = np.meshgrid(
                        (i + (np.arange(SIDE * 2) + off) / (SIDE * 2)) * 360 / N - 180,
                        np.degrees(
                            np.arctan(
                                np.sinh(
                                    (1 - 2 * (j + (np.arange(SIDE * 2) + off) / (SIDE * 2)) / N) * np.pi
                                )
                            )
                        ),
                    )
                    r, g, b = sample(rgb, box, a0, b0, True).astype("f").transpose(2, 0, 1)
                    high = sample(chm, box, a0, b0) > 2.8
                    valid = (a0 > w) & (a0 < e) & (b0 > s) & (b0 < n) & (g > 30)
                    veg = (g > r * 1.04) & (g > b * 1.1)
                    dry = (r > g) & (g > b * 1.22) & (r < g * 1.25) & (g > 88) & ~high
                    mask += np.where(valid, np.where(veg, 1, np.where(dry, 4, 0)), 0).astype("uint8")
                kind = np.where(mask == 8, 2, np.where((mask == 1) | (mask == 2) | (mask == 5), 1, 0))
                packed = (kind.reshape(-1, 4) @ np.array([1, 4, 16, 64])).astype("uint8")
                row["cover"] = base64.b64encode(packed.tobytes()).decode()
    for (i, j), row in sorted(packets.items()):
        k = f"16/{i}/{j}"
        rect = bounds(i, j)
        for name in ("buildings", "roads", "barriers", "parks"):
            for _, line, *_ in row.get(name, []):
                a, b, c, d = sh.LineString(line).bounds
                rect = [min(rect[0], a), min(rect[1], b), max(rect[2], c), max(rect[3], d)]
        data = dumps(dict(version=1, key=k, area=key, sources=sources, **row)) + "\n"
        path = args.out / k / "district.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and load(path)["area"] != key:
            raise ValueError("Review overlapping boundary tile " + k)
        path.write_text(data)
        chunk = dict(
            key=k,
            bbox=[round(v, 8) for v in rect],
            area=key,
            sha256=hashlib.sha256(data.encode()).hexdigest(),
        )
        if k == "16/10487/23435":
            chunk["gateway"] = True
        output.append(chunk)
    print(
        key,
        len(packets),
        dict(
            sum(
                (
                    Counter({k: len(v) for k, v in row.items() if k not in ("ground", "cover")})
                    for row in packets.values()
                ),
                Counter(),
            )
        ),
        flush=True,
    )
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    chunks = []
    for key in ("troutdale", "russian-hill"):
        chunks.extend(summary(key, args.input))
    (args.out / "retired.json").write_text(dumps(closures) + "\n")
    (args.out / "districts.json").write_text(dumps(dict(version=1, chunks=chunks)) + "\n")
