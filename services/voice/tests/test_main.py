# The voice service's endpoints in mock mode (no GPU, no model), and its welcome lines.
import io
import json
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from app import speech
from app.main import MAX_NAME_LENGTH, MAX_SEED, MAX_TEXT_LENGTH, app
from app.welcome import WELCOME

client = TestClient(app)
PET_LINES = Path(__file__).resolve().parents[3] / "apps/web/src/features/child/utils/pet-lines.json"


def welcome(name, language):
    """Posts one name to /v1/welcome."""
    return client.post("/v1/welcome", data={"name": name, "language": language})


def test_health_says_mock_mode():
    """The service is up and in mock mode by default."""
    assert client.get("/health").json() == {"status": "ok", "mockMode": True}


def test_welcome_returns_a_wav_clip():
    """A welcome comes back as a WAV file of one second."""
    response = welcome("ليلى", "ar")
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    with wave.open(io.BytesIO(response.content)) as file:
        assert file.getnframes() == file.getframerate()


def test_welcome_refuses_another_language_or_a_wrong_name():
    """Only Arabic and English, and a name of 1 to MAX_NAME_LENGTH characters."""
    for name, language in [("Layla", "fr"), ("", "en"), ("a" * (MAX_NAME_LENGTH + 1), "en")]:
        response = welcome(name, language)
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_the_welcome_is_the_line_the_app_shows():
    """The web app shows the pet-lines.json line in the bubble while this clip plays."""
    lines = json.loads(PET_LINES.read_text(encoding="utf-8"))["lines"]
    shown = next(line for line in lines if line["key"] == "welcome-name")
    assert WELCOME == {"ar": shown["ar_m"], "en": shown["en"]}
    assert shown["ar_f"] == shown["ar_m"]


def test_a_text_of_more_words_may_take_longer():
    """The longest good take grows with the words, not with Arabic vowel marks."""
    assert speech.longest_seconds("Welcome, Layla!") < speech.longest_seconds("Welcome, Layla! Let's begin.")
    assert speech.longest_seconds("أهلا يا أحمد!") == speech.longest_seconds("أَهْلًا يَا أَحْمَدُ!")


def test_a_take_is_a_wav_clip():
    """A take of an Arabic word comes back as a WAV file."""
    response = client.post("/v1/take", data={"text": "سَمَك", "seed": "2"})
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"


def test_a_take_refuses_a_long_text_or_a_wrong_seed():
    """A text of 1 to MAX_TEXT_LENGTH characters, and a seed from 1 to MAX_SEED."""
    wrong = [("", "1"), ("س" * (MAX_TEXT_LENGTH + 1), "1"), ("سمك", "0"), ("سمك", str(MAX_SEED + 1))]
    for text, seed in wrong:
        response = client.post("/v1/take", data={"text": text, "seed": seed})
        assert response.status_code == 400

