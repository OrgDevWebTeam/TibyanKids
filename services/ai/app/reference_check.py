# The check of a reference recitation the content admin uploads: the ayah's words, then their timings.
from app.adapters import muaalem, whisper_quran
from app.alignment import word_frames, word_timings
from app.audio import MAX_SPEECH_SECONDS, SAMPLE_RATE, decode_audio
from app.schemas import ReferenceCheck, WordTiming


def check_reference(audio_bytes, reference_ayah):
    """A ReferenceCheck: the word timings, or the problem; raises AudioError for unreadable audio."""
    samples = decode_audio(audio_bytes)
    total_ms = round(len(samples) / (SAMPLE_RATE / 1000))
    if total_ms > MAX_SPEECH_SECONDS * 1000:
        return ReferenceCheck(problem="TOO_LONG", durationMs=total_ms)

    words = [word["text_imlaei"] for word in reference_ayah["words"]]
    try:
        findings = whisper_quran.find_errors(samples, words)
    except whisper_quran.Runaway:
        return ReferenceCheck(problem="NOT_UNDERSTOOD", durationMs=total_ms)
    if findings:
        differ = sorted({finding.wordIndex for finding in findings})
        return ReferenceCheck(problem="WORDS_DIFFER", durationMs=total_ms, wordsDiffer=differ)

    try:
        spans, frame_ms = word_frames(muaalem.load_model(), samples, reference_ayah["text_uthmani"])
    except ValueError:
        return ReferenceCheck(problem="ALIGN_FAILED", durationMs=total_ms)
    times = word_timings(spans, frame_ms, total_ms)
    timed = []
    for word, (start_ms, end_ms) in zip(reference_ayah["words"], times):
        timed.append(WordTiming(position=word["position"], startMs=start_ms, endMs=end_ms))
    return ReferenceCheck(durationMs=total_ms, words=timed)
