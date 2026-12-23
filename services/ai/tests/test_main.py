# The HTTP endpoints (app/main.py) in mock and real mode, with a fake pipeline.
import pytest
from fastapi.testclient import TestClient

from app import pipeline, word_check
from app.audio import AudioError
from app.main import MAX_AUDIO_BYTES, app
from app.mock import mock_recitation

client = TestClient(app)


def post(surah=1, ayah=1, audio=b"\x00" * 2000, word_timings=None):
    """Posts one recording to the analyze endpoint, with the word timings when given."""
    data = {"attemptId": "attempt-1", "surah": str(surah), "ayah": str(ayah), "level": "beginner"}
    if word_timings is not None:
        data["wordTimings"] = word_timings
    return client.post(
        "/v1/recitation/analyze", files={"audio": ("rec.webm", audio, "audio/webm")}, data=data
    )


@pytest.fixture
def real_mode(monkeypatch):
    """The service with MOCK_MODE=false."""
    monkeypatch.setenv("MOCK_MODE", "false")


def test_an_ayah_that_is_not_in_the_quran_is_rejected():
    """An ayah that is not in the Quran is rejected."""
    response = post(surah=2, ayah=287)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "AYAH_NOT_SUPPORTED"


def test_an_ayah_outside_the_prototype_needs_its_word_timings(real_mode):
    """An ayah outside the prototype needs its word timings."""
    response = post(surah=103, ayah=1)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "WORD_TIMINGS_REQUIRED"


def test_the_mock_uses_the_word_timings_it_is_given():
    """The mock uses the word timings it is given for an ayah outside the prototype."""
    timings = '[{"position": 1, "startMs": 0, "endMs": 900}]'
    response = post(surah=103, ayah=1, word_timings=timings)

    assert response.status_code == 200
    assert response.json()["decision"] == "accepted"


def test_word_timings_that_miss_a_word_are_rejected():
    """Word timings that miss a word are rejected."""
    response = post(surah=103, ayah=2, word_timings='[{"position": 1, "startMs": 0, "endMs": 900}]')

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_a_file_over_5_mb_is_rejected():
    """A file over 5 mb is rejected."""
    response = post(audio=b"\x00" * (MAX_AUDIO_BYTES + 1))

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_the_mock_uses_the_real_segment_of_word_1():
    """The mock uses the real segment of word 1."""
    response = post(surah=1, ayah=3)

    finding = response.json()["findings"][0]
    assert (finding["wordIndex"], finding["wordStartMs"], finding["wordEndMs"]) == (1, 0, 1524)


def test_real_mode_returns_the_pipeline_result(real_mode, monkeypatch):
    """Real mode returns the pipeline result."""
    result = mock_recitation("attempt-1", 2000, 1, 1)
    monkeypatch.setattr(pipeline, "analyze_recording", lambda *args: result)

    response = post()

    assert response.status_code == 200
    assert response.json()["decision"] == "accepted"


def test_unreadable_audio_is_a_400_with_its_code(real_mode, monkeypatch):
    """Unreadable audio is a 400 with its code."""
    def broken(*args):
        """Unreadable audio."""
        raise AudioError("DECODE_FAILED", "The file is not readable audio")

    monkeypatch.setattr(pipeline, "analyze_recording", broken)

    response = post()

    assert response.status_code == 400
    expected = {"error": {"code": "DECODE_FAILED", "message": "The file is not readable audio"}}
    assert response.json() == expected


def test_a_model_crash_is_a_500_model_failed(real_mode, monkeypatch):
    """A model crash is a 500 model failed."""
    def broken(*args):
        """A model that fails."""
        raise pipeline.ModelFailed("whisper-quran")

    monkeypatch.setattr(pipeline, "analyze_recording", broken)

    response = post()

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "MODEL_FAILED"


def test_any_other_error_is_a_500_in_the_same_error_shape(real_mode, monkeypatch):
    """Any other error is a 500 in the same error shape."""
    def broken(*args):
        """A bug in the pipeline."""
        raise ValueError("No word timings for 1:1")

    monkeypatch.setattr(pipeline, "analyze_recording", broken)
    response = TestClient(app, raise_server_exceptions=False).post(
        "/v1/recitation/analyze",
        files={"audio": ("rec.webm", b"\x00" * 2000, "audio/webm")},
        data={"attemptId": "attempt-1", "surah": "1", "ayah": "1", "level": "beginner"},
    )

    assert response.status_code == 500
    expected = {"error": {"code": "INTERNAL_ERROR", "message": "Unexpected error in the AI service"}}
    assert response.json() == expected


def test_health_in_real_mode_lists_the_loaded_models(real_mode, monkeypatch):
    """Health in real mode lists the loaded models."""
    monkeypatch.setattr(pipeline, "model_versions", lambda: [{"name": "quran-muaalem", "version": "v1"}])

    body = client.get("/health").json()

    assert body["mockMode"] is False
    assert body["models"] == [{"name": "quran-muaalem", "version": "v1"}]


def post_word(word="كَتَبَ", audio=b"\x00" * 2000):
    """Posts one read word to the Arabic word endpoint."""
    return client.post(
        "/v1/arabic/word",
        files={"audio": ("rec.webm", audio, "audio/webm")},
        data={"attemptId": "attempt-1", "expectedWord": word},
    )


@pytest.mark.parametrize(
    "word, audio, decision, quality",
    [
        ("كَتَبَ", b"\x00" * 2000, "uncertain", "ok"),
        ("مَدْرَسَةٌ", b"\x00" * 2000, "accepted", "ok"),
        ("سَمَكَةٌ", b"\x00" * 2000, "accepted", "ok"),
        ("مَدْرَسَةٌ", b"\x00" * 10, "uncertain", "too_short"),
    ],
)
def test_the_word_mock_follows_the_letter_count(word, audio, decision, quality):
    """The mock: under 1 KB is too_short; 3 letters uncertain; 5 or 4 letters accepted."""
    body = post_word(word, audio).json()

    assert (body["decision"], body["quality"], body["model"]) == (decision, quality, "mock")


def test_an_uncertain_word_names_its_letters_and_a_sentence_its_words():
    """The mock's uncertain word names its first letter, its uncertain sentence the first word."""
    [letter] = post_word("كَتَبَ").json()["findings"]
    [word] = post_sentence("هَذَا بَيْتٌ كَبِيرٌ").json()["findings"]

    assert (letter["code"], letter["letterIndexes"]) == ("ERR_PRON_LETTER_SUB", [1])
    assert (word["code"], word["wordIndex"]) == ("ERR_MEM_SUBSTITUTION", 1)
    assert "letterIndexes" not in word


@pytest.mark.parametrize("word", ["", "kitab", "كتب كتب", "َ", "ب" * 31, "كتب1"])
def test_anything_but_one_arabic_word_is_a_validation_error(word):
    """Empty, Latin, two words, marks only, over 30 characters or a digit: 400 VALIDATION_ERROR."""
    response = post_word(word)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_a_word_file_over_5_mb_is_rejected():
    """A word file over 5 MB is rejected."""
    response = post_word(audio=b"\x00" * (MAX_AUDIO_BYTES + 1))

    assert (response.status_code, response.json()["error"]["code"]) == (400, "FILE_TOO_LARGE")


def post_sentence(sentence="أَسْكُنُ فِي بَيْتٍ كَبِيرٍ", audio=b"\x00" * 2000):
    """Posts one read sentence to the Arabic sentence endpoint."""
    return client.post(
        "/v1/arabic/sentence",
        files={"audio": ("rec.webm", audio, "audio/webm")},
        data={"attemptId": "attempt-1", "expectedSentence": sentence},
    )


@pytest.mark.parametrize(
    "sentence, audio, decision, quality",
    [
        ("أَسْكُنُ فِي بَيْتٍ كَبِيرٍ", b"\x00" * 2000, "accepted", "ok"),
        ("هَذَا بَيْتٌ كَبِيرٌ", b"\x00" * 2000, "uncertain", "ok"),
        ("أَسْكُنُ فِي بَيْتٍ كَبِيرٍ", b"\x00" * 10, "uncertain", "too_short"),
    ],
)
def test_the_sentence_mock_follows_the_word_count(sentence, audio, decision, quality):
    """The mock: under 1 KB is too_short; 3 words uncertain; 4 words accepted."""
    body = post_sentence(sentence, audio).json()

    assert (body["decision"], body["quality"], body["model"]) == (decision, quality, "mock")


@pytest.mark.parametrize(
    "sentence", ["", "بيت", "my house is big", "أسكن  في بيت", " أسكن في بيت", "أسكن في بيت.", "ب " * 41]
)
def test_anything_but_a_short_arabic_sentence_is_a_validation_error(sentence):
    """Empty, one word, Latin, two spaces, a leading space, punctuation or too long: 400 VALIDATION_ERROR."""
    response = post_sentence(sentence)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_a_sentence_file_over_5_mb_is_rejected():
    """A sentence file over 5 MB is rejected."""
    response = post_sentence(audio=b"\x00" * (MAX_AUDIO_BYTES + 1))

    assert (response.status_code, response.json()["error"]["code"]) == (400, "FILE_TOO_LARGE")


def test_real_mode_returns_the_sentence_check_result(real_mode, monkeypatch):
    """Real mode returns the check's result for the sentence."""
    expected = mock_recitation("attempt-1", 2000, 1, 1)
    fake = FakeWordCheck(result=expected)
    monkeypatch.setattr(word_check, "check_reading", fake.check_reading)

    response = post_sentence()

    assert (response.status_code, response.json()["decision"]) == (200, expected.decision)
    assert fake.expected_text == "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ"


def test_a_sentence_model_crash_is_a_500(real_mode, monkeypatch):
    """A crash of the model is 500 MODEL_FAILED."""
    fake = FakeWordCheck(error=pipeline.ModelFailed("faster-whisper"))
    monkeypatch.setattr(word_check, "check_reading", fake.check_reading)

    response = post_sentence()

    assert (response.status_code, response.json()["error"]["code"]) == (500, "MODEL_FAILED")


def test_real_mode_returns_the_word_check_result(real_mode, monkeypatch):
    """Real mode returns the word check's result."""
    expected = mock_recitation("attempt-1", 2000, 1, 1)
    monkeypatch.setattr(word_check, "check_reading", FakeWordCheck(result=expected).check_reading)

    response = post_word()

    assert response.status_code == 200
    assert response.json()["decision"] == expected.decision


@pytest.mark.parametrize(
    "error, status, code",
    [
        (AudioError("DECODE_FAILED", "The file is not readable audio"), 400, "DECODE_FAILED"),
        (pipeline.ModelFailed("faster-whisper"), 500, "MODEL_FAILED"),
    ],
)
def test_word_errors_use_the_same_codes(real_mode, monkeypatch, error, status, code):
    """Unreadable audio and a model crash answer like the recitation endpoint."""
    monkeypatch.setattr(word_check, "check_reading", FakeWordCheck(error=error).check_reading)

    response = post_word()

    assert (response.status_code, response.json()["error"]["code"]) == (status, code)


class FakeWordCheck:
    """Stands in for app/word_check.py: one result, or one error."""

    def __init__(self, result=None, error=None):
        """The result to return or the error to raise."""
        self.result = result
        self.error = error
        self.expected_text = None

    def check_reading(self, audio_bytes, expected_text, attempt_id):
        """The fixed result, or the error."""
        self.expected_text = expected_text
        if self.error is not None:
            raise self.error
        return self.result


def post_reference(surah=103, ayah=1, audio=b"\x00" * 2000):
    """Posts one reciter's recording to the reference check."""
    data = {"surah": str(surah), "ayah": str(ayah)}
    files = {"audio": ("ayah.mp3", audio, "audio/mpeg")}
    return client.post("/v1/reference/check", files=files, data=data)


def test_the_mock_reference_check_times_every_word():
    """The mock reference check passes and gives each word one second."""
    response = post_reference(surah=103, ayah=2)
    body = response.json()
    assert response.status_code == 200
    assert body["problem"] is None
    assert body["words"][0] == {"position": 1, "startMs": 0, "endMs": 1000}
    assert body["durationMs"] == 1000 * len(body["words"])


def test_the_reference_check_refuses_an_unknown_ayah_and_a_large_file():
    """The reference check refuses an ayah that is not in the Quran and a file over 10 MB."""
    assert post_reference(surah=1, ayah=8).json()["error"]["code"] == "AYAH_NOT_SUPPORTED"
    large = post_reference(audio=b"\x00" * (10 * 1024 * 1024 + 1))
    assert large.json()["error"]["code"] == "FILE_TOO_LARGE"

