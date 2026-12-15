# Decision policy v1: turns findings into accepted / error / uncertain (CRS 5.4).
import os
from operator import attrgetter

from app.schemas import Finding

POLICY_VERSION = "v2"
DEFAULT_THRESHOLD = 0.95

CODES = {
    "ERR_MEM_OMISSION": ("memorization", "FEEDBACK_WORD_MISSED"),
    "ERR_MEM_SUBSTITUTION": ("memorization", "FEEDBACK_WORD_DIFFERENT"),
    "ERR_MEM_INSERTION": ("memorization", "FEEDBACK_WORD_DIFFERENT"),
    "ERR_PRON_LETTER_SUB": ("pronunciation", "FEEDBACK_LISTEN_AND_REPEAT_WORD"),
    "ERR_PRON_HARAKA": ("pronunciation", "FEEDBACK_CHECK_HARAKA"),
    "ERR_PRON_MADD_ASLI_SHORT": ("pronunciation", "FEEDBACK_LISTEN_AND_REPEAT_WORD"),
    "ERR_TAJ_MADD_SHORT": ("tajweed", "FEEDBACK_MADD_REMINDER"),
    "ERR_TAJ_GHONNA_OMIT": ("tajweed", "FEEDBACK_GHUNNA_REMINDER"),
    "ERR_TAJ_QALQALA_OMIT": ("tajweed", "FEEDBACK_QALQALA_REMINDER"),
    "ERR_TAJ_UNMAPPED": ("tajweed", "FEEDBACK_TEACHER_REVIEW"),
    "ERR_TECH_MODELS_DISAGREE": ("technical", "FEEDBACK_TEACHER_REVIEW"),
}

CATEGORY_ORDER = ["memorization", "pronunciation", "tajweed", "technical"]
ALWAYS_UNCERTAIN = {"ERR_TAJ_UNMAPPED", "ERR_TECH_MODELS_DISAGREE"}
NOT_YET_APPROVED = {"ERR_MEM_INSERTION", "ERR_PRON_MADD_ASLI_SHORT", "ERR_TAJ_GHONNA_OMIT", "ERR_TAJ_MADD_SHORT"}

# Policy v2 (2026-12-15, measured on the dev recordings): every level stops on the words.
# quran-muaalem's pronunciation findings were right about 1 time in 3, so they stop no level.
STOPS = {
    "beginner": {"memorization"},
    "intermediate": {"memorization"},
    "advanced": {"memorization"},
}
# The advanced level also stops on these quran-muaalem codes: a sure missing qalqala agreed with the
# teacher 94% of the time. Ghunna and madd were never right, so they are not here.
ADVANCED_STOPS = {"ERR_TAJ_QALQALA_OMIT"}
# At these levels a sure quran-muaalem pronunciation finding sends an accepted ayah to the teacher
TEACHER_CHECK_LEVELS = {"intermediate", "advanced"}
TEACHER_CHECK = "FEEDBACK_TEACHER_REVIEW"


def confidence_threshold():
    """The threshold from CONFIDENCE_THRESHOLD, read on every call."""
    return float(os.environ.get("CONFIDENCE_THRESHOLD", DEFAULT_THRESHOLD))


def make_finding(word_index, code, confidence, word_start_ms, word_end_ms):
    """A finding with the category and message that belong to the code."""
    category, message_key = CODES[code]
    return Finding(
        wordIndex=word_index,
        category=category,
        code=code,
        confidence=confidence,
        wordStartMs=word_start_ms,
        wordEndMs=word_end_ms,
        messageKey=message_key,
    )


def stops_child(finding, level, targeted_tajweed_codes=()):
    """True when this finding stops the child at this level."""
    if finding.code in NOT_YET_APPROVED:
        return False
    if finding.category in STOPS[level]:
        return True
    return level == "advanced" and (finding.code in ADVANCED_STOPS or finding.code in targeted_tajweed_codes)


def decide(findings, level, targeted_tajweed_codes=(), threshold=None):
    """(decision, findings) at this level; threshold None means CONFIDENCE_THRESHOLD."""
    if threshold is None:
        threshold = confidence_threshold()
    unsure = [f for f in findings if f.confidence < threshold or f.code in ALWAYS_UNCERTAIN]

    if unsure:
        teacher = [f.model_copy(update={"messageKey": "FEEDBACK_TEACHER_REVIEW"}) for f in findings]
        return "uncertain", teacher

    if any(stops_child(f, level, targeted_tajweed_codes) for f in findings):
        return "error", findings

    return "accepted", findings


def check_muaalem(decision, findings, muaalem_findings, level, threshold=None):
    """(decision, findings) once quran-muaalem's sure findings are added, for an accepted ayah only.

    A sure finding that stops the child at this level (a missing qalqala at advanced) makes it an
    error, shown on its word. Otherwise a sure pronunciation finding at intermediate or advanced keeps
    it accepted, with the finding marked for the teacher (FEEDBACK_TEACHER_REVIEW): the API sends the
    ayah to the teacher, and the child is not told about a finding that is so often wrong.
    """
    if threshold is None:
        threshold = confidence_threshold()
    if decision != "accepted":
        return decision, findings

    sure = [f for f in muaalem_findings if f.confidence >= threshold and f.code not in NOT_YET_APPROVED]
    # Only the advanced codes: words are whisper-quran's to judge (OD-02)
    stopping = [f for f in sure if level == "advanced" and f.code in ADVANCED_STOPS]
    if stopping:
        return "error", sorted(findings + stopping, key=attrgetter("wordIndex"))

    if level not in TEACHER_CHECK_LEVELS:
        return decision, findings
    checks = [f.model_copy(update={"messageKey": TEACHER_CHECK}) for f in sure if f.category == "pronunciation"]
    if not checks:
        return decision, findings
    return "accepted", sorted(findings + checks, key=attrgetter("wordIndex"))
