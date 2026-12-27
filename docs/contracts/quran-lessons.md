# Quran lessons contract (v1.0 proposal)

- Owners: Qussai (the API and the child's screen); the teacher panel team (the teacher's screen).
- Status: proposed on 2026-12-20.
- Code: `apps/api/src/features/quran/services/quranLessons.js` (the rules), `apps/api/src/features/quran/services/childLesson.js`,
  `apps/api/src/features/quran/models/QuranLesson.js`, `apps/api/src/features/quran/controllers/quranLessonController.js`.

A child gets **the Quran lessons of their level one after the other**. A lesson is the next day of the
Content admin's plan of the child's level (see "The Content admin" below), and never crosses into
another surah. The child cannot repeat a finished lesson or skip one, and since
2026-12-25 (Mohammad) a teacher cannot give one again. One given again before that still opens
(`status: "waiting"`, `repeat: true`).

## The rules

1. **A lesson is a day of the plan:** the content admin sets each day's ayat (1 to 20, one surah).
   Without a plan, a lesson is the next 5 ayat of the app's ayat, stopping at the end of a surah.
2. **The next lesson** is the plan's day after the one holding the last ayah of the last finished
   lesson. A lesson the teacher gave again does not move the child on. When the plan changed and
   that ayah is in none of its days, the child starts the plan again from its first day.
3. **Go on where you stopped:** a lesson is open until its session reaches its last ayah. Leaving
   the session, or its time running out, keeps the lesson open: the next session goes on from
   the ayah the child was on, the same day or later.
4. **No daily limit** (Mohammad, 2026-12-26; it was one a day): once a lesson is done, the next one opens.
   Only the plan's minutes on the Quran planet stop the child ([limits](admin-plans.md#limits)).
5. **Wrong ayat move on:** after the third try of an ayah, the session moves on, and the ayah goes
   to the teacher (`forTeacher`). The lesson is still done when the last ayah is reached. On a plan
   without teacher review the session has `teacherReview: false`: no note is made, and the pet does not
   say that a teacher will help.
6. **The end of the plan:** after the plan's last lesson, only ayat that are not finished open again: those
   a teacher marked wrong, and those of days the content admin added since. So the level can reach
   100%. Then there is no next lesson: the child waits for
   the teacher, who confirms the next level (`/teacher/children/:childId/level-up`).

## The child's session

`POST /api/v1/children/:childId/quran-sessions` and `POST .../quran-sessions/continue` open a
session of the lesson, whatever `surah` is asked for. The session carries the lesson's ayat as
`firstAyah` and `lastAyah`.

When there is no lesson now, both answer 409 with an `error` the app shows:

| `error`     | Why                              | The child sees               |
| ----------- | -------------------------------- | ---------------------------- |
| `plan_done` | Every lesson of the plan is done | "You finished every lesson!" |

The celebration after a lesson has no "Continue": opening the planet again opens the next lesson.

## The teacher

Only for the child's assigned teacher; another teacher gets 404.

`GET /api/v1/teacher/children/:childId/quran-lessons` gives the last 10 lessons, newest first. It
needs the teacher's reason to open the child's progress, as the level-up does.

```json
{
  "status": "success",
  "lessons": [
    {
      "id": "…",
      "level": "beginner",
      "surah": 1,
      "fromAyah": 6,
      "toAyah": 7,
      "status": "open",
      "day": "2026-12-20",
      "doneAt": null,
      "repeat": false
    }
  ]
}
```

`status` is `waiting` (given again before 2026-12-25, not opened yet), `open` or `done`.

## The Content admin

The Content admin plans each level day by day (2026-12-23). Every route is for `content_admin` and
`platform_admin`; saving and clearing write the audit events `quran_plan.saved` and
`quran_plan.cleared`.

| Route                                       | Body                | Answer                    |
| ------------------------------------------- | ------------------- | ------------------------- |
| `GET /api/v1/content/quran-plans`           | none                | `plans`: the three levels |
| `PUT /api/v1/content/quran-plans/:level`    | `{ "days": [...] }` | `plan`: the level's plan  |
| `DELETE /api/v1/content/quran-plans/:level` | none                | `plan`, with `days: null` |

```json
{
  "level": "beginner",
  "days": [
    { "surah": 112, "fromAyah": 1, "toAyah": 2 },
    { "surah": 1, "fromAyah": 1, "toAyah": 4 }
  ],
  "updatedAt": "2026-12-23T10:00:00.000Z"
}
```

- `:level` is `beginner`, `intermediate` or `advanced`; any other word is a 404.
- `days`: 1 to 365 days, in order. Each day is a range of ayat of one surah the app has, 1 to 20
  ayat. An ayah in two days is a 400 (`Day 2: ayah 1:3 is already in the plan`). `days` is null
  where the level has no plan.
- The number of days is the number of days the admin adds: there is no other setting.

Plans saved before 2026-12-23 (one surah range and `ayatPerLesson`) are turned into the same days by
`apps/api/scripts/migrate-plans-to-days.js`, so a child keeps their place.
