# Surface material credits

The following OpenGL tangent-space normal maps (`nor_gl`) and packed ambient occlusion, roughness and metalness maps (`arm`) come from [Poly Haven](https://polyhaven.com/license), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

| Material | Credits | Application |
| --- | --- | --- |
| [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | Asphalt roadways and cross streets |
| [Asphalt 04](https://polyhaven.com/a/asphalt_04) | Sergej Majboroda and Jenelle van Heerden | Textured lane paint |
| [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | Sidewalks, concrete trim and roofs |
| [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) | Rob Tuytel and Rico Cilliers | Roadside ground |
| [Metal Plate 02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | Galvanized guardrails and shop trim |

The main asphalt albedo is a 4096 × 4096 conversion of Asphalt 02. A 2048 × 2048 [Clean Asphalt](https://polyhaven.com/a/clean_asphalt) sample by Dimitrios Savva supplies smaller aggregate. The road normal and ARM textures and all three concrete pavement maps are 2048 × 2048. Restore these and the sky assets using `node scripts/road-materials.mjs` with cwebp installed. Other maps in the table are 1K. The app generates facade relief, glass, trim, and interior lighting masks locally using its own facade and storefront atlases.

The [architecture atlas](../architecture/README.md) documents facade geometry, window and wall sources. The fallback display sheet uses generated artwork. See [storefront photography](../storefronts/credits.html) for the individual photographic matches.
