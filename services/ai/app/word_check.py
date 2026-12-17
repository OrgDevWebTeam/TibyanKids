# The real Arabic word and sentence check (FR-ARB-002): decode, gate, Whisper large-v3, exact letters.
import json
import logging
import time

from app import pipeline
from app.adapters import arabic_words
from app.audio import AudioError, check_quality, decode_audio
from app.schemas import AnalysisResult, Finding

log = logging.getLogger("tibyan.ai")
FINDING_KINDS = {
    "ERR_MEM_SUBSTITUTION": ("memorization", "FEEDBACK_WORD_DIFFERENT"),
    "ERR_MEM_OMISSION": ("memorization", "FEEDBACK_WORD_MISSED"),
    "ERR_PRON_LETTER_SUB": ("pronunciation", "FEEDBACK_LISTEN_AND_REPEAT_WORD"),
}


def check_reading(audio_bytes, expected_text, attempt_id):
    """One AnalysisResult for one read word or sentence; raises AudioError or ModelFailed; logs one line."""
    started = time.perf_counter()
    stage = "arabic-sentence" if " " in expected_text else "arabic-word"
    log_entry = {"attemptId": attempt_id, "stage": stage, "ms": {}, "models": {}}
    try:
        quality, decision, findings = judge_reading(audio_bytes, expected_text, log_entry)
    except AudioError as error:
        log_entry["error"] = error.code
        raise
    except pipeline.ModelFailed:
        log_entry["error"] = "MODEL_FAILED"
        raise
    finally:
        log_entry["ms"]["total"] = int((time.perf_counter() - started) * 1000)
        log.info(json.dumps(log_entry))

    model, version = "none", pipeline.OFF
    if arabic_words.NAME in pipeline.loaded_models:
        model, version = arabic_words.NAME, arabic_words.model_version()
    return AnalysisResult(
        attemptId=attempt_id,
        model=model,
        modelVersion=version,
        decision=decision,
        quality=quality,
        findings=findings,
        processingMs=int((time.perf_counter() - started) * 1000),
    )


def judge_reading(audio_bytes, expected_text, log_entry):
    """(quality, decision, findings): accepted for exactly the letters, else uncertain with what differs."""
    stage_started = time.perf_counter()
    samples = decode_audio(audio_bytes)
    log_entry["ms"]["decode"] = int((time.perf_counter() - stage_started) * 1000)

    with pipeline.MODELS_LOCK:
        stage_started = time.perf_counter()
        quality, report, clip = check_quality(samples)
        log_entry["ms"]["gate"] = int((time.perf_counter() - stage_started) * 1000)
        log_entry["quality"] = quality
        log_entry["gate"] = report
        if quality == "ok" and arabic_words.NAME not in pipeline.loaded_models:
            log_entry["models"][arabic_words.NAME] = pipeline.OFF
        if quality != "ok" or arabic_words.NAME not in pipeline.loaded_models:
            log_entry["decision"] = "uncertain"
            return quality, "uncertain", []
        heard, probability = hear(clip, log_entry, expected_text)

    matched = arabic_words.is_the_word(heard, expected_text)
    log_entry["wordsHeard"] = len(arabic_words.letters_of(heard))
    log_entry["decision"] = "accepted" if matched else "uncertain"
    if matched:
        return "ok", "accepted", []
    findings = [
        Finding(
            category=FINDING_KINDS[found["code"]][0],
            confidence=probability,
            wordStartMs=0,
            wordEndMs=0,
            messageKey=FINDING_KINDS[found["code"]][1],
            **found,
        )
        for found in arabic_words.mismatches(heard, expected_text)
    ]
    log_entry["findings"] = [
        {"wordIndex": f.wordIndex, "code": f.code, "letters": f.letterIndexes} for f in findings
    ]
    return "ok", "uncertain", findings


def hear(clip, log_entry, expected_text):
    """Whisper large-v3's (text, probability); the text itself is never logged or returned (AP-11)."""
    max_new_tokens = arabic_words.MAX_NEW_TOKENS
    if " " in expected_text:
        max_new_tokens = arabic_words.SENTENCE_MAX_NEW_TOKENS
    stage_started = time.perf_counter()
    try:
        heard, probability = arabic_words.transcribe(clip, max_new_tokens)
    except Exception as error:
        log_entry["models"][arabic_words.NAME] = "error"
        raise pipeline.ModelFailed(arabic_words.NAME) from error
    log_entry["ms"][arabic_words.NAME] = int((time.perf_counter() - stage_started) * 1000)
    log_entry["models"][arabic_words.NAME] = "ok"
    return heard, probability
