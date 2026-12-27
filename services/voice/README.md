# Voice service

Says the Quran planet pet's welcome with a child's name ("Welcome, Layla!", "أَهْلًا يَا لَيْلَى!").
Internal only, like the AI service: the API calls it, browsers never do. Owner: Qussai.

## Why a service of its own

Chatterbox needs numpy 1 and the AI service needs numpy 2. They cannot share one Python
environment, so the voice runs here.

chatterbox-tts 0.1.7 also pins torch 2.6 and transformers 5.2, which have known security problems.
So it is installed with `--no-deps`, and `requirements-gpu.txt` lists what it needs at safe versions.
`pip check` complains about that; the clips were the same as with its own pins.

## What it does

`POST /v1/welcome` (form: `name`, `language` = `ar` or `en`) answers with a WAV clip.

1. The line is built from `WELCOME` in `app/welcome.py`. It is the same text as `welcome-name` in
   `apps/web/src/features/child/utils/pet-lines.json`, and a test checks that.
2. In Arabic, ichkil adds the vowel marks to the whole line. Without them the voice misreads names
   and often babbles.
3. Chatterbox says it with its built-in voice (no copied voice). A take that runs much longer than
   the line needs is a repeat or babble, so up to 3 takes are made and the first that is not too
   long is kept (otherwise the shortest).

The API (`apps/api/src/shared/storage/childNameClips.js`) decides when to ask: when a parent adds or renames
a child, and when the Quran planet asks for a clip that is missing. It asks only in the letters of
the name (an Arabic name gets no English clip), and keeps the clip encrypted in the photo store.

Only the name crosses to this service: no child id or family id. Nothing is saved here.

It also makes takes of the content admin's Arabic words and sentences (`POST /v1/take`, a text
and a seed from 1 to 40): the API asks for 4 at a time, the AI marks the ones it hears the text in,
and the content admin approves one (docs/contracts/arabic-voice.md).

## Run it

Laptops (mock mode, one second of silence): `docker compose up voice`.

GPU machine:

```bash
python scripts/download_model.py   # Chatterbox and ichkil, at their pinned revisions (about 3 GB)
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build voice
```

Then set `VOICE_SERVICE_URL=http://127.0.0.1:8100` (and `PHOTO_ENCRYPTION_KEY`) for the API.

A clip takes about 5 to 10 seconds on an RTX 3080. Licences: `docs/ai/model-register.md`.

## Tests

`pip install -r requirements-dev.txt`, `pip install --no-deps -r requirements-chatterbox.txt`, then
`pytest` (mock mode, no model).
