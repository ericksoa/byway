# Featured drives

Road and place data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Places were looked up using [Nominatim](https://nominatim.openstreetmap.org/). [OSRM](https://project-osrm.org/) provided the eight routes via its public demo server. Forward and reverse routes were requested separately.

Each JSON file contains the selected endpoints, the full road trace as GeoJSON-style longitude and latitude pairs, estimated distance in meters, estimated duration in seconds, and road labels indexed by meters from departure. Estimates omit live traffic, seasonal closures and weather. Use these files for simulation only.

To refresh a trace, request `/route/v1/driving/{lon,lat;lon,lat}?steps=true&overview=full&geometries=geojson` from OSRM using the file's endpoint coordinates. The Mount Rainier endpoint is the Jackson Visitor Center in Paradise. For the California coastal route, include two Highway 1 waypoints between San Francisco and Monterey in this order, reversing them on the return journey.

- Pacifica at `-122.50384,37.595944`
- Pigeon Point at `-122.390459,37.184594`

The local server converts OSRM legs to road labels in `server/routes.mjs`. For a public service, use your own routing and geocoding providers. The [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) requires an identifying user agent, attribution and a maximum of one request per second, and prohibits autocomplete.
