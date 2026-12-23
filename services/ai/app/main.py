# The AI service's HTTP endpoints (internal only): mock results, or the real models with MOCK_MODE=false.
import logging
import os
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import pipeline, reference_check, word_check
from app.audio import AudioError
from app.mock import MOCK_MODEL, MOCK_VERSION, mock_recitation, mock_reference, mock_sentence, mock_word
from app.reference import get_ayah, get_word_timings, has_timings, parse_word_timings
from app.schemas import AnalysisResult, Level, ReferenceCheck

MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_REFERENCE_BYTES = 10 * 1024 * 1024
MAX_WORD_LENGTH = 30
ARABIC_WORD = "^[\u064b-\u065f\u0670]*[\u0621-\u064a\u0671][\u0621-\u065f\u0670\u0671]*$"
MAX_SENTENCE_LENGTH = 80
MAX_TIMINGS_LENGTH = 20000
SENTENCE_WORD = "[\u0621-\u064a\u0671][\u0621-\u065f\u0670\u0671]*"
ARABIC_SENTENCE = f"^{SENTENCE_WORD}( {SENTENCE_WORD}){{1,7}}$"

logging.basicConfig(level=logging.INFO, format="%(message)s")


def is_mock_mode():
    """MOCK_MODE, read on every call."""
    return os.environ.get("MOCK_MODE", "true").lower() == "true"


@asynccontextmanager
async def lifespan(app):
    """Loads the real models before the service answers, unless in mock mode."""
    if not is_mock_mode():
        pipeline.load_models()
    yield


app = FastAPI(title="Tibyan Kids AI service (Adeeb)", lifespan=lifespan)


def error_response(status, code, message):
    """The error shape the API also uses: {"error": {"code", "message"}}."""
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request, exc):
    """400 VALIDATION_ERROR naming the first wrong field."""
    first = exc.errors()[0]
    field = ".".join(str(part) for part in first["loc"][1:]) or "body"
    return error_response(400, "VALIDATION_ERROR", f"{field}: {first['msg']}")


@app.exception_handler(Exception)
async def unexpected_error_handler(request, exc):
    """500 INTERNAL_ERROR in the same shape; the traceback still goes to the log."""
    return error_response(500, "INTERNAL_ERROR", "Unexpected error in the AI service")


@app.get("/health")
def health():
    """Status, mock mode and the models with their versions."""
    if is_mock_mode():
        models = [{"name": MOCK_MODEL, "version": MOCK_VERSION}]
    else:
        models = pipeline.model_versions()
    return {"status": "ok", "mockMode": is_mock_mode(), "models": models}


@app.post("/v1/recitation/analyze", response_model=AnalysisResult, response_model_exclude_none=True)
def analyze_recitation(
    audio: UploadFile = File(...),
    attemptId: str = Form(...),
    surah: int = Form(..., ge=1, le=114),
    ayah: int = Form(..., ge=1),
    level: Level = Form(...),
    wordTimings: str | None = Form(None, max_length=MAX_TIMINGS_LENGTH),
):
    """Checks one recorded ayah and returns one result (docs/contracts/ai-result.md)."""
    started = time.perf_counter()

    reference_ayah = get_ayah(surah, ayah)
    if reference_ayah is None:
        return error_response(400, "AYAH_NOT_SUPPORTED", f"{surah}:{ayah} is not an ayah of the Quran")
    if wordTimings is not None:
        try:
            timings = parse_word_timings(wordTimings, reference_ayah)
        except ValueError as error:
            return error_response(400, "VALIDATION_ERROR", str(error))
    elif has_timings(surah, ayah):
        timings = get_word_timings(surah, ayah)
    else:
        return error_response(400, "WORD_TIMINGS_REQUIRED", f"{surah}:{ayah} needs its wordTimings")

    audio_bytes = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        return error_response(400, "FILE_TOO_LARGE", "The file is too large")

    if is_mock_mode():
        processing_ms = int((time.perf_counter() - started) * 1000)
        return mock_recitation(attemptId, len(audio_bytes), surah, ayah, level, processing_ms, timings)

    try:
        return pipeline.analyze_recording(audio_bytes, surah, ayah, level, attemptId, timings)
    except AudioError as error:
        return error_response(400, error.code, str(error))
    except pipeline.ModelFailed as error:
        return error_response(500, "MODEL_FAILED", str(error))


@app.post("/v1/arabic/word", response_model=AnalysisResult, response_model_exclude_none=True)
def check_arabic_word(
    audio: UploadFile = File(...),
    attemptId: str = Form(...),
    expectedWord: str = Form(..., max_length=MAX_WORD_LENGTH, pattern=ARABIC_WORD),
):
    """Checks one read word of the Arabic words stage: accepted, or uncertain (FR-ARB-002, ADR-0010)."""
    started = time.perf_counter()

    audio_bytes = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        return error_response(400, "FILE_TOO_LARGE", "The file is too large")

    if is_mock_mode():
        processing_ms = int((time.perf_counter() - started) * 1000)
        return mock_word(attemptId, len(audio_bytes), expectedWord, processing_ms)

    try:
        return word_check.check_reading(audio_bytes, expectedWord, attemptId)
    except AudioError as error:
        return error_response(400, error.code, str(error))
    except pipeline.ModelFailed as error:
        return error_response(500, "MODEL_FAILED", str(error))


@app.post("/v1/arabic/sentence", response_model=AnalysisResult, response_model_exclude_none=True)
def check_arabic_sentence(
    audio: UploadFile = File(...),
    attemptId: str = Form(...),
    expectedSentence: str = Form(..., max_length=MAX_SENTENCE_LENGTH, pattern=ARABIC_SENTENCE),
):
    """Checks one read sentence of the Arabic sentences level: accepted only for exactly its words."""
    started = time.perf_counter()

    audio_bytes = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        return error_response(400, "FILE_TOO_LARGE", "The file is too large")

    if is_mock_mode():
        processing_ms = int((time.perf_counter() - started) * 1000)
        return mock_sentence(attemptId, len(audio_bytes), expectedSentence, processing_ms)

    try:
        return word_check.check_reading(audio_bytes, expectedSentence, attemptId)
    except AudioError as error:
        return error_response(400, error.code, str(error))
    except pipeline.ModelFailed as error:
        return error_response(500, "MODEL_FAILED", str(error))


@app.post("/v1/reference/check", response_model=ReferenceCheck)
def check_reference_recitation(
    audio: UploadFile = File(...),
    surah: int = Form(..., ge=1, le=114),
    ayah: int = Form(..., ge=1),
):
    """Checks a reciter's recording of one ayah: its words, then when each is said in it."""
    reference_ayah = get_ayah(surah, ayah)
    if reference_ayah is None:
        return error_response(400, "AYAH_NOT_SUPPORTED", f"{surah}:{ayah} is not an ayah of the Quran")

    audio_bytes = audio.file.read(MAX_REFERENCE_BYTES + 1)
    if len(audio_bytes) > MAX_REFERENCE_BYTES:
        return error_response(400, "FILE_TOO_LARGE", "The file is too large")

    if is_mock_mode():
        return mock_reference(reference_ayah)

    try:
        return reference_check.check_reference(audio_bytes, reference_ayah)
    except AudioError as error:
        return error_response(400, error.code, str(error))

