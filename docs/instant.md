# Local InstantNuRec reconstruction

Byway runs NVIDIA's [InstantNuRec PA-front](https://research.nvidia.com/labs/sil/projects/instant-nurec/) on the existing **San Francisco to I-280** camera drive. The model uses the recorded video, camera trajectory and an estimated pinhole calibration to predict depth and dense static 3D Gaussians. This path uses local PyTorch with CPU or Apple Metal (MPS). It can run independently of the [NuRec rendering service](nurec.md).

## Reproduce the inputs

From the repository root, use Python 3.11 and curl with HTTPS and byte-range support.

```sh
python3.11 -m venv .cache/instant-venv
source .cache/instant-venv/bin/activate
python -m pip install -r scripts/instant/requirements.txt
python -B scripts/instant/run.py prepare
python -B scripts/instant/run.py check
```

The default cache is `.cache/instant`. To use another location, put `--cache /absolute/path` before each subcommand. Preparation fetches the source archive, a 730,200,087-byte checkpoint and only the ZIP directory and selected pose ranges from comma2k19. If the network blocks range reads, use `prepare --archive /path/to/Chunk_1.zip`. The check verifies the pinned inputs, frame timing and a segment boundary, then strictly loads all 574 state entries on CPU. Subsequent runs use local files. Keep the cache, virtual environment and large intermediate files out of Git.

## Generate depth and Gaussians

These examples use Apple Metal. Replace `--device mps` with `--device cpu` for CPU inference. The default is CPU. Use `--threads 1` to limit CPU use. Run one job at a time on memory-constrained systems.

```sh
python -B scripts/instant/run.py depth --device mps --out .cache/instant/depths
python -B scripts/instant/interpolate.py .cache/instant/depths
python -B scripts/instant/trajectory.py --depths .cache/instant/depths
python -B scripts/instant/exposure.py data/camera/sf-daly-city public/neural/sf-daly-city/exposure.json
python -B scripts/instant/run.py gaussians --device mps --first 363 --views 18 \
  --step 6 --height 448 --out .cache/instant/363.npz
python -B scripts/instant/pack.py .cache/instant/363.npz public/neural/sf-daly-city/gs363
python -B scripts/instant/run.py gaussians --device mps --first 105 --views 14 \
  --step 6 --height 448 --out .cache/instant/105.npz
python -B scripts/instant/pack.py .cache/instant/105.npz public/neural/sf-daly-city/gs105
```

Depth uses 14 views at 490 × 280 with a four-frame stride and four overlapping views. The 900 PNGs are unsigned 16-bit camera Z in units of 1/256 meter. PNG number `i` corresponds to video frame `4*i`. Repeating the command resumes complete windows. Use a new directory if the inputs change. Interpolation to the 20 Hz video timeline is a separate step.

The Gaussian example spans frames 363 through 465, from 18.15 to 23.25 seconds, in 0.30-second increments. The dense NPZ contains `input`, `indices`, `pose`, `positions`, `densities`, `scales`, `rotations`, `rgb`, `semantic_class` and `affine_matrix`. It retains the unfiltered model tensors prior to viewer compression. For a smaller trial use six views at height 224. Image width is seven fourths of height. The model can need several gigabytes of working memory.

## Playback assets

The SF chase path uses measured motion, an estimated 1.35 m camera height and a nominal 9.5 m separation. It shortens the offset on bends and near vehicles detected in the depth field. The corrections at the two segment joins preserve each segment’s internal displacement. Exposure comes from local road brightness. The two Gaussian scenes use 14 and 18 views. Each primitive occupies 20 bytes after quantization. The renderer projects anisotropic covariance onto the image plane, using a bounded camera angle and fixed depth order along the corridor. Moving-object occlusion is approximate. The far sky uses measured colors. No background video is loaded in this mode.

The georeferenced video tool also supports West Virginia and Croatia. Run the following after preparing the model. These commands regenerate the derived files inside the repository. The original recordings stay unchanged.

```sh
for clip in blue-gray-trail peljesac; do
  python -B scripts/instant/geodrive.py "data/camera/$clip/drive.json" --device mps
  python -B scripts/instant/exposure.py "data/camera/$clip" "public/neural/$clip/exposure.json"
done
```

The US 33 route has 300 inferred depth samples and the Croatian route has 158. These routes use estimated poses and lenses. US 33 uses lane paint and GPS, while the D414 uses measured lane centers as additional anchors. The app interpolates to the original 30 Hz. Source focus loss in the Croatia clip around 22 seconds remains visible. All three routes together contain 1,358 model depth samples and 6,344 displayed frames. Each grayscale sheet represents one second. WebP compression, sky masking and the conversion to 8-bit inverse depth introduce error. These are visual assets for a simulation.

The [source recordings and licenses](../data/camera/README.md) apply to the corresponding derivatives. West Virginia imagery is by Andy Arthur. The Croatian excerpt and its derived visual assets are by Quahadi and Byway under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit the model, camera footage, car and map sources when sharing the respective outputs.

## Calibration and scope

[The bundled capture](../data/camera/README.md) contains 3,600 frames at 20 Hz from consecutive segments 4–6 of the same comma.ai trip. Its final manifest sample at 180 seconds closes the timeline. The utility verifies the nine original position, orientation and timestamp arrays against pinned digests. It converts forward/right/down to right/down/forward, reorders WXYZ quaternions for SciPy and expresses positions and rotations relative to the first camera in each window. The 1164 × 654 crop uses focal lengths 910 pixels and principal point (582, 349), scaled separately per axis. Lens distortion and rolling shutter are unmodeled.

A temporary source tree retains upstream notices and marks the Byway adaptations. These defer annotations, omit unused pipeline dependencies, reuse the semantic enum and split large attention queries into groups of 512 with the complete keys and values. Model weights stay unchanged. Camera translations are scaled by the released configuration for the encoder. Rays and exported poses remain in meters. Depth uses the model's depth head and inverse scene scale. The full static decoder produces the Gaussian outputs. Device-specific floating-point variation is possible. This is a Byway adaptation, with no dynamic actor tracking, ground-truth depth or guarantee for unseen viewpoints. It does not generate reconstructions for unrelated map locations.

## Sources and terms

- [NVIDIA InstantNuRec code at 20a36788](https://github.com/NVIDIA/instant-nurec/tree/20a36788e437148951678f644e2fbc5ef70f35ae), [Apache 2.0](https://github.com/NVIDIA/instant-nurec/blob/20a36788e437148951678f644e2fbc5ef70f35ae/LICENSE.txt) and [third-party notices](https://github.com/NVIDIA/instant-nurec/blob/20a36788e437148951678f644e2fbc5ef70f35ae/THIRD_PARTY_LICENSE.txt). This CPU/MPS path omits the optional CUDA rasterizer.
- [PA-front 1.1.0 checkpoint at 73536a97](https://huggingface.co/nvidia/instant-nurec/tree/73536a971c00ff9d505c93815c90ef31414c21da/pth) under the [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/). Checkpoint SHA-256 is `a3b707342cc12d910383f14c8bad4445dcaf42623ce2044394cf53693dfea94b`.
- [comma2k19 Chunk 1 at 4bff77c7](https://huggingface.co/datasets/commaai/comma2k19/tree/4bff77c7254c654c28d4c2726186b4e825adccee/raw_data), © 2018 comma.ai under the [MIT license](../data/camera/sf-daly-city/LICENSE). Keep camera and route credits with derived media.
