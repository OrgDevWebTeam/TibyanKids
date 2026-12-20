# The decision rules (app/policy.py).
import pytest

from app.policy import CODES, DEFAULT_THRESHOLD, HARAKA_STOP, check_muaalem, decide, make_finding

SURE = 0.95
UNSURE = 0.40


def finding(code, confidence=SURE, word=1):
    """A finding of this code."""
    return make_finding(word, code, confidence, 0, 600)


@pytest.fixture(autouse=True)
def default_threshold(monkeypatch):
    """CONFIDENCE_THRESHOLD not set."""
    monkeypatch.delenv("CONFIDENCE_THRESHOLD", raising=False)


@pytest.mark.parametrize("code", list(CODES))
def test_make_finding_takes_category_and_message_from_the_code(code):
    """Make finding takes category and message from the code."""
    category, message_key = CODES[code]
    made = finding(code)
    assert made.category == category
    assert made.messageKey == message_key


def test_no_findings_is_accepted():
    """No findings is accepted."""
    assert decide([], "beginner") == ("accepted", [])


def test_a_finding_below_the_threshold_makes_the_ayah_uncertain():
    """A finding below the threshold makes the ayah uncertain."""
    decision, _ = decide([finding("ERR_MEM_OMISSION", UNSURE)], "beginner")
    assert decision == "uncertain"


def test_a_finding_exactly_at_the_threshold_is_trusted():
    """A finding exactly at the threshold is trusted."""
    decision, _ = decide([finding("ERR_MEM_OMISSION", DEFAULT_THRESHOLD)], "beginner")
    assert decision == "error"


def test_uncertain_gives_every_finding_the_teacher_message():
    """Uncertain gives every finding the teacher message."""
    findings = [finding("ERR_MEM_OMISSION", UNSURE, word=1), finding("ERR_MEM_SUBSTITUTION", SURE, word=2)]
    decision, result = decide(findings, "beginner")
    assert decision == "uncertain"
    assert [f.messageKey for f in result] == ["FEEDBACK_TEACHER_REVIEW"] * 2
    assert [(f.wordIndex, f.code) for f in result] == [(1, "ERR_MEM_OMISSION"), (2, "ERR_MEM_SUBSTITUTION")]


@pytest.mark.parametrize("code", ["ERR_TAJ_UNMAPPED", "ERR_TECH_MODELS_DISAGREE"])
@pytest.mark.parametrize("level", ["beginner", "intermediate", "advanced"])
def test_some_codes_always_go_to_the_teacher(code, level):
    """Some codes always go to the teacher."""
    decision, _ = decide([finding(code, SURE)], level)
    assert decision == "uncertain"


@pytest.mark.parametrize(
    "code, level, expected",
    [
        ("ERR_MEM_OMISSION", "beginner", "error"),
        ("ERR_MEM_SUBSTITUTION", "beginner", "error"),
        ("ERR_PRON_LETTER_SUB", "beginner", "accepted"),
        ("ERR_PRON_HARAKA", "beginner", "accepted"),
        ("ERR_TAJ_MADD_SHORT", "beginner", "accepted"),
        ("ERR_MEM_OMISSION", "intermediate", "error"),
        ("ERR_PRON_LETTER_SUB", "intermediate", "accepted"),
        ("ERR_PRON_HARAKA", "intermediate", "accepted"),
        ("ERR_TAJ_MADD_SHORT", "intermediate", "accepted"),
        ("ERR_TAJ_QALQALA_OMIT", "intermediate", "accepted"),
        ("ERR_MEM_OMISSION", "advanced", "error"),
        ("ERR_PRON_HARAKA", "advanced", "accepted"),
        ("ERR_TAJ_QALQALA_OMIT", "advanced", "error"),
        ("ERR_TAJ_MADD_SHORT", "advanced", "accepted"),
    ],
)
def test_what_stops_each_level(code, level, expected):
    """What stops each level."""
    decision, _ = decide([finding(code)], level)
    assert decision == expected


def test_advanced_stops_on_a_tajweed_rule_targeted_in_the_lesson():
    """Advanced stops on a tajweed rule targeted in the lesson."""
    targeted = ("ERR_TAJ_QALQALA_OMIT",)
    assert decide([finding("ERR_TAJ_QALQALA_OMIT")], "advanced", targeted)[0] == "error"
    assert decide([finding("ERR_TAJ_UNMAPPED")], "advanced", targeted)[0] == "uncertain"


def test_targeted_tajweed_rules_do_not_stop_lower_levels():
    """Targeted tajweed rules do not stop lower levels."""
    targeted = ("ERR_TAJ_QALQALA_OMIT",)
    assert decide([finding("ERR_TAJ_QALQALA_OMIT")], "intermediate", targeted)[0] == "accepted"


@pytest.mark.parametrize("code", ["ERR_MEM_INSERTION", "ERR_PRON_MADD_ASLI_SHORT", "ERR_TAJ_MADD_SHORT"])
def test_proposed_codes_and_madd_never_stop_a_child(code):
    """Proposed codes, and a short madd (a hint only), never stop a child."""
    assert decide([finding(code)], "advanced", (code,))[0] == "accepted"


def test_accepted_keeps_findings_as_notes_with_their_own_message():
    """Accepted keeps findings as notes with their own message."""
    decision, result = decide([finding("ERR_TAJ_MADD_SHORT")], "beginner")
    assert decision == "accepted"
    assert [f.messageKey for f in result] == ["FEEDBACK_MADD_REMINDER"]


def test_the_threshold_comes_from_the_setting(monkeypatch):
    """The threshold comes from the setting."""
    monkeypatch.setenv("CONFIDENCE_THRESHOLD", "0.30")
    assert decide([finding("ERR_MEM_OMISSION", UNSURE)], "beginner")[0] == "error"
    monkeypatch.setenv("CONFIDENCE_THRESHOLD", "0.99")
    assert decide([finding("ERR_MEM_OMISSION", SURE)], "beginner")[0] == "uncertain"


def test_a_sure_muaalem_pronunciation_finding_keeps_the_ayah_accepted_for_the_teacher():
    """Intermediate and advanced: accepted, the finding marked for the teacher, in word order."""
    whisper = [finding("ERR_MEM_INSERTION", word=3)]
    muaalem = [finding("ERR_PRON_LETTER_SUB", word=2)]
    for level in ["intermediate", "advanced"]:
        decision, findings = check_muaalem("accepted", whisper, muaalem, level)
        assert decision == "accepted"
        assert [(f.wordIndex, f.code, f.messageKey) for f in findings] == [
            (2, "ERR_PRON_LETTER_SUB", "FEEDBACK_TEACHER_REVIEW"),
            (3, "ERR_MEM_INSERTION", "FEEDBACK_WORD_DIFFERENT"),
        ]


def test_muaalem_letters_do_not_matter_at_beginner():
    """A beginner is checked on the words; a letter finding changes nothing."""
    muaalem = [finding("ERR_PRON_LETTER_SUB")]
    assert check_muaalem("accepted", [], muaalem, "beginner") == ("accepted", [])


def test_a_sure_haraka_is_a_mistake_at_every_level():
    """Policy v4: a haraka at HARAKA_STOP or more makes an accepted ayah an error, beginner too."""
    muaalem = [finding("ERR_PRON_HARAKA", HARAKA_STOP, word=2), finding("ERR_PRON_HARAKA", 0.97, word=4)]
    for level in ["beginner", "intermediate", "advanced"]:
        decision, findings = check_muaalem("accepted", [], muaalem, level)
        assert decision == "error"
        assert [(f.wordIndex, f.messageKey) for f in findings] == [(2, "FEEDBACK_CHECK_HARAKA")]


def test_a_haraka_under_the_bar_changes_nothing():
    """A haraka at 0.97 is neither a mistake nor a teacher check."""
    muaalem = [finding("ERR_PRON_HARAKA", 0.97, word=2)]
    for level in ["beginner", "intermediate", "advanced"]:
        assert check_muaalem("accepted", [], muaalem, level) == ("accepted", [])


def test_a_sure_haraka_is_added_to_an_unsure_or_wrong_try():
    """The try keeps its decision; the haraka's word is shown with the words' findings, in order."""
    whisper = [finding("ERR_MEM_SUBSTITUTION", 0.8, word=3)]
    muaalem = [finding("ERR_PRON_HARAKA", 0.99, word=1), finding("ERR_PRON_LETTER_SUB", 0.99, word=2)]
    for decision in ["uncertain", "error"]:
        kept, findings = check_muaalem(decision, whisper, muaalem, "beginner")
        assert kept == decision
        expected = [(1, "ERR_PRON_HARAKA"), (3, "ERR_MEM_SUBSTITUTION")]
        assert [(f.wordIndex, f.code) for f in findings] == expected


def test_a_sure_missing_qalqala_stops_the_advanced_level_only():
    """Advanced: an error on its word with the qalqala reminder; lower levels: nothing."""
    muaalem = [finding("ERR_TAJ_QALQALA_OMIT", word=4)]
    decision, findings = check_muaalem("accepted", [], muaalem, "advanced")
    assert decision == "error"
    assert [(f.wordIndex, f.messageKey) for f in findings] == [(4, "FEEDBACK_QALQALA_REMINDER")]
    for level in ["beginner", "intermediate"]:
        assert check_muaalem("accepted", [], muaalem, level) == ("accepted", [])


def test_a_missing_qalqala_comes_before_a_pronunciation_finding():
    """Advanced with both: the child practises the qalqala; nothing goes to the teacher."""
    muaalem = [finding("ERR_PRON_HARAKA", word=1), finding("ERR_TAJ_QALQALA_OMIT", word=4)]
    decision, findings = check_muaalem("accepted", [], muaalem, "advanced")
    assert decision == "error"
    assert [f.code for f in findings] == ["ERR_TAJ_QALQALA_OMIT"]


def test_an_unsure_muaalem_finding_changes_nothing():
    """A muaalem finding below the threshold changes nothing."""
    muaalem = [finding("ERR_PRON_HARAKA", UNSURE), finding("ERR_TAJ_QALQALA_OMIT", UNSURE)]
    assert check_muaalem("accepted", [], muaalem, "advanced") == ("accepted", [])


def test_unapproved_muaalem_codes_change_nothing():
    """A natural madd that changes the word waits for the religious reviewer."""
    assert check_muaalem("accepted", [], [finding("ERR_PRON_MADD_ASLI_SHORT")], "advanced") == ("accepted", [])


def test_a_missing_ghunna_stops_the_advanced_level_from_0_7():
    """Advanced: an error on its word with the ghunna reminder, from 0.7; lower levels: nothing."""
    muaalem = [finding("ERR_TAJ_GHONNA_OMIT", 0.7, word=2)]
    decision, findings = check_muaalem("accepted", [], muaalem, "advanced")
    assert decision == "error"
    assert [(f.wordIndex, f.messageKey) for f in findings] == [(2, "FEEDBACK_GHUNNA_REMINDER")]
    for level in ["beginner", "intermediate"]:
        assert check_muaalem("accepted", [], muaalem, level) == ("accepted", [])
    unsure = [finding("ERR_TAJ_GHONNA_OMIT", 0.69, word=2)]
    assert check_muaalem("accepted", [], unsure, "advanced") == ("accepted", [])


def test_a_short_madd_is_a_hint_on_an_accepted_ayah_at_advanced_only():
    """The ayah stays accepted; the madd's word comes with its reminder. Never a stop."""
    muaalem = [finding("ERR_TAJ_MADD_SHORT", word=3)]
    decision, findings = check_muaalem("accepted", [], muaalem, "advanced")
    assert decision == "accepted"
    assert [(f.wordIndex, f.messageKey) for f in findings] == [(3, "FEEDBACK_MADD_REMINDER")]
    for level in ["beginner", "intermediate"]:
        assert check_muaalem("accepted", [], muaalem, level) == ("accepted", [])
    assert check_muaalem("accepted", [], [finding("ERR_TAJ_MADD_SHORT", UNSURE)], "advanced") == ("accepted", [])
    # Whisper's own words never stop on it either
    assert decide([finding("ERR_TAJ_MADD_SHORT")], "advanced", ["ERR_TAJ_MADD_SHORT"])[0] == "accepted"


@pytest.mark.parametrize("decision", ["error", "uncertain"])
def test_muaalem_never_changes_an_error_or_an_uncertain_ayah(decision):
    """Only whisper-quran's accepted is checked again."""
    whisper = [finding("ERR_MEM_OMISSION")]
    muaalem = [finding("ERR_PRON_HARAKA"), finding("ERR_TAJ_QALQALA_OMIT")]
    assert check_muaalem(decision, whisper, muaalem, "advanced") == (decision, whisper)
