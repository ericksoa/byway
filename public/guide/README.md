# Offline narration

Byway’s local audio guide uses the stock American English voice `am_michael` from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, licensed under Apache 2.0. [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx) is licensed under MIT. Only the synthesized audio is bundled. Neither ElevenLabs nor a recording of the app owner was used for these tracks.

## Rebuild the guide

Install [uv](https://docs.astral.sh/uv/) and [FFmpeg](https://ffmpeg.org/) with the libmp3lame encoder. Download the [Kokoro ONNX v1.0 model](https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.onnx) and [v1.0 voices](https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin) to one folder outside this project.

From the project root, run `uv run --python 3.12 scripts/narrate.py /path/to/model-folder`. Use `--topic history` or `--route seattle-snoqualmie` to limit rendering. The script verifies the model files, reads `data/stories.json`, and writes mono MP3 files at 24 kHz and 96 kbps to this directory. It processes speech locally.
