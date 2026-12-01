# The service and the mock follow the contract's JSON Schema and message list.
import json
import re
import typing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from app.main import app
from app.policy import CODES
from app.schemas import Category, Decision, ErrorCode, Quality

REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMAS = REPO_ROOT / "packages" / "contracts" / "schemas"
CONTRACT_DOC = REPO_ROOT / "docs" / "contracts" / "ai-result.md"

SCHEMA = json.loads((SCHEMAS / "recitation_result.schema.json").read_text(encoding="utf-8"))
MESSAGES = json.loads((SCHEMAS / "safe_messages_v1_1.json").read_text(encoding="utf-8"))
VALIDATOR = Draft202012Validator(SCHEMA)
FINDING = SCHEMA["$defs"]["finding"]["properties"]

client = TestClient(app)


def test_pydantic_enums_match_the_schema():
    """Pydantic enums match the schema."""
    assert list(typing.get_args(Decision)) == SCHEMA["properties"]["decision"]["enum"]
    assert list(typing.get_args(Quality)) == SCHEMA["properties"]["quality"]["enum"]
    assert list(typing.get_args(Category)) == FINDING["category"]["enum"]
    assert list(typing.get_args(ErrorCode)) == FINDING["code"]["enum"]
    assert list(CODES) == FINDING["code"]["enum"]


def test_every_message_key_exists_in_safe_messages():
    """Every message key exists in safe messages."""
    for _category, message_key in CODES.values():
        assert message_key in MESSAGES, message_key


@pytest.mark.parametrize("ayah, size", [(1, 2000), (3, 2000), (5, 2000), (1, 10)])
def test_mock_results_pass_the_json_schema(ayah, size):
    """Mock results pass the json schema."""
    response = client.post(
        "/v1/recitation/analyze",
        files={"audio": ("rec.webm", b"\x00" * size, "audio/webm")},
        data={"attemptId": "attempt-1", "surah": "1", "ayah": str(ayah), "level": "beginner"},
    )
    errors = [e.message for e in VALIDATOR.iter_errors(response.json())]
    assert errors == []


@pytest.mark.parametrize("word, size", [("كَتَبَ", 2000), ("مَدْرَسَةٌ", 2000), ("كَتَبَ", 10)])
def test_mock_word_results_pass_the_json_schema(word, size):
    """The Arabic word endpoint returns the same contract (NFR-AI-002)."""
    response = client.post(
        "/v1/arabic/word",
        files={"audio": ("rec.webm", b"\x00" * size, "audio/webm")},
        data={"attemptId": "attempt-1", "expectedWord": word},
    )
    errors = [e.message for e in VALIDATOR.iter_errors(response.json())]
    assert errors == []


def test_examples_in_the_contract_doc_pass_the_json_schema():
    """Examples in the contract doc pass the json schema."""
    blocks = re.findall(r"```json\n(.*?)```", CONTRACT_DOC.read_text(encoding="utf-8"), re.S)
    results = [json.loads(b) for b in blocks if '"decision"' in b]
    assert len(results) == 5
    for result in results + SCHEMA["examples"]:
        assert [e.message for e in VALIDATOR.iter_errors(result)] == []


def test_schema_rejects_word_zero_and_wrong_category():
    """Schema rejects word zero and wrong category."""
    good = SCHEMA["examples"][0]
    word_zero = json.loads(json.dumps(good))
    word_zero["findings"][0]["wordIndex"] = 0
    wrong_category = json.loads(json.dumps(good))
    wrong_category["findings"][0]["category"] = "tajweed"
    assert not VALIDATOR.is_valid(word_zero)
    assert not VALIDATOR.is_valid(wrong_category)


def test_schema_rejects_a_quality_rejection_with_findings():
    """Schema rejects a quality rejection with findings."""
    bad = json.loads(json.dumps(SCHEMA["examples"][0]))
    bad["quality"] = "silent"
    assert not VALIDATOR.is_valid(bad)


def test_every_message_key_in_the_contract_doc_exists_in_safe_messages():
    """Every message key in the contract doc exists in safe messages."""
    named = set(re.findall(r"FEEDBACK_[A-Z_]+", CONTRACT_DOC.read_text(encoding="utf-8")))
    assert named, "the contract doc names no message keys"
    assert sorted(named - set(MESSAGES)) == []


@pytest.mark.parametrize("key", [k for k in MESSAGES if k != "_meta"])
def test_every_message_has_arabic_english_and_its_use(key):
    """Every message has arabic english and its use."""
    message = MESSAGES[key]
    for field in ("ar", "en", "used_for"):
        assert isinstance(message.get(field), str) and message[field].strip(), f"{key}.{field}"
