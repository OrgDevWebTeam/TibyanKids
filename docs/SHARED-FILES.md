# Shared files (outside git)

Some files the team needs are not in git: the repository is public, and the model files are too
big for GitHub. They are shared in the team's Google Drive folder **tibyan-kids-shared**.

The Drive folder has the same paths as the repository. To use it, download it and copy its
contents over the root of your clone. Every file then lands in the right place.

## What is in the Drive folder

| Path                                                   | What                                                       | Size   | Who needs it                  |
| ------------------------------------------------------ | ---------------------------------------------------------- | ------ | ----------------------------- |
| `services/ai/models/obadx--muaalem-model-v3_2`         | quran-muaalem (pronunciation, tajweed)                     | 2.3 GB | GPU machine only              |
| `services/ai/models/tarteel-ai--whisper-base-ar-quran` | whisper-quran (words)                                      | 0.3 GB | GPU machine only              |
| `services/ai/models/Systran--faster-whisper-large-v3`  | Whisper large-v3, Arabic words stage (ADR-0010)            | 2.9 GB | GPU machine only              |
| `datasets/reference-recitation/`                       | The reference recitation of the 25 ayat (`001001.mp3` ...) | 3 MB   | Anyone who wants to hear it   |
| `datasets/arabic-letters-audio/`                       | Ismail's recordings of the 28 letters: names and sounds    | 1.3 MB | Everyone who runs the API     |
| `datasets/*.json`                                      | Run results (OD-03 runs, the 2026-12-01 load test)         | small  | AI team                       |
| `apps/api/.env`                                        | The API settings for a laptop (local database, mock AI)    | tiny   | Everyone who runs the API     |
| `apps/web/.env`                                        | The web settings for a laptop                              | tiny   | Everyone who runs the web app |

### Models

Laptops run the AI service in mock mode and need no model. On the GPU machine, the models can come
from Drive or from `python scripts/download_models.py` (in `services/ai`). Both give the same files:
each folder has a `REVISION` file, and the service refuses a folder at another revision. See
[services/ai/models/README.md](../services/ai/models/README.md) and
[the model register](ai/model-register.md).

### The reference recitation

Its use in the app was confirmed on 2026-12-14, with the reciter credited (see
[the model register](ai/model-register.md)). Never commit the files: the repository is public. The API
plays them only when `REFERENCE_AUDIO_DIR=../../datasets/reference-recitation` is set in
`apps/api/.env`.

### The letter recordings

Playback only, never for AI training or evaluation. The API plays them only when
`LETTER_AUDIO_DIR=../../datasets/arabic-letters-audio` is set in `apps/api/.env`.

### The `.env` files

They hold **local values only**: the local Docker database (empty at first) and a JWT secret made
for development and shared with the team on purpose. Never use them in staging or production, and
never put a real secret in the Drive folder. Real secrets are kept in the managed secret store
([ENVIRONMENTS.md](ENVIRONMENTS.md)).

## What is NOT in the Drive folder

- **`datasets/tibyan-eval/`**, the children's evaluation recordings and labels. They stay with the
  AI team (Qussai, Ismail) on the GPU machine (SEC-011, SEC-017). Ask them if you need numbers
  from it.
- Real secrets, database backups and children's pictures (`backups/`, `uploads/`).

## Run the app with the shared files

```bash
pnpm install
pnpm dev:all     # starts the local database and the mock AI service (Docker), then the API and web
```

The web app is at http://localhost:3000. The database starts empty: register a parent account.

## When you change a shared file

Put the new file in the Drive folder at the same path, and update this page if a file is added or
removed. A model changes only with a new pinned revision and an evaluation run (model register).
