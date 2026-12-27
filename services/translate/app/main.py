# The translation service's HTTP endpoints (internal only): what a content admin wrote for children, in the
# other language. A Review admin reads and corrects it before any child sees it.
import os
import threading
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app import translator
from app.sentences import translate_all

# The API's limits (apps/api/src/features/content/validation/contentValidation.js)
MAX_TEXTS = 200
MAX_TEXT_LENGTH = 500

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TEXT_LENGTH)]

# One translation at a time: two together only slow each other down
busy = threading.Lock()


class TranslateRequest(BaseModel):
    """The texts and their language, and the one to write them in."""

    model_config = ConfigDict(extra="forbid")
    source: Literal["ar", "en"]
    target: Literal["ar", "en"]
    texts: list[Text] = Field(min_length=1, max_length=MAX_TEXTS)

    @model_validator(mode="after")
    def two_languages(self):
        """The two languages must differ."""
        if self.source == self.target:
            raise ValueError("source and target must be two languages")
        return self


def is_mock_mode():
    """MOCK_MODE, read on every call."""
    return os.environ.get("MOCK_MODE", "true").lower() == "true"


@asynccontextmanager
async def lifespan(app):
    """Loads the models before the service answers, unless in mock mode."""
    if not is_mock_mode():
        translator.load_models()
    yield


app = FastAPI(title="Tibyan Kids translation service", lifespan=lifespan)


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


@app.post("/v1/translate")
def translate(request: TranslateRequest):
    """The texts in the other language, in the same order."""
    if is_mock_mode():
        # Marked, so nobody takes it for a real translation
        return {"texts": [f"[{request.target}] {text}" for text in request.texts]}
    with busy:
        texts = translate_all(
            request.texts,
            lambda sentences: translator.translate_sentences(sentences, request.source, request.target),
        )
    return {"texts": texts}
