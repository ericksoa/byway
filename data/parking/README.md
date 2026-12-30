# Parallel parking evidence

The simulator estimates parked vehicles. A mapped curb designation or local paid-parking inventory provides evidence for a bay. Actual occupancy, operating hours, exact stall widths, temporary restrictions and the vehicles themselves are unknown. This is not parking guidance.

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. Way IDs, side-specific parking eligibility, bus stops and service entrances were extracted via Overpass on 2026-12-30. The downtown bounds (south, west, north, east) are 37.769, -122.440, 37.803, -122.385 and 47.595, -122.360, 47.630, -122.310. Dynamic routes also use explicit parallel parking tags on matched OSM ways.
- [SFMTA Parking Meters](https://data.sfgov.org/Transportation/Parking-Meters/8vzz-qzz9). The snapshot uses on-street meter posts with the M flag and grey cap. Coordinates and street names are rounded and normalized for matching.
- [Seattle Department of Transportation Paid Parking Occupancy](https://data.seattle.gov/Transportation/2026-Paid-Parking-Occupancy/q2e4-e7e5). The block face name, side, key and centroid come from the 2026-01-02 noon snapshot for block faces with at least two paid spaces. Payment and occupancy data are excluded.

To regenerate, run `node server/parking.mjs <input-directory>` with Overpass JSON files `roads.json` (way tags for primary, secondary, tertiary, residential, unclassified and living streets) and `entrances.json` (service ways with geometry plus bus stop nodes). Save the two municipal API results as `meters-all.json` and `spaces.json` with the filters above. All coordinates are longitude followed by latitude in degrees. The adjacent parking flags are left and right in the OSM way direction.
