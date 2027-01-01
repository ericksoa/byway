# Vista House at Crown Point

The highway turns around the promontory. The visitor approach takes a separate [access lane](https://www.openstreetmap.org/way/151181905) and [one-way circle](https://www.openstreetmap.org/way/145892558). On the circle the stair, ramp and paved apron share one surface without the ordinary raised sidewalk. The [landmark](../../src/vista-house.js) replaces the matching building in the renderer. The map keeps its original footprint. If an active lane crosses the model, road clearance takes priority.

## Measurements

The [mapped octagon](https://www.openstreetmap.org/way/145892556) is centered at 45.5395671, −122.24437835. The south wall faces approximately 177.5°. [Friends of Vista House](https://vistahouse.com/history/) describes a 44-foot diameter, 55-foot height, gray sandstone, greenish opalescent glass and restored matte-glazed green roof tiles.

For the exterior above the parking circle, the [Oregon DOGAMI terrain](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_TERRAIN_MODEL_MOSAIC/ImageServer) and [height](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/CANOPY_HEIGHT_MODEL_MOSAIC/ImageServer) mosaics give a different vertical span. Sample both rasters over −122.24510, 45.53909 to −122.24371, 45.54014 in WGS 84 with 218 by 234 cells. Add the terrain and height grids, convert feet to meters and subtract the surrounding pavement at about 224.94 m. The upper landing is about 1.36 m above the pavement, the gallery about 6 m and the top of the tiled dome about 12.5 m. The model allows another 0.23 m for the dark top vent. The historical description does not identify the starting level of its measurement. Applying 55 feet directly above the parking lot would raise the dome well beyond the laser surface.

The [2024 Oregon Statewide Imagery Program aerial](https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_WM/ImageServer/exportImage?bbox=-122.2451,45.53909,-122.24371,45.54014&bboxSR=4326&imageSR=3857&adjustAspectRatio=false&size=1090,1176&format=jpg&f=image) guides the stair footprint, parking spaces, entrance and outer parapet. Dimensions of the stone courses, stained glass, bronze plaque, access ramp, markings and individual parapet openings are estimates. The model shows the present exterior.

## Photography

- [James Robert LaMar, Vista House on Columbia River Highway](https://commons.wikimedia.org/wiki/File:Vista_House_on_Columbia_River_Highway.jpg), CC BY-SA 4.0. Paired downspouts, masonry, arch joints, plaque and the green tile courses.
- [Kevin Payravi, Vista House and lot](https://commons.wikimedia.org/wiki/File:Vista_House_and_lot.jpg), CC BY-SA 4.0. The door frames, circular stair and curved handrail.
- [Ben Stanfield, Vista House with railing below](https://commons.wikimedia.org/wiki/File:Vista_House_with_railing_below.jpg), CC BY-SA 2.0. Masonry, tracery, stepped buttresses and tile colors.
- [Yamoto479, Vista House, OR](https://commons.wikimedia.org/wiki/File:Vista_House,_OR.jpg), CC BY-SA 4.0. The south entrance, stair rail, domed roof and stonework around the parking circle.

References checked January 1, 2027. The photographs served as visual references. The mesh, tile pattern and lettering are original. Map geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. See [surface materials](../../public/surface/PBR.md).
