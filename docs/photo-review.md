# Compare a street photograph and a Byway frame

The optional review tool uses a local vision model to flag scenery that merits a closer look. It prints a JSON report. It cannot change scene geometry, write files, or save a correction.

## Run a comparison

Use [Ollama](https://ollama.com/) on the same computer as Byway. Install the project dependencies with `npm ci`, start Ollama, then run `ollama pull llava:7b` once. This download is about 4.7 GB. The review runs independently of the normal driving and narration features.

Use a street-level photograph you may process. Compare it to the same spot in the [field drive review](../data/field-drives/README.md). Match the approach direction, camera angle and framing as closely as possible. Copy the distance in metres from the shot’s `distanceM` in `summary.json`. The optional distance labels the result. Byway cannot establish a camera match from that number alone.

```sh
node scripts/review-pair.mjs \
  --reference /path/to/street.jpg --reference-kind photo \
  --render /path/to/driver.jpg --station-m 135
```

To check changes between builds without a photograph, use the [two Calgary renders](field/neighborhoods.md) in the repository. This example uses the later image as a reference and asks what the earlier version missed.

```sh
node scripts/review-pair.mjs \
  --reference docs/field/neighborhoods/calgary-after.jpg --reference-kind render \
  --render docs/field/neighborhoods/calgary-before.jpg --station-m 135
```

## Read the report

The model sees each frame separately. The script compares the left and right sides of the images for trees, paths, fences, hedges and building types. An uncertain label on either frame suppresses a finding for that feature. The tool withholds all findings if the model classifies either view as aerial or otherwise outside the street view, or if the larger width-to-height ratio exceeds the smaller by more than 25%.

On one run with LLaVA 7B, the Calgary comparison correctly flagged additional trees on the left. The same run missed the change from commercial frontage to detached houses. Read each `check` as a suggestion for visual inspection. Compare a second angle and a dated map before saving any correction. An image can hide a fence behind a parked van or show a shop that has since closed. Neither render verifies real-world conditions.

## Inputs and privacy

- The tool accepts a single JPEG, PNG or WebP per view, up to 32 MiB and 50 megapixels each. It applies image orientation, shrinks large stills to a maximum dimension of 1,024 pixels and removes metadata in memory. Signs and other identifying details in the pixels remain visible to the model.
- Only Ollama on `127.0.0.1:11434` receives pixels. The script checks the installed model’s reported capabilities before sending either image, rejects hosted models and disables redirects. Use `--model` to choose another installed local vision model that supports structured output.
- A missing model, a failed request or an invalid response produces an error and a nonzero exit code. The script accepts only fixed labels. It discards unexpected fields, free text and incomplete output by rejecting the report.
