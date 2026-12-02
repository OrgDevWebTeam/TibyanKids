# The A-007 load test (scripts/load_test.py): its counting and its rounds, with a fake service.
import importlib.util
import io
import threading
import wave
from pathlib import Path

import numpy as np

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "load_test.py"
spec = importlib.util.spec_from_file_location("load_test", SCRIPT)
load_test = importlib.util.module_from_spec(spec)
spec.loader.exec_module(load_test)

AYAH = "/v1/recitation/analyze"
WORD = "/v1/arabic/word"
REQUESTS = {
    "ayah": [("ayah", AYAH, {}, {"n": "a0"}), ("ayah", AYAH, {}, {"n": "a1"})],
    "word": [("word", WORD, {}, {"n": "w0"}), ("word", WORD, {}, {"n": "w1"})],
}


class FakeReply:
    """An HTTP reply with a status code."""

    def __init__(self, status_code):
        """The status code."""
        self.status_code = status_code


class FakeClient:
    """Stands in for httpx.Client: records the paths and how many requests were in flight at once."""

    def __init__(self, status_code=200):
        """Every reply gets this status code."""
        self.status_code = status_code
        self.paths = []
        self.in_flight = 0
        self.most_in_flight = 0
        self.lock = threading.Lock()

    def post(self, path, files, data, timeout):
        """Counts the request while it is in flight."""
        with self.lock:
            self.paths.append(path)
            self.in_flight += 1
            self.most_in_flight = max(self.most_in_flight, self.in_flight)
        threading.Event().wait(0.05)
        with self.lock:
            self.in_flight -= 1
        return FakeReply(self.status_code)


def test_every_round_mixes_ayat_and_words():
    """Children alternate between an ayah and a word, and the next round swaps them."""
    first = [load_test.pick_request(REQUESTS, child, 0, 4)[0] for child in range(4)]
    second = [load_test.pick_request(REQUESTS, child, 1, 4)[0] for child in range(4)]

    assert first == ["ayah", "word", "ayah", "word"]
    assert second == ["word", "ayah", "word", "ayah"]


def test_one_round_sends_every_child_at_the_same_moment():
    """The barrier releases the children together, so all four are in flight at once."""
    client = FakeClient()

    timings = load_test.run_round(client, REQUESTS, 4, 0)

    assert len(timings) == 4
    assert client.most_in_flight == 4
    assert sorted(client.paths) == [WORD] * 2 + [AYAH] * 2


def test_the_summary_counts_slow_and_failed_requests_per_kind():
    """p50, p95 and max per kind; a request over 20 s and a non-200 answer are counted."""
    timings = [("ayah", 1.0, 200), ("ayah", 3.0, 200), ("ayah", 21.0, 500), ("word", 0.5, 200)]

    summary = load_test.summarise(timings)

    assert summary["ayah"] == {
        "requests": 3, "p50": 3.0, "p95": 21.0, "max": 21.0, "over20s": 1, "failed": 1, "failures": ["500"]
    }
    assert (summary["word"]["requests"], summary["word"]["failed"]) == (1, 0)


def test_a_request_that_never_answers_counts_as_failed_with_its_error():
    """No answer at all is a failure, named by the client's error."""
    summary = load_test.summarise([("word", 2.0, "ReadError")])

    assert (summary["word"]["failed"], summary["word"]["failures"]) == (1, ["ReadError"])


def test_wav_bytes_are_16_khz_mono_16_bit():
    """The word clips are sent as 16 kHz mono 16-bit WAV."""
    data = load_test.wav_bytes(np.zeros(1600, dtype=np.float32))

    with wave.open(io.BytesIO(data)) as clip:
        shape = (clip.getframerate(), clip.getnchannels(), clip.getsampwidth(), clip.getnframes())
    assert shape == (16000, 1, 2, 1600)
