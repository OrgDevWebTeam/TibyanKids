# The mock voice: a second of silence, so the API and the web app work without a GPU.
import io
import wave

MOCK_RATE = 24000


def silent_wav(seconds):
    """A mono 16-bit WAV of silence."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(MOCK_RATE)
        file.writeframes(b"\x00\x00" * int(MOCK_RATE * seconds))
    return buffer.getvalue()
