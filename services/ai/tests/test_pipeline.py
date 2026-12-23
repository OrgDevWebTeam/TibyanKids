# The real check (app/pipeline.py) with fake models and a fake gate.
import json
import logging
from types import SimpleNamespace

import pytest

from app import pipeline, reference
from app.audio import AudioError
from app.policy import make_finding

ATTEMPT = "attempt-1"
MUAALEM = "quran-muaalem"
WHISPER = "whisper-quran"
TIMINGS = reference.get_word_timings(1, 1)


class Runaway(Exception):
    """Stands in for whisper-quran's Runaway."""
    pass


def fake_model(name, findings=None, error=None):
    """An adapter with the same names as the real ones: NAME, model_version(), find_errors(), Runaway."""

    def find_errors(samples, reference):
        """Returns the findings, or raises the error."""
        if error is not None:
            raise error
        return findings or []

    return SimpleNamespace(NAME=name, model_version=lambda: "v1", find_errors=find_errors, Runaway=Runaway)


@pytest.fixture(autouse=True)
def fake_audio(monkeypatch):
    """Decoding and the gate replaced: every recording passes."""
    monkeypatch.setattr(pipeline, "decode_audio", lambda audio_bytes: "samples")
    monkeypatch.setattr(pipeline, "check_quality", lambda samples: ("ok", {"snrDb": 30.0}, "clip"))
    monkeypatch.delenv("CONFIDENCE_THRESHOLD", raising=False)


def use_models(monkeypatch, muaalem_model=None, whisper_model=None, loaded=(MUAALEM, WHISPER)):
    """Fake models in the pipeline, with these switched on and loaded."""
    monkeypatch.setattr(pipeline, "muaalem", muaalem_model or fake_model("quran-muaalem"))
    monkeypatch.setattr(pipeline, "whisper_quran", whisper_model or fake_model("whisper-quran"))
    monkeypatch.setattr(pipeline, "loaded_models", set(loaded))
    monkeypatch.setattr(pipeline, "started", True)


def test_no_findings_is_accepted_with_both_model_versions(monkeypatch):
    """No findings is accepted with both model versions."""
    use_models(monkeypatch)

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.quality, result.findings) == ("accepted", "ok", [])
    assert result.model == "whisper-quran"
    assert result.modelVersion == "quran-muaalem v1 + whisper-quran v1"
    assert result.attemptId == ATTEMPT


def test_a_wrong_word_is_an_error_with_the_segment_of_that_word(monkeypatch):
    """A wrong word is an error with the segment of that word."""
    whisper = fake_model("whisper-quran", [make_finding(2, "ERR_MEM_SUBSTITUTION", 0.99, 0, 0)])
    muaalem = fake_model("quran-muaalem", [make_finding(2, "ERR_PRON_LETTER_SUB", 0.99, 0, 0)])
    use_models(monkeypatch, muaalem, whisper)

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert result.decision == "error"
    assert [(f.wordIndex, f.code, f.wordStartMs, f.wordEndMs) for f in result.findings] == [
        (2, "ERR_MEM_SUBSTITUTION", 520, 1240)
    ]


def test_the_level_decides_what_stops_the_child(monkeypatch):
    """The level decides what stops the child."""
    whisper = fake_model("whisper-quran", [make_finding(3, "ERR_TAJ_QALQALA_OMIT", 0.99, 0, 0)])
    use_models(monkeypatch, whisper_model=whisper)

    assert pipeline.analyze_recording(b"audio", 1, 1, "intermediate", ATTEMPT, TIMINGS).decision == "accepted"
    assert pipeline.analyze_recording(b"audio", 1, 1, "advanced", ATTEMPT, TIMINGS).decision == "error"


def test_a_muaalem_memorization_finding_is_only_logged(monkeypatch, caplog):
    """A muaalem memorization finding never changes the decision (OD-02); it goes to the log line."""
    use_models(monkeypatch, fake_model("quran-muaalem", [make_finding(3, "ERR_MEM_OMISSION", 0.99, 0, 0)]))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.findings) == ("accepted", [])
    entry = json.loads(caplog.records[0].getMessage())
    assert entry["muaalemFindings"] == [{"code": "ERR_MEM_OMISSION", "wordIndex": 3, "confidence": 0.99}]


def test_a_sure_muaalem_pronunciation_error_sends_the_ayah_to_the_teacher(monkeypatch):
    """whisper-quran accepts, muaalem is sure of a pronunciation error at intermediate: accepted, the
    finding marked for the teacher (policy v2)."""
    use_models(monkeypatch, fake_model("quran-muaalem", [make_finding(2, "ERR_PRON_LETTER_SUB", 0.99, 0, 0)]))

    result = pipeline.analyze_recording(b"audio", 1, 1, "intermediate", ATTEMPT, TIMINGS)

    assert result.decision == "accepted"
    assert [(f.wordIndex, f.code, f.wordStartMs, f.wordEndMs) for f in result.findings] == [
        (2, "ERR_PRON_LETTER_SUB", 520, 1240)
    ]
    assert result.findings[0].messageKey == "FEEDBACK_TEACHER_REVIEW"


def test_a_muaalem_letter_error_is_only_logged_at_beginner(monkeypatch):
    """A letter finding does not stop a beginner nor go to the teacher: the ayah stays accepted."""
    use_models(monkeypatch, fake_model("quran-muaalem", [make_finding(2, "ERR_PRON_LETTER_SUB", 0.99, 0, 0)]))

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.findings) == ("accepted", [])


def test_a_sure_haraka_is_a_beginner_s_mistake_on_its_word(monkeypatch):
    """Policy v4: a haraka at 0.98 or more makes the ayah an error, the word timed for the app."""
    use_models(monkeypatch, fake_model("quran-muaalem", [make_finding(2, "ERR_PRON_HARAKA", 0.99, 0, 0)]))

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert result.decision == "error"
    assert [(f.wordIndex, f.code, f.messageKey, f.wordStartMs) for f in result.findings] == [
        (2, "ERR_PRON_HARAKA", "FEEDBACK_CHECK_HARAKA", 520)
    ]


def test_a_gate_rejection_never_reaches_the_models(monkeypatch):
    """A gate rejection never reaches the models."""
    monkeypatch.setattr(pipeline, "check_quality", lambda samples: ("silent", {"speechSeconds": 0.0}, None))
    broken = fake_model("quran-muaalem", error=AssertionError("the models must not run"))
    use_models(monkeypatch, broken, broken)

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.quality, result.findings) == ("uncertain", "silent", [])


def test_the_gate_and_the_models_run_inside_the_lock(monkeypatch):
    """The gate and the models run inside the lock."""
    def gate(samples):
        """A gate that checks the lock is held."""
        assert pipeline.MODELS_LOCK.locked()
        return "ok", {}, "clip"

    def find_errors(samples, reference):
        """A model that checks the lock is held."""
        assert pipeline.MODELS_LOCK.locked()
        return []

    monkeypatch.setattr(pipeline, "check_quality", gate)
    model = SimpleNamespace(NAME="m", model_version=lambda: "v1", find_errors=find_errors, Runaway=Runaway)
    use_models(monkeypatch, model, model)

    pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)
    assert not pipeline.MODELS_LOCK.locked()


def test_unreadable_audio_raises_its_audio_error(monkeypatch):
    """Unreadable audio raises its audio error."""
    def broken_decode(audio_bytes):
        """Unreadable audio."""
        raise AudioError("DECODE_FAILED", "The file is not readable audio")

    monkeypatch.setattr(pipeline, "decode_audio", broken_decode)
    use_models(monkeypatch)

    with pytest.raises(AudioError):
        pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)


def test_a_whisper_runaway_is_uncertain_with_no_findings(monkeypatch):
    """A whisper runaway is uncertain with no findings."""
    muaalem = fake_model("quran-muaalem", [make_finding(1, "ERR_PRON_HARAKA", 0.9, 0, 0)])
    use_models(monkeypatch, muaalem, fake_model("whisper-quran", error=Runaway()))

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.quality, result.findings) == ("uncertain", "ok", [])


def test_a_whisper_crash_raises_model_failed(monkeypatch):
    """A whisper-quran crash raises model failed: it is the model that decides."""
    use_models(monkeypatch, whisper_model=fake_model("whisper-quran", error=RuntimeError("CUDA error")))

    with pytest.raises(pipeline.ModelFailed) as raised:
        pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)
    assert raised.value.model_name == "whisper-quran"


def test_a_muaalem_crash_is_logged_and_whisper_still_decides(monkeypatch, caplog):
    """A muaalem crash never fails the request (week 4 item 6): whisper-quran's decision is returned."""
    whisper = fake_model("whisper-quran", [make_finding(2, "ERR_MEM_SUBSTITUTION", 0.99, 0, 0)])
    use_models(monkeypatch, fake_model("quran-muaalem", error=RuntimeError("CUDA error")), whisper)

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.model) == ("error", "whisper-quran")
    entry = json.loads(caplog.records[-1].getMessage())
    assert entry["models"] == {"quran-muaalem": "error", "whisper-quran": "ok"}
    assert entry["muaalemFindings"] == []


def test_one_json_log_line_with_numbers_and_codes_only(monkeypatch, caplog):
    """One json log line with numbers and codes only."""
    whisper = fake_model("whisper-quran", [make_finding(4, "ERR_MEM_OMISSION", 0.3, 0, 0)])
    unsure = make_finding(4, "ERR_PRON_LETTER_SUB", 0.0, 0, 0)
    use_models(monkeypatch, fake_model("quran-muaalem", [unsure]), whisper)

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert len(caplog.records) == 1
    entry = json.loads(caplog.records[0].getMessage())
    assert entry["attemptId"] == ATTEMPT
    assert (entry["surah"], entry["ayah"], entry["level"]) == (1, 1, "beginner")
    assert (entry["quality"], entry["gate"]) == ("ok", {"snrDb": 30.0})
    assert entry["models"] == {"quran-muaalem": "ok", "whisper-quran": "ok"}
    assert set(entry["ms"]) == {"decode", "gate", "quran-muaalem", "whisper-quran", "total"}
    assert entry["decision"] == "uncertain"
    assert entry["findings"] == [{"code": "ERR_MEM_OMISSION", "wordIndex": 4, "confidence": 0.3}]
    assert entry["muaalemFindings"] == [{"code": "ERR_PRON_LETTER_SUB", "wordIndex": 4, "confidence": 0.0}]


def test_a_failed_request_is_logged_too(monkeypatch, caplog):
    """A failed request is logged too."""
    use_models(monkeypatch, whisper_model=fake_model("whisper-quran", error=RuntimeError("CUDA error")))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"), pytest.raises(pipeline.ModelFailed):
        pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    entry = json.loads(caplog.records[0].getMessage())
    assert entry["error"] == "MODEL_FAILED"
    assert entry["models"] == {"quran-muaalem": "ok", "whisper-quran": "error"}


def test_no_models_listed_before_they_are_loaded(monkeypatch):
    """No models listed before they are loaded."""
    monkeypatch.setattr(pipeline, "started", False)

    assert pipeline.model_versions() == []


def test_whisper_switched_off_is_uncertain_with_model_none_and_version_off(monkeypatch, caplog):
    """WHISPER_QURAN_ENABLED=false: the gate still runs, then every ayah goes to the teacher."""
    broken = fake_model("whisper-quran", error=AssertionError("a switched-off model must not run"))
    use_models(monkeypatch, whisper_model=broken, loaded=("quran-muaalem",))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.quality, result.findings) == ("uncertain", "ok", [])
    assert (result.model, result.modelVersion) == ("none", "off")
    assert json.loads(caplog.records[0].getMessage())["models"]["whisper-quran"] == "off"


def test_whisper_switched_off_still_rejects_a_silent_recording(monkeypatch):
    """A switched-off model never skips the gate: a silent recording is still recorded again."""
    monkeypatch.setattr(pipeline, "check_quality", lambda samples: ("silent", {"speechSeconds": 0.0}, None))
    use_models(monkeypatch, loaded=())

    result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.quality) == ("uncertain", "silent")


def test_muaalem_switched_off_leaves_whisper_deciding_alone(monkeypatch, caplog):
    """MUAALEM_ENABLED=false: whisper-quran decides as before, and its version alone is in the result."""
    broken = fake_model("quran-muaalem", error=AssertionError("a switched-off model must not run"))
    use_models(monkeypatch, broken, loaded=("whisper-quran",))

    with caplog.at_level(logging.INFO, logger="tibyan.ai"):
        result = pipeline.analyze_recording(b"audio", 1, 1, "beginner", ATTEMPT, TIMINGS)

    assert (result.decision, result.model) == ("accepted", "whisper-quran")
    assert result.modelVersion == "whisper-quran v1"
    assert json.loads(caplog.records[0].getMessage())["models"]["quran-muaalem"] == "off"


class LoadCounter:
    """A fake adapter that counts how often it is loaded."""

    def __init__(self, name):
        """A model with this name, not loaded yet."""
        self.NAME = name
        self.loads = 0

    def load_model(self):
        """Counts one load."""
        self.loads += 1

    def model_version(self):
        """A fixed version."""
        return "v1"


def test_a_switched_off_model_is_never_loaded_and_health_says_off(monkeypatch):
    """Only switched-on models are loaded at startup; /health lists the others as "off"."""
    muaalem, whisper, words = LoadCounter(MUAALEM), LoadCounter(WHISPER), LoadCounter("faster-whisper")
    monkeypatch.setattr(pipeline, "ADAPTERS", (muaalem, whisper, words))
    monkeypatch.setattr(pipeline, "loaded_models", set())
    monkeypatch.setattr(pipeline, "started", False)
    monkeypatch.setenv("MUAALEM_ENABLED", "false")
    monkeypatch.delenv("WHISPER_QURAN_ENABLED", raising=False)
    monkeypatch.setenv("ARABIC_WORDS_ENABLED", "False")

    pipeline.load_models()

    assert (muaalem.loads, whisper.loads, words.loads) == (0, 1, 0)
    assert pipeline.model_versions() == [
        {"name": "quran-muaalem", "version": "off"},
        {"name": "whisper-quran", "version": "v1"},
        {"name": "faster-whisper", "version": "off"},
    ]
