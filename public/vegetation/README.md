# Vegetation

All source meshes and photographs below are [Poly Haven assets](https://polyhaven.com/license) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), Rob Tuytel and Rico Cilliers. The twig color and opacity maps form the evergreen sprays.
- [Pine Tree 01](https://polyhaven.com/a/pine_tree_01), Rob Tuytel and Rico Cilliers. The tree model contributes a mature canopy.
- [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree), Rico Cilliers and Rob Tuytel. Branches are assembled from the leaf atlas.
- [Fern 02](https://polyhaven.com/a/fern_02), Rob Tuytel and Rico Cilliers, and [Grass Medium 01](https://polyhaven.com/a/grass_medium_01), Rob Tuytel and Rico Cilliers. Color and opacity maps form the low ground cover.
- [Bark Brown 02](https://polyhaven.com/a/bark_brown_02), Rob Tuytel. The color and tangent-space normal maps wrap tapered trunks.
- [Leafy Grass](https://polyhaven.com/a/leafy_grass), Charlotte Baglioni. Resampled ground detail complements aerial imagery.
- [Island Tree 01](https://polyhaven.com/a/island_tree_01), [02](https://polyhaven.com/a/island_tree_02) and [03](https://polyhaven.com/a/island_tree_03), scanned by Rob Tuytel and processed with Rico Cilliers. [Tree Small 02](https://polyhaven.com/a/tree_small_02) by Rico Cilliers supplies a fourth broadleaf form. The renderer uses simplified trunk meshes, branch silhouettes and the original leaf color and opacity maps.
- [Grass Medium 02](https://polyhaven.com/a/grass_medium_02) and [Shrub 03](https://polyhaven.com/a/shrub_03) by Rico Cilliers. Three grass models, including the dry grass material, and a flowering stalk supplement the older grass and fern patches.

Run `node scripts/vegetation.mjs` from the project root to rebuild the four WebP files with sharp. The atlas combines rotated, tinted source cutouts into individual sprays and clumps, leaving gutters around the four cells.

Run `node scripts/vegetation-canopies.mjs` to rebuild `canopies.webp`. The script fetches approximately 1.6 GB of glTF assets into temporary storage. Set `TREE_CACHE` to reuse local source files. It renders two fir forms, a pine and a jacaranda into three layers separated in depth. The final row contains the combined silhouettes used for more distant trees. The browser loads only the compressed atlas.

OpenCities supplies tree positions, height and sometimes a crown type. The renderer estimates branching and foliage. For streamed OpenStreetMap neighborhoods, woodland polygons determine forest coverage. Scattered grass, ferns and individual trees there are visual estimates. Distant trees use simplified silhouettes. See the [map attribution and license](../cities/ATTRIBUTION.md).

## Additional tree and ground cover artwork

Both renderers share the new geometry and textures. The four source trees are visual examples. Their species and exact shapes are estimates even where the location and height come from a municipal inventory. Each location keeps its selected form when it switches between near and distant geometry.

The offline build projects each tree along two perpendicular axes. Three layers per axis follow a grid of branch depths. The nearby trunk retains 352 to 360 triangles from its source mesh, with the existing brown bark material. The distant pair of silhouettes includes that tree's trunk. Distant trees and some conifers can still appear flat at oblique angles.

To regenerate `broadleaf.webp`, `src/broadleaf.json` and `verge.webp` from the repository root, use the following commands. The first build downloads about 280 MB. The [meshoptimizer](https://github.com/zeux/meshoptimizer) simplifier is only needed for this offline build.

```sh
export TREE_CACHE="${TMPDIR:-/tmp}/byway-trees"
npm install --prefix "$TREE_CACHE" --ignore-scripts --no-audit --no-fund meshoptimizer@1.0.1
MESHOPT_MODULE="$TREE_CACHE/node_modules/meshoptimizer/meshopt_simplifier.js" node scripts/vegetation-canopies.mjs --broadleaf
node scripts/vegetation-canopies.mjs --verge
```

## Terrain

[Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) and [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) by Amal Kumar, plus [Rock Face 03](https://polyhaven.com/a/rock_face_03) by Dario Barresi and Rico Cilliers, are CC0 scans from Poly Haven. The measured repeat lengths are approximately 90, 20 and 2.7 metres. Run `node scripts/relief.mjs` to bake ambient occlusion into the albedo and generate matched OpenGL normal maps.

The renderer blends these examples according to terrain slope and viewing distance. Rock type and small ledges are visual estimates. The road grade and the underlying elevation grid remain unchanged.

## Regional vegetation and ground colour

Byway uses the 1991–2020 Köppen–Geiger climate classes at 0.1° resolution. The [corrected release](https://doi.org/10.6084/m9.figshare.21789074.v2) supplies the historical grid. Byway extracted and run-length encoded its categorical values, then blended the visual settings of neighboring cells. Run `uv run scripts/climate.py` to regenerate `src/climate-grid.json` from the original GeoTIFF. The app reads the compact grid locally.

Climate map attribution under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) follows the [authors’ license](https://www.gloh2o.org/koppen/). Beck, H. E., T. R. McVicar, N. Vergopolan, A. Berg, N. J. Lutsko, A. Dufour, Z. Zeng, X. Jiang, A. I. J. M. van Dijk and D. G. Miralles. [High-resolution (1 km) Köppen-Geiger maps for 1901–2099 based on constrained CMIP6 projections](https://doi.org/10.1038/s41597-023-02549-6). Scientific Data 10, 724 (2023).

The local elevation, climate and [Natural Earth](https://www.naturalearthdata.com/) region influence the dry-grass fraction, canopy shapes and estimated woodland density. They do not measure current weather, species or seasonal colour. Tree records retain their heights and known shape codes. Additional trees require mapped woodland and must clear roads, structures, water and existing tree positions.
