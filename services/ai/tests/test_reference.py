# Loading the reference text and word timings (app/reference.py).
import json

import pytest

from app import reference
from app.policy import make_finding


@pytest.fixture(autouse=True)
def fresh_cache(monkeypatch):
    """The reference data loaded again from the repository."""
    monkeypatch.setattr(reference, "ayat", {})
    monkeypatch.setattr(reference, "timings", {})
    monkeypatch.setattr(reference, "quran", {})
    monkeypatch.delenv("REFERENCE_DATA_DIR", raising=False)


def test_without_the_setting_the_repository_data_is_used():
    """Without the setting the repository data is used."""
    ayah = reference.get_ayah(112, 1)
    assert [word["position"] for word in ayah["words"]] == [1, 2, 3, 4]


def test_the_setting_chooses_the_folder(tmp_path, monkeypatch):
    """The setting chooses the folder."""
    ayah = {"ayah_id": 1, "text_uthmani": "x", "words": [{"position": 1, "text": "x"}]}
    surahs = [{"surah_id": 1, "ayahs": [ayah]}]
    (tmp_path / reference.TEXT_FILE_NAME).write_text(json.dumps(surahs), encoding="utf-8")
    monkeypatch.setenv("REFERENCE_DATA_DIR", str(tmp_path))

    assert reference.get_ayah(1, 1)["text_uthmani"] == "x"
    assert reference.get_ayah(1, 2) is None


def test_an_ayah_outside_the_prototype_comes_from_the_whole_quran():
    """An ayah outside the prototype comes from the whole Quran's text, with its plain spelling."""
    ayah = reference.get_ayah(2, 255)
    assert " ".join(word["text"] for word in ayah["words"]) == ayah["text_uthmani"]
    assert ayah["words"][0]["text"].startswith("ٱ")
    assert ayah["words"][0]["text_imlaei"].startswith("ا")
    assert reference.get_ayah(2, 287) is None


def test_the_prototype_ayat_keep_their_own_text():
    """The prototype ayat keep their own text, not the whole Quran's."""
    reference.load_quran()
    whole_quran = reference.quran[(1, 1)]["text_uthmani"]
    assert "\u0640" in whole_quran
    assert "\u0640" not in reference.get_ayah(1, 1)["text_uthmani"]


def test_only_the_prototype_ayat_have_timings():
    """Only the prototype ayat have timings."""
    assert reference.has_timings(1, 1)
    assert not reference.has_timings(2, 255)


def test_timings_from_the_api_need_every_word():
    """Timings from the API need one for every word, and are read by word position."""
    ayah = {"words": [{"position": 1}, {"position": 2}]}
    text = '[{"position": 1, "startMs": 0, "endMs": 400}, {"position": 2, "startMs": 400, "endMs": 900}]'
    assert reference.parse_word_timings(text, ayah) == {1: (0, 400), 2: (400, 900)}
    with pytest.raises(ValueError):
        reference.parse_word_timings('[{"position": 1, "startMs": 0, "endMs": 400}]', ayah)
    with pytest.raises(ValueError):
        reference.parse_word_timings("not json", ayah)


def test_every_word_of_every_prototype_ayah_has_a_timing():
    """Every word of every prototype ayah has a timing."""
    reference.load_ayat()
    for (surah, ayah), text in reference.ayat.items():
        positions = [word["position"] for word in text["words"]]
        assert sorted(reference.get_word_timings(surah, ayah)) == positions, f"{surah}:{ayah}"


def test_the_timings_of_an_ayah_are_read_by_word_position():
    """The timings of an ayah are read by word position."""
    assert reference.get_word_timings(1, 1)[2] == (520, 1240)


def test_an_ayah_without_timings_raises():
    """An ayah without timings raises."""
    with pytest.raises(ValueError):
        reference.get_word_timings(2, 255)


def test_each_finding_gets_the_segment_of_its_word():
    """Each finding gets the segment of its word."""
    findings = [
        make_finding(1, "ERR_MEM_OMISSION", 0.9, 0, 0),
        make_finding(3, "ERR_PRON_HARAKA", 0.8, 0, 0),
    ]

    result = reference.add_word_segments(findings, {1: (0, 520), 2: (520, 1240), 3: (1240, 2400)})

    assert [(f.wordIndex, f.wordStartMs, f.wordEndMs) for f in result] == [(1, 0, 520), (3, 1240, 2400)]
    assert [f.code for f in result] == ["ERR_MEM_OMISSION", "ERR_PRON_HARAKA"]


def test_a_finding_on_a_word_without_a_timing_raises():
    """A finding on a word without a timing raises."""
    with pytest.raises(ValueError):
        reference.add_word_segments([make_finding(5, "ERR_MEM_OMISSION", 0.9, 0, 0)], {1: (0, 520)})
