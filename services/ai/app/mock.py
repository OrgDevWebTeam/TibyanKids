# Fake but rule-following results for MOCK_MODE. Ayat: % 5 uncertain, % 3 error. Words: letters % 3 uncertain.
from app.adapters.arabic_words import letters_of
from app.policy import decide, make_finding
from app.reference import add_word_segments, get_word_timings
from app.schemas import AnalysisResult, Finding, ReferenceCheck, WordTiming

MOCK_MODEL = "mock"
MOCK_VERSION = "0.3"
MIN_AUDIO_BYTES = 1024


def _result(attempt_id, decision, quality="ok", findings=None, processing_ms=0):
    """One mock AnalysisResult."""
    return AnalysisResult(
        attemptId=attempt_id,
        model=MOCK_MODEL,
        modelVersion=MOCK_VERSION,
        decision=decision,
        quality=quality,
        findings=findings or [],
        processingMs=processing_ms,
    )


def mock_recitation(
    attempt_id, audio_size, surah, ayah, level="beginner", processing_ms=0, word_timings=None
):
    """The same result for the same input, decided by the real policy with real word segments."""
    if audio_size < MIN_AUDIO_BYTES:
        return _result(attempt_id, "uncertain", quality="too_short", processing_ms=processing_ms)

    if ayah % 5 == 0:
        findings = [make_finding(1, "ERR_MEM_OMISSION", 0.4, 0, 0)]
    elif ayah % 3 == 0:
        findings = [make_finding(1, "ERR_MEM_SUBSTITUTION", 0.92, 0, 0)]
    else:
        findings = []

    findings = add_word_segments(findings, word_timings or get_word_timings(surah, ayah))
    decision, findings = decide(findings, level)
    return _result(attempt_id, decision, findings=findings, processing_ms=processing_ms)


def mock_word(attempt_id, audio_size, expected_word, processing_ms=0):
    """The same result for the same input: uncertain when the letter count divides by 3, else accepted."""
    if audio_size < MIN_AUDIO_BYTES:
        return _result(attempt_id, "uncertain", quality="too_short", processing_ms=processing_ms)
    letters = "".join(letters_of(expected_word))
    if len(letters) % 3 != 0:
        return _result(attempt_id, "accepted", processing_ms=processing_ms)
    finding = mock_finding("ERR_PRON_LETTER_SUB", "pronunciation", "FEEDBACK_LISTEN_AND_REPEAT_WORD")
    finding.letterIndexes = [1]
    return _result(attempt_id, "uncertain", findings=[finding], processing_ms=processing_ms)


def mock_sentence(attempt_id, audio_size, expected_sentence, processing_ms=0):
    """The same result for the same input: uncertain when the word count divides by 3, else accepted."""
    if audio_size < MIN_AUDIO_BYTES:
        return _result(attempt_id, "uncertain", quality="too_short", processing_ms=processing_ms)
    if len(expected_sentence.split()) % 3 != 0:
        return _result(attempt_id, "accepted", processing_ms=processing_ms)
    finding = mock_finding("ERR_MEM_SUBSTITUTION", "memorization", "FEEDBACK_WORD_DIFFERENT")
    return _result(attempt_id, "uncertain", findings=[finding], processing_ms=processing_ms)


def mock_finding(code, category, message_key):
    """The first word (or its first letter) not heard as written."""
    return Finding(
        wordIndex=1,
        category=category,
        code=code,
        confidence=0.5,
        wordStartMs=0,
        wordEndMs=0,
        messageKey=message_key,
    )


def mock_reference(reference_ayah):
    """A passed check whose words take one second each."""
    words = []
    for word in reference_ayah["words"]:
        start_ms = (word["position"] - 1) * 1000
        words.append(WordTiming(position=word["position"], startMs=start_ms, endMs=start_ms + 1000))
    return ReferenceCheck(durationMs=len(words) * 1000, words=words)
