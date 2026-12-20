# Decision policy v1: turns findings into accepted / error / uncertain (CRS 5.4).
import os
from operator import attrgetter

from app.schemas import Finding

POLICY_VERSION = "v4"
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
NOT_YET_APPROVED = {"ERR_MEM_INSERTION", "ERR_PRON_MADD_ASLI_SHORT"}

# Policy v2 (2026-12-15, measured on the dev recordings): every level stops on the words.
# quran-muaalem's pronunciation findings were right about 1 time in 3, so they stop no level.
STOPS = {
    "beginner": {"memorization"},
    "intermediate": {"memorization"},
    "advanced": {"memorization"},
}
# The advanced level also stops on these quran-muaalem codes: a sure missing qalqala agreed with the
# teacher 94% of the time.
ADVANCED_STOPS = {"ERR_TAJ_QALQALA_OMIT"}
# A missing ghunna stops the advanced level from this confidence (the product owner's choice,
# 2026-12-20): on the dev recordings it agreed with the teacher on 12 of 17 words, caught 12 of her
# 21, and flagged 2 of the 74 correct readings.
GHUNNA = "ERR_TAJ_GHONNA_OMIT"
GHUNNA_STOP = 0.7
# A sure short madd is only a hint on an accepted ayah at the advanced level, never a stop (the
# product owner's choice, 2026-12-20): the teacher agreed with none of its 12 dev flags.
MADD = "ERR_TAJ_MADD_SHORT"
# At these levels a sure quran-muaalem pronunciation finding sends an accepted ayah to the teacher
TEACHER_CHECK_LEVELS = {"intermediate", "advanced"}
TEACHER_CHECK = "FEEDBACK_TEACHER_REVIEW"
# Policy v4 (2026-12-17): a haraka finding this sure is a mistake at every level, beginner included,
# and is shown on its word also when the try is unsure or wrong for its words.
HARAKA_STOP = 0.98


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
    if finding.code in NOT_YET_APPROVED or finding.code == MADD:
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
    """(decision, findings) once quran-muaalem's sure findings are added.

    A haraka at HARAKA_STOP or more, at every level, is shown on its word: it makes an accepted ayah
    an error, and is added to an unsure or wrong one. On an accepted ayah a sure missing qalqala, or
    a missing ghunna at GHUNNA_STOP or more, stops the advanced level too. Otherwise the ayah stays
    accepted, with any other sure pronunciation finding at intermediate or advanced marked for the
    teacher (FEEDBACK_TEACHER_REVIEW), and at advanced a sure short madd as a hint for the child.
    """
    if threshold is None:
        threshold = confidence_threshold()
    harakat = [f for f in muaalem_findings if f.code == "ERR_PRON_HARAKA" and f.confidence >= HARAKA_STOP]
    if decision != "accepted":
        return decision, sorted(findings + harakat, key=attrgetter("wordIndex"))

    sure = [f for f in muaalem_findings if f.confidence >= threshold and f.code not in NOT_YET_APPROVED]
    # Only the advanced codes: words are whisper-quran's to judge (OD-02)
    ghunna = [f for f in muaalem_findings if f.code == GHUNNA and f.confidence >= GHUNNA_STOP]
    stopping = harakat
    if level == "advanced":
        stopping = harakat + [f for f in sure if f.code in ADVANCED_STOPS] + ghunna
    if stopping:
        return "error", sorted(findings + stopping, key=attrgetter("wordIndex"))

    others = []
    if level in TEACHER_CHECK_LEVELS:
        others = [f for f in sure if f.category == "pronunciation" and f.code != "ERR_PRON_HARAKA"]
    checks = [f.model_copy(update={"messageKey": TEACHER_CHECK}) for f in others]
    hints = [f for f in sure if level == "advanced" and f.code == MADD]
    if not checks and not hints:
        return decision, findings
    return "accepted", sorted(findings + checks + hints, key=attrgetter("wordIndex"))
