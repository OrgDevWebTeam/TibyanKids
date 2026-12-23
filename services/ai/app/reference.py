# The Quran text and the 25 prototype ayat's word timings (packages/contracts/data or REFERENCE_DATA_DIR).
import json
import os
from pathlib import Path

TEXT_FILE_NAME = "reference_quran_text.json"
TIMINGS_FILE_NAME = "reference_word_timings.json"
QURAN_FILE_NAME = "quran_text.json"

ayat = {}
timings = {}
quran = {}


def data_dir():
    """REFERENCE_DATA_DIR, or the repository's packages/contracts/data when it is not set."""
    configured = os.environ.get("REFERENCE_DATA_DIR")
    if configured:
        return Path(configured)
    parents = Path(__file__).resolve().parents
    if len(parents) < 4:
        raise RuntimeError("Set REFERENCE_DATA_DIR to the folder that holds reference_quran_text.json")
    return parents[3] / "packages" / "contracts" / "data"


def load_ayat():
    """Reads the reference text into `ayat`."""
    with open(data_dir() / TEXT_FILE_NAME, encoding="utf-8") as f:
        surahs = json.load(f)
    for surah in surahs:
        for ayah in surah["ayahs"]:
            ayat[(surah["surah_id"], ayah["ayah_id"])] = ayah


def load_quran():
    """Reads the whole Quran's text into `quran`; nothing when the folder does not have it."""
    path = data_dir() / QURAN_FILE_NAME
    if not path.exists():
        return
    with open(path, encoding="utf-8") as f:
        surahs = json.load(f)["surahs"]
    for surah in surahs:
        for ayah in surah["ayahs"]:
            quran[(surah["surah_id"], ayah["ayah_id"])] = ayah


def load_timings():
    """Reads the word timings into `timings`."""
    with open(data_dir() / TIMINGS_FILE_NAME, encoding="utf-8") as f:
        entries = json.load(f)
    for entry in entries:
        words = {word["position"]: (word["start_ms"], word["end_ms"]) for word in entry["words"]}
        timings[(entry["surah_id"], entry["ayah_id"])] = words


def get_ayah(surah, ayah):
    """{"text_uthmani", "words": [{"position", "text", "text_imlaei"}]}: a prototype or Quran ayah."""
    if not ayat:
        load_ayat()
    if (surah, ayah) in ayat:
        return ayat[(surah, ayah)]
    if not quran:
        load_quran()
    return quran.get((surah, ayah))


def has_timings(surah, ayah):
    """True for an ayah whose word timings come with the service (the 25 prototype ayat)."""
    if not timings:
        load_timings()
    return (surah, ayah) in timings


def parse_word_timings(text, reference_ayah):
    """{word position: (start_ms, end_ms)} from the API's JSON; ValueError unless every word has one."""
    try:
        entries = json.loads(text)
        found = {entry["position"]: (int(entry["startMs"]), int(entry["endMs"])) for entry in entries}
    except (json.JSONDecodeError, TypeError, KeyError) as error:
        raise ValueError("wordTimings: not a list of {position, startMs, endMs}") from error
    positions = sorted(word["position"] for word in reference_ayah["words"])
    if sorted(found) != positions:
        raise ValueError("wordTimings: one timing is needed for every word of the ayah")
    return found


def get_word_timings(surah, ayah):
    """{word position: (start_ms, end_ms)}; raises if the ayah has no timings (broken data)."""
    if not timings:
        load_timings()
    words = timings.get((surah, ayah))
    if words is None:
        raise ValueError(f"No word timings for {surah}:{ayah} in {TIMINGS_FILE_NAME}")
    return words


def add_word_segments(findings, word_timings):
    """The findings with wordStartMs and wordEndMs of their word; raises if a word has no timing."""
    with_segments = []
    for finding in findings:
        if finding.wordIndex not in word_timings:
            raise ValueError(f"No timing for word {finding.wordIndex} in {TIMINGS_FILE_NAME}")
        start_ms, end_ms = word_timings[finding.wordIndex]
        with_segments.append(finding.model_copy(update={"wordStartMs": start_ms, "wordEndMs": end_ms}))
    return with_segments
