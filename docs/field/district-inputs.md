# Rebuild the district inputs

These recipes cover Troutdale and Russian Hill. They use public survey areas and never need a route or a home address. Keep the raw cache outside the checkout. Allow several GB for temporary files, lidar and the compiler.

Use Node 22.14 or later with the repository dependencies installed and Python 3.11 or later. Run from the repository root. The commands below pin the Python packages used to verify this snapshot.

```sh
work="$HOME/byway-district-cache"
python3 -m venv "$work/env"
source "$work/env/bin/activate"
python -m pip install numpy==2.3.5 Pillow==12.1.0 requests==2.32.5 laspy==2.7.0 lazrs==0.9.0 scipy==1.16.3 shapely==2.1.2

python scripts/district-inputs.py --work "$work" --area troutdale --fetch
python scripts/district-inputs.py --work "$work" --area russian-hill --fetch
python scripts/district-survey.py "$work" "$work/compiled"
node scripts/district-traffic.mjs "$work" "$work/compiled"
```

**Omit `--fetch` to run offline.** The collector reuses existing files. Rerun the same command after an interrupted download. The compiler reads both districts and the checked-in `data/districts/troutdale-center.json` observations. Compare the compiled `16/` tiles and both `districts.json` and `traffic.json` with `public/geography/`, and compare `retired.json` with `data/districts/retired.json`. Review changes before publication.

## Pinning and refresh

Keep each area's `inputs-manifest.json` with the source cache. It records compiler input hashes, source endpoints, Overpass queries and database timestamps, and the Overture edition. For reused files the endpoint describes the collection recipe. A manifest cannot reconstruct an old live service response. Retain the original files for an exact replay. A changed hash stops verification.

Use a fresh work directory for a refresh. Both collectors accept `--release YYYY-MM-DD.N` for Overture, defaulting to `2026-12-16.0`. The Python collector calls `node scripts/district-places.mjs` with the same area, work directory, release and download preference. It caches successful windows, subdivides partial responses and keeps open businesses with a street address and confidence of at least 0.90. A listing alone cannot establish a storefront's exact position, lettering or current occupancy.

## Sources and reuse

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply roads, buildings, features and places through [Overpass](https://overpass-api.de/). Retain ODbL 1.0 attribution and review derivative database obligations. Each query can have a different database timestamp.
- [Overture Places](https://docs.overturemaps.org/guides/places/) records retain their source, feature URL and individual license. The reader accepts CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0. Preserve applicable notices.
- [Census TIGERweb](https://tigerweb.geo.census.gov/) incorporated place 4174850 defines Troutdale. Russian Hill uses the approximate [Click That Hood boundary](https://github.com/codeforamerica/click_that_hood/blob/fb1c363b3624a256d42f00788fca96d9faf43a45/public/data/san-francisco.geojson) credited to San Francisco Planning Neighborhoods. The [DataSF street tree inventory](https://data.sfgov.org/resource/tkzw-k3nq.json) is licensed under [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/).
- [Oregon DOGAMI](https://www.oregon.gov/dogami/lidar/Pages/index.aspx) supplies terrain and canopy mosaics in feet. [USGS 3DEP](https://registry.opendata.aws/usgs-lidar/) supplies the San Francisco `CA_SanFrancisco_1_B23` point cloud through depth 7. Sampled heights and canopy peaks are estimates.
- [USGS Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) credits USDA and USGS. The compiler uses actual response extents for colour and ground-cover samples. Keep the raw imagery local and check provider terms before redistributing any source files.
