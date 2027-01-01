"""Join overlapping OSM extract caches from the same snapshot before tiling."""

import json
from pathlib import Path
import sys


def combine(output, *surveys):
    if len(surveys) < 2 or output.resolve() in {s.resolve() for s in surveys}:
        raise ValueError("Use a separate output directory followed by two or more surveys")
    source = (surveys[0] / "source.json").read_text()
    for directory in surveys[1:]:
        if json.loads((directory / "source.json").read_text()) != json.loads(source):
            raise ValueError(f"Different OSM dates or attribution in {directory}")
    output.mkdir(parents=True, exist_ok=True)
    for kind in ("roads", "details"):
        records = {}
        for directory in surveys:
            with (directory / f"{kind}.ndjson").open() as lines:
                for line in lines:
                    row = json.loads(line)
                    key = row[0] if kind == "details" else row["type"][0] + str(row["id"])
                    if key in records and json.loads(records[key]) != row:
                        raise ValueError(f"Conflicting {kind} geometry for {key}")
                    records[key] = line
        (output / f"{kind}.ndjson").write_text("".join(records.values()))
    (output / "source.json").write_text(source)


if __name__ == "__main__":
    combine(*map(Path, sys.argv[1:]))
