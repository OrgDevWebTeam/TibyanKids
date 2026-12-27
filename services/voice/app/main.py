# The voice service's HTTP endpoints (internal only): a child's welcome by Chatterbox, or silence in mock mode.
import os
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Form
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from app import speech, welcome
from app.mock import silent_wav

# A child's name in the API is at most 50 characters (CHILD_NAME_MAX_LENGTH)
MAX_NAME_LENGTH = 50
# An Arabic sentence of the app is at most 80 characters (src/features/arabic/services/arabicItems.js)
MAX_TEXT_LENGTH = 80
MAX_SEED = 40


def is_mock_mode():
    """MOCK_MODE, read on every call."""
    return os.environ.get("MOCK_MODE", "true").lower() == "true"


@asynccontextmanager
async def lifespan(app):
    """Loads the voice model and the Arabic marker before the service answers, unless in mock mode."""
    if not is_mock_mode():
        speech.load_model()
        welcome.load_marker()
    yield


app = FastAPI(title="Tibyan Kids voice service", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request, exc):
    """400 VALIDATION_ERROR naming the first wrong field, in the AI service's error shape."""
    first = exc.errors()[0]
    field = ".".join(str(part) for part in first["loc"][1:]) or "body"
    message = f"{field}: {first['msg']}"
    return JSONResponse(status_code=400, content={"error": {"code": "VALIDATION_ERROR", "message": message}})


@app.get("/health")
def health():
    """Status and mock mode."""
    return {"status": "ok", "mockMode": is_mock_mode()}


@app.post("/v1/welcome")
def welcome_child(
    name: str = Form(..., min_length=1, max_length=MAX_NAME_LENGTH),
    language: Literal["ar", "en"] = Form(...),
):
    """The child's welcome with their name ("Welcome, Layla!") as a WAV clip."""
    if is_mock_mode():
        return Response(content=silent_wav(1.0), media_type="audio/wav")
    audio = speech.say(welcome.welcome_line(name, language), language)
    return Response(content=audio, media_type="audio/wav")


@app.post("/v1/take")
def one_take(
    text: str = Form(..., min_length=1, max_length=MAX_TEXT_LENGTH),
    seed: int = Form(..., ge=1, le=MAX_SEED),
):
    """One take of an Arabic word or sentence the content admin wrote, as a WAV clip."""
    if is_mock_mode():
        return Response(content=silent_wav(1.0), media_type="audio/wav")
    return Response(content=speech.say_take(text, "ar", seed), media_type="audio/wav")

