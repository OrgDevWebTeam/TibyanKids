# The translation service in mock mode (no model), and how a text is split into sentences.
from fastapi.testclient import TestClient

from app.main import MAX_TEXT_LENGTH, MAX_TEXTS, app
from app.sentences import split_sentences, translate_all

client = TestClient(app)


def translate(**changes):
    """Posts one request to /v1/translate."""
    body = {"source": "en", "target": "ar", "texts": ["Make your bed"], **changes}
    return client.post("/v1/translate", json=body)


def test_health_says_mock_mode():
    """The service is up and in mock mode by default."""
    assert client.get("/health").json() == {"status": "ok", "mockMode": True}


def test_mock_mode_marks_its_answers():
    """Every text comes back in order, clearly not a real translation."""
    response = translate(texts=["One", "Two"])
    assert response.status_code == 200
    assert response.json() == {"texts": ["[ar] One", "[ar] Two"]}


def test_refuses_a_wrong_request():
    """Two different languages, 1 to MAX_TEXTS texts that are not empty or too long, nothing else."""
    wrong = [
        {"source": "fr"},
        {"target": "en"},
        {"texts": []},
        {"texts": [" "]},
        {"texts": ["a" * (MAX_TEXT_LENGTH + 1)]},
        {"texts": ["a"] * (MAX_TEXTS + 1)},
        {"childId": "x"},
    ]
    for changes in wrong:
        response = translate(**changes)
        assert response.status_code == 400, changes
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_splits_english_and_arabic_sentences():
    """After . ! ? and the Arabic question mark, and at a new line."""
    assert split_sentences("Your friend falls. What do you do?") == ["Your friend falls.", "What do you do?"]
    assert split_sentences("يسقط صديقك. ماذا تفعل؟ ساعده\nالآن") == ["يسقط صديقك.", "ماذا تفعل؟", "ساعده", "الآن"]


def test_joins_each_text_again():
    """All sentences are translated in one call, and each text gets its own back."""
    calls = []

    def upper(sentences):
        calls.append(sentences)
        return [sentence.upper() for sentence in sentences]

    assert translate_all(["One. Two.", "Three"], upper) == ["ONE. TWO.", "THREE"]
    assert calls == [["One.", "Two.", "Three"]]
