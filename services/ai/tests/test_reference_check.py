# The check of an uploaded reference recitation (app/reference_check.py) with fake models and audio.
import numpy as np
import pytest

from app import reference_check
from app.policy import make_finding

AYAH = {
    "text_uthmani": "a b",
    "words": [
        {"position": 1, "text": "a", "text_imlaei": "a"},
        {"position": 2, "text": "b", "text_imlaei": "b"},
    ],
}


class FakeWhisper:
    """whisper-quran with set findings, or a Runaway."""

    class Runaway(Exception):
        """Stands in for whisper-quran's Runaway."""

    def __init__(self, findings=(), runaway=False):
        """Keeps what find_errors() gives."""
        self.findings = list(findings)
        self.runaway = runaway

    def find_errors(self, samples, words):
        """The set findings, or a Runaway."""
        if self.runaway:
            raise self.Runaway()
        return self.findings


class FakeMuaalem:
    """quran-muaalem whose load_model() gives nothing: word_frames is faked too."""

    def load_model(self):
        """No model is needed by the fake word_frames."""
        return None


def no_alignment(model, samples, text):
    """The aligner's error for a recording too short for the ayah."""
    raise ValueError("too short")


def use(monkeypatch, seconds, whisper, frames=None):
    """Fake audio of this length, fake models and, unless None, these word frames."""
    samples = np.zeros(int(seconds * 16000), dtype=np.float32)
    monkeypatch.setattr(reference_check, "decode_audio", lambda audio_bytes: samples)
    monkeypatch.setattr(reference_check, "whisper_quran", whisper)
    monkeypatch.setattr(reference_check, "muaalem", FakeMuaalem())
    if frames is not None:
        monkeypatch.setattr(reference_check, "word_frames", lambda model, samples, text: frames)


def test_a_matching_recitation_gets_a_timing_for_every_word(monkeypatch):
    """A matching recitation gets a timing for every word, the last one ending with the file."""
    use(monkeypatch, 2, FakeWhisper(), frames=([(0, 20), (21, 50)], 40))
    result = reference_check.check_reference(b"x", AYAH)
    assert result.problem is None
    assert result.durationMs == 2000
    assert [(w.position, w.startMs, w.endMs) for w in result.words] == [(1, 0, 800), (2, 800, 2000)]


def test_other_words_name_the_ayah_words_that_differ(monkeypatch):
    """Other words name the ayah's words that differ, and give no timings."""
    findings = [make_finding(2, "ERR_MEM_SUBSTITUTION", 0.9, 0, 0)]
    use(monkeypatch, 2, FakeWhisper(findings))
    result = reference_check.check_reference(b"x", AYAH)
    assert (result.problem, result.wordsDiffer, result.words) == ("WORDS_DIFFER", [2], [])


@pytest.mark.parametrize(
    "seconds, whisper, problem",
    [(31, FakeWhisper(), "TOO_LONG"), (2, FakeWhisper(runaway=True), "NOT_UNDERSTOOD")],
)
def test_a_recitation_that_cannot_be_used_says_why(monkeypatch, seconds, whisper, problem):
    """A recitation that is too long, or that the model cannot finish, says why."""
    use(monkeypatch, seconds, whisper)
    assert reference_check.check_reference(b"x", AYAH).problem == problem


def test_a_recitation_that_cannot_be_aligned_says_so(monkeypatch):
    """A recitation too short for the ayah's sounds cannot be aligned."""
    use(monkeypatch, 2, FakeWhisper())
    monkeypatch.setattr(reference_check, "word_frames", no_alignment)
    assert reference_check.check_reference(b"x", AYAH).problem == "ALIGN_FAILED"
