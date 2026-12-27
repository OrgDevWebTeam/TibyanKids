# Content translation contract (v1.0)

- Owners: Mousa (the API and the screens).
- Status: proposed on 2026-12-21, waiting for Qussai. Mohammad asked for it the same day.
- Code: `apps/api/src/features/content/controllers/contentTextsController.js`, `apps/api/src/features/content/services/contentTexts.js`,
  `apps/api/src/shared/clients/translateClient.js`, `services/translate`.
- Why this translator: `docs/adr/0012-content-translation-opus-mt.md`.

The author writes only the language they use the app in. Our own translator writes the other one when
they save, and a Review admin reads and corrects both before any child sees them.

| Route                      | Who               | What it does                                          |
| -------------------------- | ----------------- | ----------------------------------------------------- |
| `GET /content/translate`   | Content admin     | `{ "available": true }` when the translator is set up |
| `POST /content/translate`  | Content admin     | The texts in the other language, in the same order    |
| `GET /content/:id`         | also Review admin | Now also has `texts` and `linkedTitle`                |
| `PATCH /content/:id/texts` | Review admin      | Saves the corrected wording                           |

## Translating

```json
{ "from": "en", "to": "ar", "texts": ["Make your bed", "Every morning"] }
```

answers `{ "texts": ["رتب سريرك", "كل صباح"] }`. 1 to 200 texts, each 1 to 500 characters. `503`: the
translator is off, down or too slow. The form then shows both languages, so work never stops for it.
Only the texts are sent: never a name, an id or anything about a family.

The form translates a text again only when it changed, so a reviewer's correction is never lost.

## Checking both languages

`texts` has every sentence of the content: `{ "key": "title", "en": "…", "ar": "…", "max": 120 }`.
Each sentence is named by where it sits, such as `title` or, for question 1's choice B,
`question.0.choice.1`.
`PATCH /content/:id/texts` takes `{ "texts": [{ "key": "title", "en": "…", "ar": "…" }] }`, only the
changed ones. Both languages are needed. `409`: the content is not in review. The audit log keeps
`content.updated`, never the words.

## Setting it up

`TRANSLATE_SERVICE_URL` (empty: off) and `TRANSLATE_TIMEOUT_MS`. The service is internal: browsers
never reach it. `docker-compose.translate.yml` runs it with the real models; without that file it
answers with marked words, for development only.
