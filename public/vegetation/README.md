# Vegetation

All source photographs below are [Poly Haven assets](https://polyhaven.com/license) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), Rob Tuytel and Rico Cilliers. The twig color and opacity maps form the evergreen sprays.
- [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree), Rico Cilliers and Rob Tuytel. Branches are assembled from the leaf atlas.
- [Fern 02](https://polyhaven.com/a/fern_02), Rob Tuytel and Rico Cilliers, and [Grass Medium 01](https://polyhaven.com/a/grass_medium_01), Rob Tuytel and Rico Cilliers. Color and opacity maps form the low ground cover.
- [Bark Brown 02](https://polyhaven.com/a/bark_brown_02), Rob Tuytel. The color and tangent-space normal maps wrap tapered trunks.
- [Leafy Grass](https://polyhaven.com/a/leafy_grass), Charlotte Baglioni. Resampled ground detail complements aerial imagery.

Run `node scripts/vegetation.mjs` from the project root to rebuild the four WebP files with sharp. The atlas combines rotated, tinted source cutouts into individual sprays and clumps, leaving gutters around the four cells.

OpenCities supplies tree positions, height and sometimes a crown type. The renderer estimates branching and foliage. For streamed OpenStreetMap neighborhoods, woodland polygons determine forest coverage. Scattered grass, ferns and individual trees there are visual estimates. Distant trees use simplified silhouettes. See the [map attribution and license](../cities/ATTRIBUTION.md).
