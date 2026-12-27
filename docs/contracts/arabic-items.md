# Arabic items contract (v1.0)

- Owners: Mousa (the API and the screen).
- Status: proposed, for Qussai to agree.
- Design: none from Ola yet; the screen follows the content admin's pages.
- Code: `apps/api/src/features/arabic/controllers/arabicItemController.js`, `apps/api/src/features/arabic/models/ArabicItem.js`,
  `apps/api/src/features/arabic/services/arabicContent.js`, `apps/api/src/features/arabic/services/arabicItems.js`.

The content admin writes Arabic items of their own, added to the app's 68
(`packages/contracts/data/arabic_items.json`: 28 letters, 20 words with their meaning questions,
20 sentences), which cannot change. The rules of each level stay the same; a ready item joins its
level after the others ([arabic-order.md](arabic-order.md)). Content is
reviewed before the content admin adds it: there is no review step in the app.

| Kind             | `content`                                                        | Children get it                                       |
| ---------------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| `letter`         | `{ letter, name: { ar, en } }`                                   | once its name and its sound are uploaded              |
| `word`           | `{ word, meaning: { ar, en }, question?: { choices, answer } }`  | once its voice is approved and its letters are theirs |
| `sentence`       | `{ sentence, gap, wordCode, en }`                                | once its voice is approved and its word is theirs     |
| `letterQuestion` | `{ letterCode, prompt: { ar, en }, choices, answer, audioUrl? }` | with its letter                                       |

`choices` is 2 to 6 `{ id: "a", ar, en }`; `answer` is one of their ids. A word's `question` is
its meaning question (code `M-` and the word's code after `W-`).

The checks of the content file apply to the content with the item added:

- a letter is one Arabic letter (or two written as one, لا) that is not there yet, without vowel marks;
- a word is one Arabic word of the 28 letters, the admin's letters and their vowel marks, at most 30 characters;
- a sentence is 2 to 8 such words, one space apart, at most 80 characters, and its word `gap`
  (from 0) is its word `wordCode` (an app word or the admin's), with at most a tanween alif after it;
- codes are different, and the answer is one of the choices.

The voice is the pet's: made and approved in [arabic-voice.md](arabic-voice.md).

## Routes

All for `content_admin` and `platform_admin` (`staff`), under `/api/v1/content`.

### `GET /arabic-items`

```json
{
  "status": "success",
  "builtIn": {
    "letters": [{ "code": "L-ALIF", "letter": "ا", "name": { "ar": "ألف", "en": "Alif" } }],
    "words": [
      { "code": "W-BAYT", "word": "بَيْت", "meaning": { "ar": "مكان نسكن فيه", "en": "house" } }
    ],
    "sentences": [
      {
        "code": "S-BAYT",
        "sentence": "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ",
        "gap": 2,
        "wordCode": "W-BAYT",
        "en": "I live in a big house."
      }
    ]
  },
  "items": [
    {
      "code": "W-6650A1B2C3D4E5F601234567",
      "kind": "word",
      "content": { "word": "سَمَك", "meaning": { "ar": "يعيش في الماء", "en": "fish" } },
      "voice": null,
      "ready": false,
      "updatedAt": "2026-12-23T10:00:00.000Z"
    }
  ]
}
```

`voice` is `{ text, approvedAt }` once approved. `ready`: children get it.

### `POST /arabic-items`

`{ "kind": "word", "content": { … } }`. `201` with `{ "status": "success", "item": <as above> }`; the
API makes the code. Audited as `arabic_item.saved` (`meta.field`: the code).

### `PUT` and `GET /arabic-items/:code/recordings/:kind`

A letter's recordings (2026-12-25). `:kind` is `name` ("hamza") or `sound` (its sound). PUT takes one file,
`audio`, in a multipart form: mp3, m4a or wav (else 415), at most 1 MB (else 413). It takes the place of the
last one and answers with the item, whose `recordings` is `{ name: true, sound: false }`. GET plays it for
the content admin. Children hear it at `GET /api/v1/arabic/letters/:code/:kind`, as the app's letters, once
the letter is ready. They are kept in the database (`LetterRecording`), so they need no folder.

### `PUT /arabic-items/:code`

`{ "content": { … } }`, the whole content. A new `word` or `sentence` text needs its voice again
(`voice` becomes `null`). A new letter needs its recordings again. It is refused
(`409`) once a child has used it: write a new item instead.

### `DELETE /arabic-items/:code`

Refused (`409`) while a child has used it, a sentence fills its gap with it (a word), or a word is written
with it or a question is about it (a letter). Audited as `arabic_item.deleted`.

| Status | When                                                                      |
| ------ | ------------------------------------------------------------------------- |
| 400    | Not the kind's format, or the content does not fit (the message says why) |
| 404    | Not one of the admin's items (the app's own items cannot change)          |
| 409    | As above                                                                  |

The API reads the items when it starts, every minute and after each change.
