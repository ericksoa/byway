"""Regression fixture for inherited building attributes and deliberate omissions."""

import tempfile
import unittest
from pathlib import Path

import shapely as sh

from building_relations import simple_buildings


class OuterTest(unittest.TestCase):
    def test_untagged_disjoint_rings(self):
        data = ['<osm version="0.6">']
        for i in range(1, 7):
            for n, (x, y) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
                data.append(f'<node id="{i * 10 + n}" lon="{i * 2 + x}" lat="{y}"/>')
        for i in range(1, 7):
            ring = [0, 1, 2, 3] if i == 3 else [0, 1, 2, 3, 0]
            data.append(f'<way id="{i}">')
            data.extend(f'<nd ref="{i * 10 + n}"/>' for n in ring)
            if i == 4:
                data.append('<tag k="building" v="shop"/>')
            data.append("</way>")
        for rid, parts in [
            (11, [(1, "outer"), (2, "outer")]),
            (12, [(3, "outer")]),
            (13, [(4, "outer")]),
            (14, [(5, "outer"), (6, "inner")]),
        ]:
            data.append(f'<relation id="{rid}">')
            data.extend(
                f'<member type="way" ref="{i}" role="{role}"/>' for i, role in parts
            )
            data.append(
                '<tag k="type" v="multipolygon"/><tag k="building" v="roof"/><tag k="height" v="6"/></relation>'
            )
        data.append("</osm>")
        with tempfile.TemporaryDirectory() as work:
            f = Path(work) / "test.osm"
            f.write_text("".join(data))
            selected = list(simple_buildings(f, sh.box(-1, -1, 16, 2)))
            self.assertEqual([k for k, _, _ in selected], ["w1", "w2"])
            for _, ring, tags in selected:
                self.assertEqual(ring[0], ring[-1])
                self.assertEqual(
                    tags, dict(building="roof", height="6", osmRelation=11)
                )
            self.assertEqual(
                [k for k, _, _ in simple_buildings(f, sh.box(1, -1, 3, 1))], ["w1"]
            )


if __name__ == "__main__":
    unittest.main()
