# Says one short line with Chatterbox Multilingual (its built-in voice), keeping a take that is not too long.
import io
import os
import threading
from pathlib import Path

import soundfile
import torch
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

TAKES = 3
SECONDS_BASE = 1.0
SECONDS_PER_WORD = 0.9

MODEL_LOCK = threading.Lock()
loaded = {}


def load_model():
    """Loads the model once from VOICE_MODEL_DIR onto the GPU."""
    model_dir = Path(os.environ.get("VOICE_MODEL_DIR", "models/chatterbox"))
    loaded["model"] = ChatterboxMultilingualTTS.from_local(model_dir, device="cuda")


def longest_seconds(text):
    """The longest a good take of this text can be: a longer one repeats or goes on babbling."""
    return SECONDS_BASE + SECONDS_PER_WORD * len(text.split())


def to_wav(audio, rate):
    """The model's audio as the bytes of a WAV file."""
    buffer = io.BytesIO()
    soundfile.write(buffer, audio.squeeze(0).cpu().numpy(), rate, format="WAV", subtype="FLOAT")
    return buffer.getvalue()


def make_takes(text, language):
    """Up to TAKES takes, as (seconds, audio); stops at the first one that is not too long."""
    model = loaded["model"]
    takes = []
    with MODEL_LOCK:
        for seed in range(1, TAKES + 1):
            torch.manual_seed(seed)
            audio = model.generate(text, language_id=language)
            seconds = audio.shape[-1] / model.sr
            takes.append((seconds, audio))
            if seconds <= longest_seconds(text):
                break
    return takes


def say(text, language):
    """A WAV of the shortest take: the good one if there is one, since every take before it was too long."""
    seconds, audio = min(make_takes(text, language), key=take_length)
    return to_wav(audio, loaded["model"].sr)


def take_length(take):
    """The seconds of a (seconds, audio) take, to find the shortest."""
    return take[0]


def say_take(text, language, seed):
    """One take of the text with this seed, as a WAV: the same seed gives the same take again."""
    model = loaded["model"]
    with MODEL_LOCK:
        torch.manual_seed(seed)
        audio = model.generate(text, language_id=language)
    return to_wav(audio, model.sr)

