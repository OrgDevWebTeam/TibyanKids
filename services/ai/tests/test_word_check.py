# The real Arabic word and sentence checks (app/word_check.py) with a fake Whisper and a fake gate.
import json
import logging

import pytest

from app import pipeline, word_check
from app.adapters import arabic_words
from app.audio import AudioError

ATTEMPT = "attempt-1"
WORD = "كَتَبَ"
SENTENCE = "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ"


class FakeWhisper:
    """Stands in for Whisper large-v3: returns a fixed text, or raises an error, and checks the lock."""

    def __init__(self, text="", error=None, probability=0.8):
        """The text it will hear with its probability, or the error it will raise."""
        self.text = text
        self.error = error
        self.probability = probability
        self.calls = 0
        self.max_new_tokens = None

    def transcribe(self, clip, max_new_tokens):
        """The fixed text and probability; the lock must be held while the GPU runs."""
        assert pipeline.MODELS_LOCK.locked()
        self.calls += 1
        self.max_new_tokens = max_new_tokens
        if self.error is not None:
            raise self.error
        return self.text, self.probability


class FakeGate:
    """Stands in for the quality gate: one fixed answer."""

    def __init__(self, quality="ok"):
        """The quality it will return."""
        self.quality = quality

    def check(self, samples):
        """(quality, report, clip) like check_quality()."""
        clip = "clip" if self.quality == "ok" else None
        return self.quality, {"speechSeconds": 0.6}, clip


def use_whisper(monkeypatch, whisper, quality="ok", switched_on=True):
    """The fake Whisper and gate in the words check, the model loaded or switched off."""
    monkeypatch.setattr(word_check, "decode_audio", bytes)
    monkeypatch.setattr(word_check, "check_quality", FakeGate(quality).check)
    monkeypatch.setattr(arabic_words, "transcribe", whisper.transcribe)
    monkeypatch.setattr(arabic_words, "model_version", FakeVersion().model_version)
    loaded = {arabic_words.NAME} if switched_on else set()
    monkeypatch.setattr(pipeline, "loaded_models", loaded)


class FakeVersion:
    """A fixed model version."""

    def model_version(self):
        """The version."""
        return "v1"


def test_the_expected_letters_are_accepted_with_the_model_version(monkeypatch):
    """The word heard with the expected letters (marks are not compared) is accepted."""
    whisper = FakeWhisper(" كتب.")
    use_whisper(monkeypatch, whisper)

    result = word_check.check_reading(b"audio", WORD, ATTEMPT)

    assert (result.decision, result.quality, result.findings) == ("accepted", "ok", [])
    assert (result.model, result.modelVersion, result.attemptId) == ("faster-whisper", "v1", ATTEMPT)
    assert whisper.max_new_tokens == arabic_words.MAX_NEW_TOKENS


@pytest.mark.parametrize("heard", ["كلب", "كتب كتب", "", "Thank you.", "الكتب"])
def test_anything_else_is_uncertain_never_error(monkeypatch, heard):
    """Another word, two words, nothing, another script or an extra ال: uncertain, never error (ADR-0010)."""
    use_whisper(monkeypatch, FakeWhisper(heard))

    result = word_check.check_reading(b"audio", WORD, ATTEMPT)

    assert (result.decision, result.quality) == ("uncertain", "ok")


def test_a_word_with_one_letter_off_names_that_letter(monkeypatch):
    """The letter not heard as written comes back by its place in the word, never what was heard."""
    use_whisper(monkeypatch, FakeWhisper("كلب", probability=0.62))

    result = word_check.check_reading(b"audio", WORD, ATTEMPT)

    [finding] = result.findings
    assert (finding.wordIndex, finding.code, finding.letterIndexes) == (1, "ERR_PRON_LETTER_SUB", [2])
    assert (finding.category, finding.messageKey) == ("pronunciation", "FEEDBACK_LISTEN_AND_REPEAT_WORD")
    assert finding.confidence == 0.62


def test_a_word_not_heard_at_all_is_missed(monkeypatch):
    """Nothing heard: the whole word is missed, with no letters."""
    use_whisper(monkeypatch, FakeWhisper(""))

    [finding] = word_check.check_reading(b"audio", WORD, ATTEMPT).findings

    assert (finding.code, finding.letterIndexes, finding.messageKey) == (
        "ERR_MEM_OMISSION",
        None,
        "FEEDBACK_WORD_MISSED",
    )


def test_a_gate_rejection_never_reaches_the_model(monkeypatch):
    """A rejected recording is not an attempt and the model never hears it."""
    whisper = FakeWhisper("كتب")
    use_whisper(monkeypatch, whisper, quality="silent")

    result = word_check.check_reading(b"audio", WORD, ATTEMPT)

    assert (result.decision, result.quality, whisper.calls) == ("uncertain", "silent", 0)


def test_switched_off_is_uncertain_with_model_none_and_version_off(monkeypatch):
    """ARABIC_WORDS_ENABLED=false: the gate still runs, then every word is uncertain."""
    whisper = FakeWhisper("كتب")
    use_whisper(monkeypatch, whisper, switched_on=False)

    result = word_check.check_reading(b"audio", WORD, ATTEMPT)

    assert (result.decision, result.model, result.modelVersion) == ("uncertain", "none", "off")
    assert whisper.calls == 0


def test_switched_off_still_rejects_a_silent_recording(monkeypatch):
    """A switched-off model never skips the gate: a silent recording is still recorded again."""
    use_whisper(monkeypatch, FakeWhisper(), quality="silent", switched_on=False)

    assert word_check.check_reading(b"audio", WORD, ATTEMPT).quality == "silent"


def test_a_model_crash_raises_model_failed_and_is_logged(monkeypatch, caplog):
    """A Whisper crash raises ModelFailed, and the log line says so."""
    use_whisper(monkeypatch, FakeWhisper(error=RuntimeError("CUDA error")))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"), pytest.raises(pipeline.ModelFailed):
        word_check.check_reading(b"audio", WORD, ATTEMPT)

    entry = json.loads(caplog.records[0].getMessage())
    assert (entry["error"], entry["models"]) == ("MODEL_FAILED", {"faster-whisper": "error"})


def test_unreadable_audio_raises_its_audio_error(monkeypatch):
    """Unreadable audio raises its audio error."""
    use_whisper(monkeypatch, FakeWhisper())
    monkeypatch.setattr(word_check, "decode_audio", FakeDecode().decode)

    with pytest.raises(AudioError):
        word_check.check_reading(b"audio", WORD, ATTEMPT)


class FakeDecode:
    """Stands in for ffmpeg on a file that is not audio."""

    def decode(self, audio_bytes):
        """Always fails."""
        raise AudioError("DECODE_FAILED", "The file is not readable audio")


def test_one_log_line_with_numbers_and_codes_never_the_text(monkeypatch, caplog):
    """The log holds numbers and codes only: neither the word nor what was heard."""
    use_whisper(monkeypatch, FakeWhisper("كلب"))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        word_check.check_reading(b"audio", WORD, ATTEMPT)

    assert len(caplog.records) == 1
    line = caplog.records[0].getMessage()
    entry = json.loads(line)
    assert (entry["stage"], entry["decision"], entry["wordsHeard"]) == ("arabic-word", "uncertain", 1)
    assert set(entry["ms"]) == {"decode", "gate", "faster-whisper", "total"}
    assert "كلب" not in line and "كتب" not in line and "\\u0643" not in line


def test_a_sentence_with_every_word_s_letters_is_accepted_with_room_to_hear_it(monkeypatch):
    """The sentence heard with exactly its words' letters is accepted; Whisper had room for a sentence."""
    whisper = FakeWhisper(" أسكن في بيت كبير.")
    use_whisper(monkeypatch, whisper)

    result = word_check.check_reading(b"audio", SENTENCE, ATTEMPT)

    assert (result.decision, result.quality, result.model) == ("accepted", "ok", "faster-whisper")
    assert whisper.max_new_tokens == arabic_words.SENTENCE_MAX_NEW_TOKENS


@pytest.mark.parametrize(
    "heard",
    ["أسكن في بيت", "أسكن في بيت كبير جدا", "أسكن في بيت صغير", "في أسكن بيت كبير", "أسكن فيبيت كبير"],
)
def test_a_sentence_with_a_word_missing_added_changed_or_moved_is_uncertain(monkeypatch, heard):
    """One word short, one more, another word, another order, two words run together: uncertain."""
    use_whisper(monkeypatch, FakeWhisper(heard))

    result = word_check.check_reading(b"audio", SENTENCE, ATTEMPT)

    assert (result.decision, result.quality) == ("uncertain", "ok")


@pytest.mark.parametrize(
    "heard, expected",
    [
        ("أسكن في بيت صغير", [(4, "ERR_MEM_SUBSTITUTION")]),
        ("أسكن في بيت", [(4, "ERR_MEM_OMISSION")]),
        ("أسكن بيت كبير", [(2, "ERR_MEM_OMISSION")]),
        ("أسكن في بيت كبير جدا", []),
    ],
)
def test_a_sentence_names_the_words_not_heard_as_written(monkeypatch, heard, expected):
    """A changed or missing word comes back by its place in the sentence; an added word names none."""
    use_whisper(monkeypatch, FakeWhisper(heard))

    result = word_check.check_reading(b"audio", SENTENCE, ATTEMPT)

    assert [(finding.wordIndex, finding.code) for finding in result.findings] == expected
    assert all(finding.letterIndexes is None for finding in result.findings)


def test_a_sentence_logs_its_own_stage_never_the_text(monkeypatch, caplog):
    """The log line names the sentence stage and never holds what was heard or expected."""
    use_whisper(monkeypatch, FakeWhisper("أسكن في بيت كبير"))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        word_check.check_reading(b"audio", SENTENCE, ATTEMPT)

    line = json.loads(caplog.records[-1].getMessage())
    assert (line["stage"], line["decision"]) == ("arabic-sentence", "accepted")
    assert "بيت" not in caplog.text

