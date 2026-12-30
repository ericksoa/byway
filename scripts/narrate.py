# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["kokoro-onnx==0.7.0", "num2words==0.5.14"]
# ///
"""Build the bundled stock narration with uv run scripts/narrate.py <model-directory>.

See public/guide/README.md for model downloads. Requires ffmpeg on PATH. Synthesis
and encoding run locally. The running web app needs only the resulting MP3s.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

from kokoro_onnx import Kokoro
from num2words import num2words

ROOT = Path(__file__).resolve().parents[1]
MODEL_FILES = {
    "kokoro-v1.0.onnx": "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
TOPICS = ("history", "food", "economy")

# Correct local names in the speech track while keeping written captions intact.
PRONUNCIATION = {
    "snˈɑːkwɑːmi": "snoʊkwˈɑːlmi",
    "dˈuːwæmɪʃ": "duːwˈɑːmɪʃ",
    "ɹˈeɪniɚ": "ɹeɪnˈɪɹ",
    "nˈɪskwɑːli": "nɪskwˈɑːli",
    "sˈælɪʃ": "sˈeɪlɪʃ",
    "pjuːˈæləp": "pjuːˈælʌp",
    "jækˈɑːmə": "jˈækɪmə",
    "tʃˈɪnʊk": "tʃɪnˈʊk",
    "kˈɑːkɐnˌiː": "kˈoʊkənˌiː",
    "fˈɑːɹm pɹədˈuːs": "fˈɑːɹm pɹˈoʊduːs",
    "mˈæɹiənz": "mˌɛɹiˈænz",
}


def expand_year(match):
    year, plural = match.groups()
    words = num2words(int(year), to="year")
    if not plural:
        return words
    return words[:-1] + "ies" if words.endswith("y") else words + "s"


def render(engine, text, output):
    text = re.sub(r"\b(1[5-9]\d{2}|20[0-2]\d)(s?)\b", expand_year, text.replace("’", "'"))
    phones = engine.tokenizer.phonemize(text)
    for original, corrected in PRONUNCIATION.items():
        phones = phones.replace(original, corrected)
    samples, rate = engine.create(phones, voice="am_michael", speed=.97, is_phonemes=True)
    # The guard silence prevents clipping a consonant when switching stories.
    encoded = subprocess.run([
        "ffmpeg", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
        "-af", "highpass=f=60,loudnorm=I=-17:TP=-2:LRA=9,aresample=24000,adelay=75,apad=pad_dur=0.22",
        "-b:a", "96k", "-c:a", "libmp3lame", "-f", "mp3", "pipe:1",
    ], input=samples.astype("<f4").tobytes(), stdout=subprocess.PIPE, check=True)
    output.write_bytes(encoded.stdout)
    print(f"{output.name}: {len(samples) / rate:.1f}s", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_directory", type=Path)
    parser.add_argument("--topic", choices=TOPICS)
    parser.add_argument("--route")
    args = parser.parse_args()
    models = []
    for name, digest in MODEL_FILES.items():
        path = args.model_directory / name
        with path.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise ValueError(f"Unexpected model file: {path}")
        models.append(str(path))
    stories = json.loads((ROOT / "data/stories.json").read_text(encoding="utf8"))
    engine = Kokoro(*models)
    for topic in [args.topic] if args.topic else TOPICS:
        for route in [args.route] if args.route else stories:
            for i, chapter in enumerate(stories[route]):
                render(engine, chapter[topic], ROOT / f"public/guide/{route}-{i}-{topic}.mp3")


if __name__ == "__main__":
    main()
