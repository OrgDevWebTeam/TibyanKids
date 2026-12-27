# My students contract (v1.0)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-15, for Qussai to agree. The last three fields are new.
- Code: `listMyChildren` in `apps/api/src/features/teaching/controllers/teacherController.js`, and
  `apps/api/src/features/teaching/services/studentSummaries.js`.

`GET /api/v1/teacher/children`, for a signed-in teacher: the children assigned to them now.

```json
{
  "status": "success",
  "children": [
    {
      "id": "665f1c2ab7e4d20012a3b4c5",
      "name": "Layla",
      "nickname": null,
      "ageBand": "6-8",
      "level": "intermediate",
      "quranLevel": 1,
      "arabicLevel": 2,
      "current": { "surah": 112, "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" }, "ayah": 3 },
      "lastReview": {
        "surah": 112,
        "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" },
        "ayah": 2,
        "decision": "needs_practice",
        "reviewedAt": "2026-12-01T09:00:00.000Z"
      },
      "messagesSent": 3
    }
  ]
}
```

| Field          | Meaning                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------- |
| `current`      | where the child is, by the same rule as the parent's Quran progress. `null`: not started      |
| `lastReview`   | the newest decided recitation, by any of the child's teachers. `null`: none yet               |
| `decision`     | `correct`, `needs_practice` or `poor_audio`                                                   |
| `messagesSent` | how many messages this teacher wrote to the parent: the design's "Session notes · 3 from you" |

A child whose consent is withdrawn, whose family is suspended or whose assignment ended is not in the
list. The comment of a review is not here: it is in `GET /teacher/notes`.

## When the platform asks for a reason

While a Platform Admin has "Ask for a reason to open child data" on, a child's progress is left out
until the teacher gives one with `POST /teacher/children/:childId/access`: see "Reason for child data"
in [admin-settings.md](admin-settings.md).

## Shared student level

An actively assigned teacher can send `PATCH /api/v1/teacher/children/:childId/level`
with exactly one field, for example `{"level":"intermediate"}`. Allowed names are
`beginner`, `intermediate` and `advanced`. The response includes the saved `level`.
The change and its `child.level_assigned` audit event are transactional.

The roster, teacher detail and child's own profile use the same `Child.level`. Before a
saved level exists, they use the placement result or null if neither track is placed.
Setting `levelReachedAt` protects the teacher's choice from subsequent placement tests.
The numeric track scores remain inputs to progression. Existing level advancement still applies.

## Memorized surahs

Only a teacher who has the child as a student and gives the Quran (one who has not said which subject gives
both). Another teacher gets 404, one who gives only Arabic 403 with `error: "not_quran_teacher"`.

| Route                                                                    | Answer                                                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `GET /teacher/children/:childId/memorized-surahs`                        | `{ surahs: [{ surah, name: { en, ar }, ayat, ayatRight, memorized }] }` |
| `PUT /teacher/children/:childId/memorized-surahs/:surah` `{ memorized }` | `{ surah, memorized }`; 404 for a surah the app does not have           |

The surahs are those of the Quran planet, as the content admin has them on Planets Content (uploaded ones
too) and in that order. `ayatRight` counts the ayahs the child recited right, to help the teacher decide. Each change is audited as
`child.surah_memorized`. The parent sees the marked surahs in Quran progress.
