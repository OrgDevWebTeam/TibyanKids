# Reference recitations contract (v1.0)

- Owners: Mousa (the API and the screen), Qussai (the AI check).
- Status: proposed, for Qussai to agree.
- Design: none from Ola yet; the screen follows the content admin's pages.
- Code: `apps/api/src/features/quran/controllers/referenceRecitationController.js`,
  `apps/api/src/features/quran/models/ReferenceRecitation.js`, `apps/api/src/features/quran/services/referenceUploads.js`,
  `services/ai/app/reference_check.py`.

The content admin uploads the reciter's (Husary's) recitation of a surah, one mp3 per ayah. The
licence of the recitation covers the whole Quran. The text of every ayah is in the app already
(`packages/contracts/data/quran_text.json`, Tanzil Uthmani 1.1, CC BY 3.0, unchanged). A surah joins
the app's ayat once every one of its ayat has a file that passed its check. From then on it can be
chosen in a Quran plan ([quran-lessons.md](quran-lessons.md)), children recite it, and the AI checks
them with its word timings.

The 5 surahs of the prototype (1, 108, 112, 113, 114) come with the app and cannot be uploaded.

## The check

The AI service checks each file before anything is kept (`POST /v1/reference/check`):

1. The file is decoded; more than 30 seconds is `TOO_LONG`.
2. whisper-quran must hear the ayah's words, in order. Other words are `WORDS_DIFFER`, with the
   numbers of the ayah's words that differ. A recognition that never ends is `NOT_UNDERSTOOD`.
3. quran-muaalem's forced alignment gives when each word is said (the method that made the
   prototype's timings; on the 25 prototype files it gives exactly the timings in use). A file too
   short for the ayah's sounds is `ALIGN_FAILED`.

A file that cannot be read at all is `UNREADABLE` (from the API). A file that did not pass changes
nothing. The admin listens to each word of a file that passed and uploads it again if a word sounds
cut.

## Routes

All for `content_admin` and `platform_admin` (`staff`), under `/api/v1/content`.

### `GET /reference-surahs`

```json
{
  "status": "success",
  "surahs": [
    {
      "surah": 103,
      "nameAr": "العصر",
      "nameEn": "Al-Asr",
      "ayat": 3,
      "uploaded": 1,
      "bundled": false,
      "inApp": false
    }
  ]
}
```

All 114 surahs. `uploaded` is the ayat with a file (all of them for a bundled surah). `inApp`: its
ayat are the app's.

### `GET /reference-surahs/:surah`

```json
{
  "status": "success",
  "surah": {
    "surah": 103,
    "nameAr": "العصر",
    "nameEn": "Al-Asr",
    "bundled": false,
    "inApp": false,
    "ayat": [
      {
        "ayah": 1,
        "text": "وَٱلْعَصْرِ",
        "words": [{ "position": 1, "text": "وَٱلْعَصْرِ", "startMs": 0, "endMs": 900 }],
        "hasFile": true,
        "durationMs": 1400,
        "uploadedAt": "2026-12-23T10:00:00.000Z",
        "audioUrl": "/api/v1/quran/ayat/103/1/audio"
      }
    ]
  }
}
```

An ayah without a file has `hasFile: false` and `null` timings, `durationMs`, `uploadedAt` and
`audioUrl`. `audioUrl` is `null` too while `REFERENCE_AUDIO_DIR` is not set. The address plays the
file with no sign-in, as the prototype's do, also before the surah is complete.

### `PUT /reference-surahs/:surah/ayat/:ayah`

`multipart/form-data` with one `audio` file: an mp3 (`audio/mpeg`) of at most 10 MB.

- `200`: `{ "status": "success", "ayah": <as above>, "surahInApp": true }`. The file is kept as
  `SSSAAA.mp3` in `REFERENCE_AUDIO_DIR` (replacing the ayah's earlier file) with its timings, and
  audited as `reference_recitation.uploaded` (`meta.field`: `"103:1"`).
- `422`: `{ "status": "fail", "problem": "WORDS_DIFFER", "wordsDiffer": [2, 3], "durationMs": 2000 }`.
  `problem` is one of `TOO_LONG`, `WORDS_DIFFER`, `NOT_UNDERSTOOD`, `ALIGN_FAILED`, `UNREADABLE`.

| Status | When                                                        |
| ------ | ----------------------------------------------------------- |
| 400    | No file                                                     |
| 404    | Not a surah (1–114) or not one of its ayat                  |
| 409    | A surah that comes with the app                             |
| 413    | A file over 10 MB                                           |
| 415    | Not an mp3                                                  |
| 503    | `REFERENCE_AUDIO_DIR` is not set, or the AI service is down |

The API reads the uploaded surahs when it starts and every minute (`src/features/quran/services/referenceUploads.js`),
and right after an upload. Since only complete surahs are used, a surah whose files are being
replaced keeps working with the files and timings it has.
