# Recitation review contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design, section 11).
- Status: proposed on 2026-12-15, for Qussai to agree. `confidence`, `aiChecked` and
  `earlierAttempts` are new. The rest already worked and had no contract.
- Code: `apps/api/src/features/teaching/controllers/teacherNoteController.js`.

## Who reviews a child

One teacher reviews a child's recitations and one their Arabic reading, often the same one
(`apps/api/src/features/teaching/services/reviewTeacher.js`, Mohammad, 2026-12-19). For each subject, only teachers who
give it count; one who has not said which gives both:

1. **The first teacher** the child had a one-to-one session with. The child becomes their student the
   moment that session starts (`assignAtStart.js`), not when it is booked.
2. **Or the one the parent chooses** among the child's teachers, each from a first session too. What
   waits for a review moves to the new teacher. When that teacher no longer has the child: rule 1.
3. **A child without a teacher of the subject:** the active teachers who give it and whose weekly hours
   were on when the recording was made (Mohammad, 2026-12-25). They are told, and find it in their queue.
   When nobody was available, every active teacher of the subject finds it, so it is not lost.
   `child` and `childId` are `null`: the teacher is not told who it is. Opening it
   (`GET /teacher/notes/:noteId`) keeps it for that teacher for 30 minutes; for the others it is 404.
   Only while its recording is kept and `TEACHER_RECORDING_ACCESS` is on, and never for a teacher who
   had the child before.

| Route                                                       | Answer                                                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /children/:id/review-teacher`                          | `{ subjects: { quran: { reviewTeacherId, teachers: [{ id, name }] }, arabic: { … } } }`            |
| `PUT /children/:id/review-teacher` `{ subject, teacherId }` | the same; 404 when not one of the child's teachers, 409 when the teacher does not give the subject |

A plan can leave teacher review out ([limits](admin-plans.md#limits)): then nothing is sent to a teacher, and no recording is
kept for one.

## Arabic reading

A word or a sentence the child read 3 times with no right reading goes to the teacher
(`apps/api/src/features/arabic/services/arabicReviews.js`). Only the recording of the third try is kept, 14 days, and
only while `TEACHER_RECORDING_ACCESS` is on; otherwise there is no review.

- `source`: `unsure_reading` (the AI was not sure, or did not answer) or `reading_limit` (it was wrong).
- The note has `subject: "arabic"` and `reading: { stage, text }`, `stage` `words` or `sentences`.
  `surah`, `ayah` and `level` are `null`, and `findings` is empty. Every other note has
  `subject: "quran"` and `reading: null`.
- The decisions are the same, without `errors` (400). `correct` counts the item as read; after
  `poor_audio` the try does not count, so the child can read it again.
- **The parent:** `GET /children/:id/arabic-reviews` (not for the child's own login) answers
  `{ waiting: [{ id, stage, text, recordedAt }], reviews: [{ id, stage, text, decision, comment,
teacherName, reviewedAt }] }`, newest first, at most 20 each.

## One note

`GET /api/v1/teacher/notes/:noteId`, only for the teacher who reviews it. The fields that
help the teacher decide:

```json
{
  "level": "beginner",
  "aiChecked": true,
  "findings": [
    { "wordIndex": 2, "category": "tajweed", "code": "ERR_TAJ_GHUNNAH", "confidence": 0.4 }
  ],
  "earlierAttempts": [
    {
      "at": "2026-12-14T09:00:00.000Z",
      "decision": "error",
      "decidedBy": "ai",
      "findings": [{ "wordIndex": 2, "category": "tajweed", "code": "ERR_TAJ_GHUNNAH" }]
    }
  ]
}
```

| Field             | Meaning                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `confidence`      | how sure the AI was of this one mistake, 0 to 1. There is no number for the whole recitation             |
| `aiChecked`       | `false`: the AI service failed, so "no findings" does not mean "no mistakes". `null`: no recitation here |
| `earlierAttempts` | the child's last 5 tries of the same ayah before this one, newest first                                  |
| `decision`        | `accepted`, `error`, `uncertain`, or `poor_audio` (a teacher could not judge it)                         |
| `decidedBy`       | `teacher` when a teacher decided (with their own mistakes), `ai`, or `null` when nothing was checked     |

The recording is kept 14 days (`apps/api/docs/audio-retention.md`); `POST
/teacher/notes/:noteId/recording-link` gives a link to play it. The decision is sent with
`POST /teacher/notes/:noteId/decision` and `{ decision, errors?, comment? }`,
or as multipart with the teacher's voice in `audio` ([quran-progress.md](quran-progress.md#the-teachers-comment)). The
note then has `voice`, and `GET /teacher/notes/:noteId/voice` plays it. The parent's Arabic reviews have `attemptId`
and `voice` too.
