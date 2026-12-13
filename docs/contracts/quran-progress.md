# Quran progress contract (v1.0)

- Owners: Mousa (the API), Osama (the parent's Quran progress tab, SCR-P05), Ola (the design).
- Status: proposed on 2026-12-13, for Qussai to agree.
- Code: `quranProgressController.js` in `apps/api/src/controllers`, the rules in
  `apps/api/src/quran/quranProgress.js`.

## Route

`GET /api/v1/children/:id/quran-progress`, for the child's parent only.

```json
{
  "status": "success",
  "progress": {
    "current": {
      "surah": 112,
      "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" },
      "ayah": 3,
      "ayat": 4,
      "ayatMemorized": 2,
      "percent": 50
    },
    "surahsMemorized": 1,
    "waitingForTeacher": 1,
    "surahs": [
      {
        "surah": 108,
        "name": { "en": "Al-Kawthar", "ar": "الكوثر" },
        "status": "memorized",
        "ayat": 3,
        "ayatMemorized": 3,
        "percent": 100,
        "tries": 5,
        "waitingForTeacher": 0,
        "memorizedAt": "2026-12-10T15:20:00.000Z"
      }
    ],
    "reviews": [
      {
        "surah": 112,
        "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" },
        "ayah": 2,
        "decision": "needs_practice",
        "errors": [{ "wordIndex": 1, "code": "ERR_TAJ_GHONNA_OMIT" }],
        "reviewedAt": "2026-12-12T09:00:00.000Z"
      }
    ]
  }
}
```

| Field               | Notes                                                                               |
| ------------------- | ----------------------------------------------------------------------------------- |
| `current`           | the surah and ayah the child is on; `null` for a child who has not started          |
| `waitingForTeacher` | recordings the AI was not sure about, that no teacher has decided yet               |
| `surahs`            | always the 5 surahs of the prototype, in the order of learning                      |
| `status`            | `not_started`, `in_progress` or `memorized`                                         |
| `tries`             | the child's attempts in the surah                                                   |
| `memorizedAt`       | when the last missing ayah was right; `null` before that                            |
| `reviews`           | the teacher's last 20 decisions, newest first                                       |
| `decision`          | `correct`, `needs_practice` or `poor_audio` (not the child's mistake: record again) |

A recording is counted in `waitingForTeacher` up to 5 minutes after its session ends.

## Errors

400: the id is not an id. 401: not signed in. 403: not a parent, or a child's own login.
404: no such child in this family.

## Decisions

1. **An ayah is memorized from the first time it is right,** by the AI or the teacher. The teacher wins:
   if they say it needs practice, that attempt does not count.
2. **A later mistake does not take an ayah back,** so a child's progress does not fall for trying again.
3. **An ayah the AI was not sure about does not count** until the teacher says it is correct. So a
   finished session can be under 100%.
4. **`percent` is rounded down,** so 100 always means complete.
5. **The parent does not see the quality sample** (accepted ayat a teacher checks for us) as waiting.
6. **To confirm with Mohammad:** that one right recitation is enough to call an ayah memorized.
