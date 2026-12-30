# Vegetation

All source meshes and photographs below are [Poly Haven assets](https://polyhaven.com/license) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), Rob Tuytel and Rico Cilliers. The twig color and opacity maps form the evergreen sprays.
- [Pine Tree 01](https://polyhaven.com/a/pine_tree_01), Rob Tuytel and Rico Cilliers. The tree model contributes a mature canopy.
- [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree), Rico Cilliers and Rob Tuytel. Branches are assembled from the leaf atlas.
- [Fern 02](https://polyhaven.com/a/fern_02), Rob Tuytel and Rico Cilliers, and [Grass Medium 01](https://polyhaven.com/a/grass_medium_01), Rob Tuytel and Rico Cilliers. Color and opacity maps form the low ground cover.
- [Bark Brown 02](https://polyhaven.com/a/bark_brown_02), Rob Tuytel. The color and tangent-space normal maps wrap tapered trunks.
- [Leafy Grass](https://polyhaven.com/a/leafy_grass), Charlotte Baglioni. Resampled ground detail complements aerial imagery.

Run `node scripts/vegetation.mjs` from the project root to rebuild the four WebP files with sharp. The atlas combines rotated, tinted source cutouts into individual sprays and clumps, leaving gutters around the four cells.

Run `node scripts/vegetation-canopies.mjs` to rebuild `canopies.webp`. The script fetches approximately 1.6 GB of glTF assets into temporary storage. Set `TREE_CACHE` to reuse local source files. It renders two fir forms, a pine and a jacaranda into three layers separated in depth. The final row contains the combined silhouettes used for more distant trees. The browser loads only the compressed atlas.

OpenCities supplies tree positions, height and sometimes a crown type. The renderer estimates branching and foliage. For streamed OpenStreetMap neighborhoods, woodland polygons determine forest coverage. Scattered grass, ferns and individual trees there are visual estimates. Distant trees use simplified silhouettes. See the [map attribution and license](../cities/ATTRIBUTION.md).

## Terrain

[Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) and [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) by Amal Kumar, plus [Rock Face 03](https://polyhaven.com/a/rock_face_03) by Dario Barresi and Rico Cilliers, are CC0 scans from Poly Haven. The measured repeat lengths are approximately 90, 20 and 2.7 metres. Run `node scripts/relief.mjs` to bake ambient occlusion into the albedo and generate matched OpenGL normal maps.

The renderer blends these examples according to terrain slope and viewing distance. Rock type and small ledges are visual estimates. The road grade and the underlying elevation grid remain unchanged.
