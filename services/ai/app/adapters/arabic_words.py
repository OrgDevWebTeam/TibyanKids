# The Arabic words stage (FR-ARB-002, ADR-0010): Whisper large-v3, pinned, on the GPU, and the word match.
import math
import os
import re
from difflib import SequenceMatcher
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
    """(text, probability) heard in one clip: Arabic, greedy, short, no timestamps, no VAD (ADR-0010)."""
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
    segments = list(segments)
    if not segments:
        return "", 0.0
    log_probability = sum(segment.avg_logprob for segment in segments) / len(segments)
    return "".join(segment.text for segment in segments), round(math.exp(log_probability), 3)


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


def mismatches(heard, expected_text):
    """What was not heard as written: a sentence's words, or one word's letters, counted from 1."""
    heard_words = letters_of(heard)
    expected_words = letters_of(expected_text)
    if len(expected_words) == 1:
        return letter_mismatches("".join(heard_words), expected_words[0])
    found = []
    matcher = SequenceMatcher(a=expected_words, b=heard_words, autojunk=False)
    for tag, start, end, _, _ in matcher.get_opcodes():
        if tag in ("replace", "delete"):
            code = "ERR_MEM_SUBSTITUTION" if tag == "replace" else "ERR_MEM_OMISSION"
            found.extend({"wordIndex": index + 1, "code": code} for index in range(start, end))
    return found


def letter_mismatches(heard_letters, expected_letters):
    """One word's letters not heard as written; the whole word when nothing was heard."""
    if not heard_letters:
        return [{"wordIndex": 1, "code": "ERR_MEM_OMISSION"}]
    matcher = SequenceMatcher(a=expected_letters, b=heard_letters, autojunk=False)
    wrong = [
        index + 1
        for tag, start, end, _, _ in matcher.get_opcodes()
        if tag in ("replace", "delete")
        for index in range(start, end)
    ]
    if not wrong:
        return []
    return [{"wordIndex": 1, "code": "ERR_PRON_LETTER_SUB", "letterIndexes": wrong}]
