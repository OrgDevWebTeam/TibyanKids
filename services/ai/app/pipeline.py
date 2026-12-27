# The real check of one recorded ayah: decode, gate, both models, word segments, the decision (OD-02, AI-05).
import json
import logging
import os
import threading
import time

from app.adapters import arabic_words, muaalem, whisper_quran
from app.audio import AudioError, check_quality, decode_audio
from app.policy import check_muaalem, decide
from app.reference import add_word_segments, get_ayah
from app.schemas import AnalysisResult

log = logging.getLogger("tibyan.ai")

MODELS_LOCK = threading.Lock()
SWITCHES = {
    muaalem.NAME: "MUAALEM_ENABLED",
    whisper_quran.NAME: "WHISPER_QURAN_ENABLED",
    arabic_words.NAME: "ARABIC_WORDS_ENABLED",
}
ADAPTERS = (muaalem, whisper_quran, arabic_words)
OFF = "off"

loaded_models = set()
started = False


class ModelFailed(Exception):
    """A model raised an unexpected error; the API's fallback marks the ayah uncertain."""

    def __init__(self, model_name):
        """Keeps the name of the model that failed."""
        super().__init__(f"{model_name} failed")
        self.model_name = model_name


def is_switched_on(name):
    """The model's kill switch (its *_ENABLED setting), on unless set to "false"."""
    return os.environ.get(SWITCHES[name], "true").lower() != "false"


def load_models():
    """Loads each switched-on model once, when the service starts with MOCK_MODE=false."""
    global started
    loaded_models.clear()
    for adapter in ADAPTERS:
        if is_switched_on(adapter.NAME):
            adapter.load_model()
            loaded_models.add(adapter.NAME)
    started = True


def model_versions():
    """[{"name", "version"}] for /health: "off" for a switched-off model; empty before load_models()."""
    if not started:
        return []
    versions = []
    for adapter in ADAPTERS:
        version = adapter.model_version() if adapter.NAME in loaded_models else OFF
        versions.append({"name": adapter.NAME, "version": version})
    return versions


def analyze_recording(audio_bytes, surah, ayah, level, attempt_id, word_timings):
    """One AnalysisResult for an ayah and its word timings; raises AudioError or ModelFailed; logs a line."""
    started = time.perf_counter()
    log_entry = {"attemptId": attempt_id, "surah": surah, "ayah": ayah, "level": level}
    log_entry.update({"ms": {}, "models": {}})
    try:
        reference_ayah = get_ayah(surah, ayah)
        quality, decision, findings = check_recording(
            audio_bytes, reference_ayah, word_timings, level, log_entry
        )
    except AudioError as error:
        log_entry["error"] = error.code
        raise
    except ModelFailed:
        log_entry["error"] = "MODEL_FAILED"
        raise
    finally:
        log_entry["ms"]["total"] = int((time.perf_counter() - started) * 1000)
        log.info(json.dumps(log_entry))

    model, version = "none", OFF
    if whisper_quran.NAME in loaded_models:
        model = whisper_quran.NAME
        on = [adapter for adapter in (muaalem, whisper_quran) if adapter.NAME in loaded_models]
        version = " + ".join(f"{adapter.NAME} {adapter.model_version()}" for adapter in on)
    return AnalysisResult(
        attemptId=attempt_id,
        model=model,
        modelVersion=version,
        decision=decision,
        quality=quality,
        findings=findings,
        processingMs=int((time.perf_counter() - started) * 1000),
    )


def logged_findings(findings):
    """Code, word and confidence of each finding, for the log line."""
    return [
        {"code": finding.code, "wordIndex": finding.wordIndex, "confidence": finding.confidence}
        for finding in findings
    ]


def check_recording(audio_bytes, reference_ayah, timings, level, log_entry):
    """(quality, decision, findings) for one recording of the ayah; logs numbers and codes only."""
    stage_started = time.perf_counter()
    samples = decode_audio(audio_bytes)
    log_entry["ms"]["decode"] = int((time.perf_counter() - stage_started) * 1000)

    with MODELS_LOCK:
        stage_started = time.perf_counter()
        quality, report, clip = check_quality(samples)
        log_entry["ms"]["gate"] = int((time.perf_counter() - stage_started) * 1000)
        log_entry["quality"] = quality
        log_entry["gate"] = report
        if quality != "ok":
            log_entry["decision"] = "uncertain"
            return quality, "uncertain", []

        muaalem_findings = run_muaalem(clip, reference_ayah["text_uthmani"], log_entry)

        whisper_findings = run_whisper(clip, reference_ayah["words"], log_entry)
        if whisper_findings is None:
            log_entry["decision"] = "uncertain"
            return "ok", "uncertain", []

    decision, findings = decide(add_word_segments(whisper_findings, timings), level)
    muaalem_timed = add_word_segments(muaalem_findings, timings)
    decision, findings = check_muaalem(decision, findings, muaalem_timed, level)

    log_entry["decision"] = decision
    log_entry["findings"] = logged_findings(findings)
    log_entry["muaalemFindings"] = logged_findings(muaalem_findings)
    return quality, decision, findings


def run_whisper(clip, reference_words, log_entry):
    """whisper-quran's findings, or None when it is off or its text ran away; raises ModelFailed."""
    if whisper_quran.NAME not in loaded_models:
        log_entry["models"][whisper_quran.NAME] = OFF
        return None
    stage_started = time.perf_counter()
    words = [word["text_imlaei"] for word in reference_words]
    try:
        findings = whisper_quran.find_errors(clip, words)
    except whisper_quran.Runaway:
        log_entry["models"][whisper_quran.NAME] = "runaway"
        return None
    except Exception as error:
        log_entry["models"][whisper_quran.NAME] = "error"
        raise ModelFailed(whisper_quran.NAME) from error
    log_entry["ms"][whisper_quran.NAME] = int((time.perf_counter() - stage_started) * 1000)
    log_entry["models"][whisper_quran.NAME] = "ok"
    return findings


def run_muaalem(clip, text_uthmani, log_entry):
    """muaalem's findings for the log (OD-02); none when it is off or crashes, which never fails a request."""
    if muaalem.NAME not in loaded_models:
        log_entry["models"][muaalem.NAME] = OFF
        return []
    stage_started = time.perf_counter()
    try:
        findings = muaalem.find_errors(clip, text_uthmani)
    except Exception:
        log.exception("quran-muaalem failed; whisper-quran still decides")
        log_entry["models"][muaalem.NAME] = "error"
        return []
    log_entry["ms"][muaalem.NAME] = int((time.perf_counter() - stage_started) * 1000)
    log_entry["models"][muaalem.NAME] = "ok"
    return findings
