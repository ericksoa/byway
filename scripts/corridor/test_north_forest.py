"""Small offline fixtures for the northern vegetation overlays."""

import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from shapely.geometry import box, mapping

from coast_forest import crowns
from north_forest import classifier, windows


def polygon(lo, hi, **props):
    return {"properties": props, "geometry": mapping(box(lo, 39, hi, 41))}


class NorthForest(unittest.TestCase):
    def test_local_classes_win_over_generalized_stands(self):
        forest = [
            polygon(0, 4, fid=1, Forest="Old growth"),
            polygon(4, 8, fid=2, Forest="Second growth"),
        ]
        cdfw = [
            polygon(0, 1, OBJECTID=1, CWHRType="Urban"),
            polygon(1, 2, OBJECTID=2, CWHRType="Pasture"),
            polygon(2, 3, OBJECTID=3, CWHRType="Redwood"),
            polygon(3, 4, OBJECTID=4, CWHRType="Valley Foothill Riparian"),
            polygon(4, 5, OBJECTID=5, MCVName="Sequoia sempervirens"),
            polygon(5, 6, OBJECTID=6, CWHRType="Douglas Fir"),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            index = []
            for key, features in [("forest", forest), ("cdfw", cdfw)]:
                file = folder / f"{key}-000.geojson"
                index.append(file.name)
                file.write_text(json.dumps({"features": features}))
            (folder / "index.json").write_text(json.dumps(index))
            classify = classifier(folder)
        x, y = np.meshgrid(np.arange(8) + 0.5, [39.8, 40.2])
        kinds = np.ones_like(x, dtype="u1")
        evt = np.zeros_like(x, dtype="u2")
        evt[:, 6] = 7037
        evt[:, 7] = 7014
        classify(x, y, kinds, evt)
        self.assertEqual(kinds.tolist(), [[0, 7, 13, 4, 14, 2, 14, 3]] * 2)

    def test_only_mapped_redwood_stands_relax_peak_height_ceiling(self):
        heights = np.zeros((512, 512), dtype="u1")
        heights[110:120, 110:120] = 85
        classes = np.zeros((16, 16), dtype="u1")
        for code, expected in [(13, 85), (14, 85), (3, 64), (1, 64)]:
            classes.fill(code)
            peaks = crowns(10001, 25000, heights, classes)
            self.assertTrue(peaks)
            self.assertTrue(all(h == expected and c == code for _, _, h, c in peaks))

    def test_shared_query_windows_deduplicated(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "route.json"
            file.write_text(json.dumps({"coordinates": [[-123, 40], [-123, 40.01]]}))
            self.assertEqual(len(list(windows([file, file]))), 1)


if __name__ == "__main__":
    unittest.main()
