"""Record the body scan's voice coach lines as MP3 clips in public/coach-voice/.

Reads the JSON from scripts/coach-voice.mjs on stdin and speaks each line with Kokoro v1.0
(Apache-2.0, https://github.com/hexgrad/kokoro), voice "af_heart", through sherpa-onnx, then
encodes a small mono MP3 with ffmpeg. Removes clips that no line uses any more.

Setup (once, outside the repository):
  python3 -m venv venv && venv/bin/pip install sherpa-onnx soundfile numpy
  curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
  tar xjf kokoro-multi-lang-v1_0.tar.bz2
Run:
  node scripts/coach-voice.mjs | venv/bin/python scripts/coach-voice.py kokoro-multi-lang-v1_0
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import sherpa_onnx
import soundfile

VOICE = 3  # af_heart
SPEED = 0.95  # a measured, even pace
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "coach-voice")


def main(model: str) -> None:
    lines = json.load(sys.stdin)
    config = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                model=f"{model}/model.onnx",
                voices=f"{model}/voices.bin",
                tokens=f"{model}/tokens.txt",
                data_dir=f"{model}/espeak-ng-data",
                lexicon=f"{model}/lexicon-us-en.txt",
                lang="en-us",
            ),
            num_threads=4,
        ),
    )
    tts = sherpa_onnx.OfflineTts(config)
    os.makedirs(OUT, exist_ok=True)
    wanted = set()
    for line in lines:
        wanted.add(line["file"])
        target = os.path.join(OUT, line["file"])
        if os.path.exists(target):
            continue
        audio = tts.generate(line["text"], sid=VOICE, speed=SPEED)
        samples = np.asarray(audio.samples, dtype=np.float32)
        with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
            soundfile.write(wav.name, samples, audio.sample_rate)
            # Trim leading/trailing silence, normalise loudness, mono 24 kHz MP3.
            subprocess.run(
                [
                    "ffmpeg", "-loglevel", "error", "-y", "-i", wav.name,
                    "-af", "silenceremove=start_periods=1:start_threshold=-50dB,"
                    "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
                    "loudnorm=I=-16:TP=-1.5:LRA=11",
                    "-ar", "24000", "-ac", "1", "-b:a", "48k", target,
                ],
                check=True,
            )
        print(f"{line['file']}  {line['text']}")
    for name in os.listdir(OUT):
        if name.endswith(".mp3") and name not in wanted:
            os.remove(os.path.join(OUT, name))
            print(f"removed {name}")


if __name__ == "__main__":
    main(sys.argv[1])
