# Architectural surface scans

All scans are from [Poly Haven](https://polyhaven.com/) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). These are material samples used in reconstructions. They do not document the actual finish of an individual building.

- [Granite Tile 04](https://polyhaven.com/a/granite_tile_04) by Amal Kumar (2 m repeat, used to approximate plaza paving)
- [Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03) by Rob Tuytel (1 m repeat)
- [Concrete Tile Facade](https://polyhaven.com/a/concrete_tile_facade) by Charlotte Baglioni (2.09 m repeat)
- [Dark Brick Wall](https://polyhaven.com/a/dark_brick_wall) by Dario Barresi, Dimitrios Savva (1.05 m repeat)
- [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) by Rob Tuytel, Dimitrios Savva (3 m repeat)
- [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) by Dario Barresi, Rico Cilliers, Charlotte Baglioni (2.16 m repeat)
- [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey) by Rob Tuytel (1.5 m repeat)
- [Painted Metal Shutter](https://polyhaven.com/a/painted_metal_shutter) by Dario Barresi, Rico Cilliers, Charlotte Baglioni (2 m repeat)
- [Roof Slates 03](https://polyhaven.com/a/roof_slates_03) by Rob Tuytel (3 m repeat, used to approximate overlapping courses on untagged Northwest house roofs)
- [Sandstone Blocks 04](https://polyhaven.com/a/sandstone_blocks_04) by Rob Tuytel (3 m repeat)

Run `node scripts/architecture.mjs` with Sharp installed to generate the colour, OpenGL normal, and combined ambient occlusion, roughness and metalness maps. Sources are 2K JPEGs. Runtime files use WebP at 1K or 2K depending on the scan width and channel.

## Interior photographs

The glass shader uses 18 [Poly Haven](https://polyhaven.com/license) CC0 panoramas. These examples illustrate rooms behind the glazing. They do not establish the contents of a particular shop or home. Dated outdoor photographs are mapped separately in the [geography catalog](../geography/README.md).

The [source manifest](interiors.json) lists the atlas order, photographer credits, source URLs and original file hashes. Run `node scripts/interiors.mjs` for a fresh download or supply a directory of original JPEGs named by asset ID. The builder packs a 3 × 6 grid. Wrapped side gutters let the camera pass the panorama seam without sampling a neighboring room.

- [Lythwood Lounge](https://polyhaven.com/a/lythwood_lounge) by Greg Zaal
- [Kiara Interior](https://polyhaven.com/a/kiara_interior) by Greg Zaal
- [Reading Room](https://polyhaven.com/a/reading_room) by Greg Zaal
- [Hotel Room](https://polyhaven.com/a/hotel_room) by Greg Zaal
- [Wooden Lounge](https://polyhaven.com/a/wooden_lounge) by Greg Zaal
- [Lythwood Room](https://polyhaven.com/a/lythwood_room) by Greg Zaal
- [Poly Haven Studio](https://polyhaven.com/a/poly_haven_studio) by Greg Zaal
- [Artist Workshop](https://polyhaven.com/a/artist_workshop) by Oliksiy Yakovlyev
- [Art Studio](https://polyhaven.com/a/art_studio) by Oliksiy Yakovlyev
- [Entrance Hall](https://polyhaven.com/a/entrance_hall) by Sergej Majboroda
- [St. Fagans Interior](https://polyhaven.com/a/st_fagans_interior) by Morgan Evans
- [Cinema Lobby](https://polyhaven.com/a/cinema_lobby) by Sergej Majboroda
- [Gear Store](https://polyhaven.com/a/gear_store) by Dimitrios Savva, Jarod Guest
- [Decor Shop](https://polyhaven.com/a/decor_shop) by Sergej Majboroda
- [Phone Shop](https://polyhaven.com/a/phone_shop) by Philip Modin
- [Comfy Café](https://polyhaven.com/a/comfy_cafe) by Sergej Majboroda
- [Newman Cafeteria](https://polyhaven.com/a/newman_cafeteria) by Savva Zakharov
- [Bush Restaurant](https://polyhaven.com/a/bush_restaurant) by Greg Zaal
