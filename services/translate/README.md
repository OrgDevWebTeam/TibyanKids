# Translation service

Writes the other language of what a content admin writes for children: English to Arabic, or Arabic
to English. Internal only, like the AI and voice services: the API calls it, browsers never do.
Nothing leaves our servers and nothing is saved here (ADR-0012).

## What it does

`POST /v1/translate` with `{ "source": "en", "target": "ar", "texts": ["Make your bed"] }` answers
`{ "texts": ["رتب سريرك"] }`, in the same order. At most 200 texts of 500 characters.

Each text is split into sentences, because the models were trained on one sentence at a time.

A machine translation is never shown to a child as it is. A Review admin reads both languages side by
side and corrects them before approving. Only what the content team wrote comes here: never a name,
an id or anything about a family.

## Run it

Laptops (mock mode, the answer is the text with `[ar]` or `[en]` before it):
`docker compose up translate`.

With the real models (about 1 GB on disk; no graphics card needed):

```bash
pip install huggingface-hub==0.36.2
python scripts/download_models.py   # both models, at their pinned revisions
docker compose -f docker-compose.yml -f docker-compose.translate.yml up --build translate
```

Then set `TRANSLATE_SERVICE_URL=http://127.0.0.1:8200` for the API. Without it, Add content asks for
both languages.

A sentence took about 0.3 seconds on an ordinary desktop processor. Licences:
`docs/ai/model-register.md`.

## Tests

`pip install -r requirements-dev.txt` then `pytest` (mock mode, no model).
