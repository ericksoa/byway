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
- [Sandstone Blocks 04](https://polyhaven.com/a/sandstone_blocks_04) by Rob Tuytel (3 m repeat)

Run `node scripts/architecture.mjs` with Sharp installed to generate the colour, OpenGL normal, and combined ambient occlusion, roughness and metalness maps. Sources are 2K JPEGs. Runtime files use WebP at 1K or 2K depending on the scan width and channel.

The glass shader uses four CC0 interior panoramas for parallax. These are example rooms projected behind the windows, independent of mapped shop identities and signs.

- [Blender Institute](https://polyhaven.com/a/blender_institute) by Greg Zaal
- [Poly Haven Studio](https://polyhaven.com/a/poly_haven_studio) by Greg Zaal
- [Entrance Hall](https://polyhaven.com/a/entrance_hall) by Sergej Majboroda
- [St. Fagans Interior](https://polyhaven.com/a/st_fagans_interior) by Morgan Evans
