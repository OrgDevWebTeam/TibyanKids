# Teacher dashboard contract (v1.0)

- Owners: Mousa (the API and the screen), Ola (the design).
- Status: proposed on 2026-12-15, for Qussai to agree.
- Design: Figma "tibyan v2", page Teacher dashboard, 13 · Dashboard (teacher home).
- Code: `apps/api/src/features/teaching/controllers/teacherDashboardController.js`; the replies come from
  `parentReplies` in `apps/api/src/features/teaching/controllers/messageController.js`, the same as `GET /teacher/messages`.

`GET /api/v1/teacher/dashboard`, for a signed-in teacher: their home in one request.

```json
{
  "status": "success",
  "timeZone": "Asia/Amman",
  "today": "2026-12-03",
  "counts": {
    "sessionsToday": 2,
    "sessionsThisWeek": 5,
    "recitations": 3,
    "newReplies": 2,
    "openMinutes": 1080,
    "students": 6
  },
  "sessions": [
    {
      "kind": "one_to_one",
      "id": "665f1c2ab7e4d20012a3b4c9",
      "date": "2026-12-03",
      "start": "17:00",
      "end": "17:30",
      "startsAt": "2026-12-03T14:00:00.000Z",
      "endsAt": "2026-12-03T14:30:00.000Z",
      "topic": "Surah Al-Fil",
      "child": { "id": "665f1c2ab7e4d20012a3b4c5", "name": "Layla", "nickname": null }
    }
  ],
  "recitations": [
    {
      "id": "665f1c2ab7e4d20012a3b4d1",
      "source": "uncertain_ayah",
      "surah": 112,
      "ayah": 3,
      "createdAt": "2026-12-03T13:12:00.000Z",
      "child": { "id": "665f1c2ab7e4d20012a3b4c5", "name": "Layla", "nickname": null }
    }
  ],
  "replies": [
    {
      "child": { "id": "665f1c2ab7e4d20012a3b4c7", "name": "Sara", "nickname": null },
      "unread": 1,
      "message": {
        "id": "665f1c2ab7e4d20012a3b4e2",
        "from": "parent",
        "text": "Thank you, Ustadha! We practised the madd tonight.",
        "voice": null,
        "readAt": null,
        "createdAt": "2026-12-02T16:02:00.000Z"
      }
    }
  ]
}
```

The child in each item is the limited view a teacher gets everywhere (`teacherView`): also
`ageBand`, `quranLevel` and `arabicLevel`, never the date of birth, photo or family.

| Field                     | Meaning                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `today`                   | the day in `timeZone` (the platform's time zone for now), `YYYY-MM-DD`                                          |
| `sessions`                | the lessons of `today` and the 6 days after it that have not ended, soonest first                               |
| `kind`                    | `one_to_one` (a weekly booking; `id` is the booking) or `group` (`id` is the group session, `child` is `null`)  |
| `start`, `end`            | `HH:MM` in `timeZone`; `startsAt`, `endsAt` are the instants                                                    |
| `topic`                   | one-to-one: the teacher's topic for that date, else the parent's, else `null`. Group: the session's title       |
| `counts.sessionsToday`    | the `sessions` on `today`                                                                                       |
| `counts.sessionsThisWeek` | all the `sessions`                                                                                              |
| `recitations`             | the 3 oldest open notes with a recording to listen to (`uncertain_ayah`, `retry_limit`): the Waiting list's top |
| `counts.recitations`      | all of them                                                                                                     |
| `replies`                 | the 2 newest: the newest parent message of each child, as in `GET /teacher/messages`                            |
| `counts.newReplies`       | the unread parent messages, of every child                                                                      |
| `counts.openMinutes`      | the minutes of the weekly hours that no weekly lesson takes                                                     |
| `counts.students`         | the children assigned to the teacher now                                                                        |

A child whose consent is withdrawn, whose family is suspended or whose assignment ended is never in
it. A reply needs the child's consent to be active, as in `GET /teacher/messages`.

Not in the API yet (the design shows them):

- "Sara's mother": the API does not know if a parent is the mother or the father. The screen says
  "Sara's parent".

Left out on purpose: the design's "Requested by parent" and "Requested by child" recitations.
Parents and children cannot ask for a review; only the AI sends one (Mohammad, 2026-12-16).
