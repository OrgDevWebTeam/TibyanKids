# The Arabic words adapter (app/adapters/arabic_words.py): where the pinned model is loaded from.
import pytest

from app.adapters import arabic_words


def test_the_model_comes_from_its_pinned_folder(tmp_path, monkeypatch):
    """The model comes from its pinned folder."""
    monkeypatch.setenv("MODELS_DIR", str(tmp_path))
    folder = tmp_path / "Systran--faster-whisper-large-v3"
    folder.mkdir()
    (folder / "REVISION").write_text(arabic_words.HF_REVISION + "\n", encoding="utf-8")
    assert arabic_words.model_folder() == folder


def test_a_missing_folder_says_to_run_download_models(tmp_path, monkeypatch):
    """A missing folder says to run download models."""
    monkeypatch.setenv("MODELS_DIR", str(tmp_path))
    with pytest.raises(FileNotFoundError, match="download_models.py"):
        arabic_words.model_folder()


def test_a_folder_at_another_revision_is_refused(tmp_path, monkeypatch):
    """A folder at another revision is refused."""
    monkeypatch.setenv("MODELS_DIR", str(tmp_path))
    folder = tmp_path / "Systran--faster-whisper-large-v3"
    folder.mkdir()
    (folder / "REVISION").write_text("0" * 40 + "\n", encoding="utf-8")
    with pytest.raises(ValueError, match="not the pinned"):
        arabic_words.model_folder()


def test_the_version_names_the_pinned_revision():
    """The version names the pinned revision."""
    assert arabic_words.model_version() == f"{arabic_words.HF_REPO}@{arabic_words.HF_REVISION[:12]}"


@pytest.mark.parametrize(
    "heard, expected",
    [
        ("كتب", "كَتَبَ"),
        (" كتب.", "كَتَبَ"),
        ("مدرسة", "مَدْرَسَةٌ"),
        ("مدرسه", "مَدْرَسَةٌ"),
        ("أسد", "اَسَد"),
        ("الكتاب", "ٱلْكِتَابُ"),
    ],
)
def test_the_same_letters_are_the_word(heard, expected):
    """Marks, punctuation, hamza seats and ta marbuta are not compared: Whisper rarely writes marks."""
    assert arabic_words.is_the_word(heard, expected)


@pytest.mark.parametrize(
    "heard, expected",
    [
        ("كلب", "قَلْب"),
        ("صبر", "سَبَر"),
        ("كتاب", "ٱلْكِتَابُ"),
        ("كتب كتب", "كَتَبَ"),
        ("ككتب", "كَتَبَ"),
        ("", "كَتَبَ"),
        ("Thank you.", "كَتَبَ"),
    ],
)
def test_any_other_letters_are_not_the_word(heard, expected):
    """One letter off, a dropped ال, a repeat, two words, nothing or another script: not the word."""
    assert not arabic_words.is_the_word(heard, expected)


@pytest.mark.parametrize(
    "heard, expected, found",
    [
        ("كلب", "كَتَبَ", [{"wordIndex": 1, "code": "ERR_PRON_LETTER_SUB", "letterIndexes": [2]}]),
        ("كب", "كَتَبَ", [{"wordIndex": 1, "code": "ERR_PRON_LETTER_SUB", "letterIndexes": [2]}]),
        ("سمح", "سَمَك", [{"wordIndex": 1, "code": "ERR_PRON_LETTER_SUB", "letterIndexes": [3]}]),
        ("", "كَتَبَ", [{"wordIndex": 1, "code": "ERR_MEM_OMISSION"}]),
        ("ككتب", "كَتَبَ", []),
        ("كتب", "كَتَبَ", []),
    ],
)
def test_one_word_names_its_letters_not_heard(heard, expected, found):
    """A changed or dropped letter by its place (from 1); nothing heard is the word missed."""
    assert arabic_words.mismatches(heard, expected) == found


@pytest.mark.parametrize(
    "heard, found",
    [
        ("أسكن في بيت صغير", [{"wordIndex": 4, "code": "ERR_MEM_SUBSTITUTION"}]),
        ("في بيت كبير", [{"wordIndex": 1, "code": "ERR_MEM_OMISSION"}]),
        ("أسكن في بيت كبير", []),
    ],
)
def test_a_sentence_names_its_words_not_heard(heard, found):
    """A changed or dropped word by its place in the sentence (from 1)."""
    assert arabic_words.mismatches(heard, "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ") == found
