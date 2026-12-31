# /// script
# requires-python = ">=3.10"
# dependencies = ["pyshp==2.3.1", "shapely==2.1.2"]
# ///
"""Rebuild optional international arrival boundaries with uv run scripts/subdivisions.py.

Natural Earth 1:10m Admin 1 and Map Units, public domain. Preserve the source
subdivisions, which can be counties, departments or provinces. The main index
already covers the United States, Mexico and Canada. Delta encoding matches
scripts/regions.py. Only the name table is needed by the narration server.
"""
from collections import defaultdict
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import shapefile
import shapely
from shapely.geometry import shape

root = Path(__file__).resolve().parents[1]
alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
archives = {
    "states": ("10m_admin_1_states_provinces", "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05"),
    "units": ("10m_admin_0_map_units", "45bebe2aaf8bf42b9daf4428594925bcb11eabd32fe9dc6e0acf681438053eb5"),
}


def records(folder, name):
    layer, digest = archives[name]
    path = folder / (name + ".zip")
    if not path.exists():
        url = f"https://naturalearth.s3.amazonaws.com/10m_cultural/ne_{layer}.zip"
        with urlopen(url, timeout=90) as response:
            path.write_bytes(response.read())
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Review the new source version of {layer} before importing")
    with shapefile.Reader(str(path)) as reader:
        for row in reader.iterShapeRecords():
            yield row.record, shape(row.shape.__geo_interface__)


def number(delta):
    n = 2 * delta if delta >= 0 else -2 * delta - 1
    digits = ""
    while n >= 32:
        digits += alphabet[(n % 32) + 32]
        n >>= 5
    return digits + alphabet[n]


def encode(ring):
    x = y = 0
    parts = []
    for lon, lat in list(ring.coords)[:-1]:
        u, v = round(lon * 10000), round(lat * 10000)
        if (u, v) != (x, y):
            parts.append(number(u - x) + number(v - y))
            x, y = u, v
    return "".join(parts) if len(parts) >= 3 else ""


def groups(folder):
    # The same metropolitan country may administer separate ISO territories.
    # Require the representative point of each component to lie within that
    # same country in the companion Map Units dataset.
    polygons, countries = [], []
    for record, geom in records(folder, "units"):
        for part in shapely.get_parts(geom):
            polygons.append(part)
            countries.append(record.ISO_A2_EH)
    index = shapely.STRtree(polygons)
    areas = defaultdict(list)
    for record, geom in records(folder, "states"):
        cc = record.iso_a2
        if not re.fullmatch("[A-Z]{2}", cc) or cc in ("US", "CA", "MX", "AQ"):
            continue
        name = record.name_en.strip().rstrip("-")
        if not name or name in ("UNDOF", "Neutral Zone"):
            continue
        parts = shapely.get_parts(geom)
        largest = max(parts, key=lambda p: p.area)
        for p in parts:
            if p.area < 0.00035 and p is not largest:
                continue
            owners = index.query(p.representative_point(), predicate="within")
            if {countries[i] for i in owners} != {cc}:
                continue
            areas[cc].append((record, name, p))
    return areas


def build(folder):
    names, rows = {}, []
    for cc, area in groups(folder).items():
        if len({record.adm1_code for record, _, _ in area}) < 2:
            continue
        labels = defaultdict(set)
        for record, name, _ in area:
            labels[record.iso_3166_2].add(name)
        # Simplify shared edges together so neighboring states meet exactly.
        shapes = [p for _, _, p in area]
        reduced = shapely.coverage_simplify(shapes, 0.012) if shapely.coverage_is_valid(shapes) else shapes
        for (record, name, _), polygon in zip(area, reduced):
            code = record.iso_3166_2
            if code == "AU-NSW":
                # Lord Howe Island and the mainland share New South Wales.
                name = "New South Wales"
            elif not re.fullmatch(cc + "-[A-Z0-9]{1,6}", code) or len(labels[code]) > 1:
                # Natural Earth uses placeholders such as XK-X02~ and some
                # codes describe multiple different subdivisions. Retain its
                # actual ADM1 number with an N prefix in those cases.
                match = re.fullmatch(r"[A-Z]{3}-([0-9]{1,5})", record.adm1_code)
                if not match:
                    continue
                code = cc + "-N" + match[1]
            # Rounding can turn narrow channels into crossing segments. Split
            # any such ring at the pinch point before encoding the parts.
            snapped = shapely.set_precision(polygon, 0.0001, mode="pointwise")
            if not snapped.is_valid:
                snapped = shapely.set_precision(polygon, 0.0001)
            for part in shapely.get_parts(snapped):
                if part.is_empty:
                    continue
                if names.setdefault(code, name) != name:
                    raise ValueError(f"Conflicting names for {code}")
                bounds = [round(n * 10000) for n in part.bounds]
                holes = [encode(hole) for hole in part.interiors]
                rows.append([code, *bounds, encode(part.exterior), *filter(bool, holes)])
    return names, sorted(rows)


with TemporaryDirectory() as tmp:
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tmp)
    labels, data = build(folder)
    table = root / "src" / "subdivision-names.json"
    archive = root / "public" / "signs" / "subdivisions.json.gz"
    table.write_text(json.dumps(labels, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf8")
    archive.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), mtime=0))
    print(len(labels), "subdivisions,", len(data), "polygons,", archive.stat().st_size, "compressed bytes")
