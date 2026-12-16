# The Arabic words stage (FR-ARB-002, ADR-0010): Whisper large-v3, pinned, on the GPU, and the word match.
import os
import re
from functools import cache

import torch
from faster_whisper import WhisperModel

from app.adapters.whisper_quran import normalize
from app.model_files import check_revision, local_copy

NAME = "faster-whisper"
HF_REPO = "Systran/faster-whisper-large-v3"
HF_REVISION = os.environ.get("ARABIC_WORDS_REVISION", "edaa852ec7e145841d8ffdb056a99866b5f0a478")
HF_FILES = ["config.json", "model.bin", "preprocessor_config.json", "tokenizer.json", "vocabulary.json"]
MAX_NEW_TOKENS = 10
SENTENCE_MAX_NEW_TOKENS = 40
NOT_A_LETTER = re.compile("[^ء-ي]")


def model_folder():
    """The pinned copy in services/ai/models/ (no Hugging Face cache fallback)."""
    check_revision(HF_REVISION, "ARABIC_WORDS_REVISION")
    folder = local_copy(HF_REPO, HF_REVISION)
    if folder is None:
        raise FileNotFoundError(f"{HF_REPO} is not in services/ai/models/: run scripts/download_models.py")
    return folder


@cache
def load_model():
    """The model in float16 on the GPU, loaded once."""
    if not torch.cuda.is_available():
        raise RuntimeError("No CUDA GPU: the Arabic words model runs on the GPU machine")
    return WhisperModel(str(model_folder()), device="cuda", compute_type="float16")


def model_version():
    """Exact model revision (OPS-008)."""
    return f"{HF_REPO}@{HF_REVISION[:12]}"


def transcribe(clip, max_new_tokens):
    """The text heard in one clip: Arabic, greedy, short, no timestamps, no faster-whisper VAD (ADR-0010)."""
    segments, _ = load_model().transcribe(
        clip,
        language="ar",
        beam_size=1,
        temperature=0.0,
        max_new_tokens=max_new_tokens,
        without_timestamps=True,
        condition_on_previous_text=False,
        vad_filter=False,
    )
    return "".join(segment.text for segment in segments)


def letters_of(text):
    """The letters of each word, without marks, punctuation or other scripts, one form per letter."""
    words = []
    for word in text.split():
        letters = NOT_A_LETTER.sub("", normalize(word))
        if letters:
            words.append(letters)
    return words


def is_the_word(heard, expected_word):
    """True only when the same words were heard, in order, each with exactly the expected letters."""
    return letters_of(heard) == letters_of(expected_word)
