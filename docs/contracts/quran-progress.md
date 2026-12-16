# Quran progress contract (v1.2 proposal)

- Owners: Mousa (the API), Osama (the parent's Quran progress tab, SCR-P05), Ola (the design).
- Status: proposed on 2026-12-13, for Qussai to agree. v1.1 (2026-12-14) adds `waiting`, the
  teacher's name and their comment. Nothing from v1.0 was removed or renamed.
- Code: `quranProgressController.js` in `apps/api/src/controllers`, the rules in
  `apps/api/src/quran/quranProgress.js`.

## v1.2 additions

All v1.1 fields remain. `progress.practice` contains saved attempts for the current ayah
of the active, unexpired session, newest first by attempt time. It is empty when no eligible
attempt remains. Each item has this shape.

```ts
type Practice = {
  attemptId: string;
  ayah: number;
  recordedAt: string; // ISO 8601
  triesLeft: number;
  hasRecording: false;
};
```

Only attempts counted in the session with an error and no teacher decision are listed.
`triesLeft` is the current remaining allowance for that ayah, shared by all its rows.
The session rules count unclear tries too, but those have no saved attempt ID and get no row.
A teacher's historical `needs_practice` decision does not grant extra tries.

Under decisions 7 and 8, `waiting[].about` is always null and both lists return
`hasRecording: false`. Every review has `voice: null` while review audio is unsupported.

## Route

`GET /api/v1/children/:id/quran-progress`, for the parent or the child's own QR login. A QR login requires active consent and receives an empty `reviews` array to keep teacher feedback for the parent private.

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
    "waiting": [
      {
        "attemptId": "693d4c1ab7e4d3a1c0f9e8d7",
        "surah": 112,
        "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" },
        "ayah": 3,
        "recordedAt": "2026-12-14T15:20:00.000Z",
        "reason": "ai_unsure",
        "status": "waiting",
        "about": null,
        "hasRecording": false
      }
    ],
    "practice": [],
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
        "comment": "Great effort. Repeat the second word slowly.",
        "teacher": { "id": "665f1c2ab7e4d3a1c0f9e8d7", "name": "Maryam" },
        "voice": null,
        "reviewedAt": "2026-12-12T09:00:00.000Z"
      }
    ]
  }
}
```

| Field               | Notes                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------- |
| `current`           | the surah and ayah the child is on; `null` for a child who has not started               |
| `waitingForTeacher` | recordings the AI was not sure about, that no teacher has decided yet                    |
| `waiting`           | those recitations, newest first, at most 20. `waitingForTeacher` counts them all         |
| `recordedAt`        | when the child recited it                                                                |
| `reason`            | `ai_unsure` (the AI listened and was not sure) or `not_checked` (the AI was not working) |
| `surahs`            | always the 5 surahs of the prototype, in the order of learning                           |
| `status`            | `not_started`, `in_progress` or `memorized`                                              |
| `tries`             | the child's attempts in the surah                                                        |
| `memorizedAt`       | when the last missing ayah was right; `null` before that                                 |
| `reviews`           | the teacher's last 20 decisions, newest first                                            |
| `decision`          | `correct`, `needs_practice` or `poor_audio` (not the child's mistake: record again)      |
| `comment`           | what the teacher wrote for the parent, or `null`                                         |
| `teacher`           | who decided; `null` when the account no longer exists. Never their email                 |

A recording is counted in `waitingForTeacher` up to 5 minutes after its session ends.

## The teacher's comment

`POST /api/v1/teacher/notes/:noteId/decision` takes an optional `comment` with the decision:

```json
{ "decision": "needs_practice", "comment": "Great effort. Repeat the second word slowly." }
```

- Up to 500 characters, text only. An empty one is saved as `null`.
- It is saved once, with the decision, and cannot be changed (409).
- 400 for a note with no `attemptId` (a session that ran out of time): the parent never sees those,
  so hide the box there.
- The teacher's notes (`GET /teacher/notes` and `GET /teacher/notes/:noteId`) have `comment` too.

## Errors

400: the id is not an id. 401: not signed in. 403: unauthorized role, another child or missing QR consent.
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
7. **There is nothing to play.** Children's recordings are never saved (Mohammad, 2026-12-14), so
   `attemptId` is only a key for the list. Do not show a play button.
8. **The parent does not see which mistakes the AI suspects** in a waiting recitation, because nobody
   has confirmed them.
9. **The comment is about a child,** so it is never copied to the audit log, a notification or the AI
   export. It is in the family's data export and is deleted with the child. Any teacher assigned to
   the child now can read it.

## Open questions (Mohammad)

1. How does a teacher decide an ayah they cannot hear? Proposed: the child recites it again in the
   next lesson.
2. May a teacher leave a voice comment? It is an adult's voice, but it uses the same storage setting.
