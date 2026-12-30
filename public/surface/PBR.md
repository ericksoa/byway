# Surface material credits

The following 1K OpenGL tangent-space normal maps (`nor_gl`) and packed ambient occlusion, roughness and metalness maps (`arm`) come from [Poly Haven](https://polyhaven.com/license), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

| Material | Credits | Application |
| --- | --- | --- |
| [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | Asphalt roadways and cross streets |
| [Asphalt 04](https://polyhaven.com/a/asphalt_04) | Sergej Majboroda and Jenelle van Heerden | Textured lane paint |
| [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | Sidewalks, concrete trim and roofs |
| [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) | Rob Tuytel and Rico Cilliers | Roadside ground |
| [Metal Plate 02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | Galvanized guardrails and shop trim |

The filenames retain the Poly Haven asset and map identifiers. JPGs are original files. WebPs are 1K conversions of the corresponding 1K JPGs, encoded with libwebp at quality 93. The app generates facade relief, glass, trim, and interior lighting masks locally using its own facade and storefront atlases.

Byway also uses [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) and [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007), both from Poly Haven under CC0, on masonry and lower stories. Shop names, house numbers and operating hours come from map records. The finish, lettering and arrangement of the window displays are visual estimates.

The 3D wall geometry uses [Concrete Tile Facade](https://polyhaven.com/a/concrete_tile_facade), [Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03), and [Dark Brick Wall](https://polyhaven.com/a/dark_brick_wall) by Poly Haven contributors, licensed under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The albedo, normal and packed material maps are resampled to 768 pixels. Rebuild them with `node scripts/finishes.mjs` and cwebp. The additional shop display texture sheet is generated artwork. No individual window display is a verified photograph of the business.
