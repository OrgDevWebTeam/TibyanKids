# Teacher profile contract (v1.0)

- Owners: Mousa (the API), Osama (the teacher and parent screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-11, for Qussai to agree.
- Code: `apps/api/src/Models/TeacherProfile.js` (fields and limits, `PROFILE_LIMITS`),
  `teacherProfileSchema` in `apps/api/src/validations/teacherValidation.js`, and
  `apps/api/src/teaching/nextFreeSlot.js`.

A teacher fills in a profile that a parent reads before booking a weekly lesson. The parent also
sees the soonest time their child could book with that teacher. The teacher's photo comes later.

## Routes

All under `/api/v1`.

| Route                                           | Who                                | What                                                                         |
| ----------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| `GET /teacher/profile`                          | the teacher                        | their own profile, with empty fields before the first save                   |
| `PUT /teacher/profile`                          | the teacher                        | saves the **whole** profile, lists included; a field left out is saved empty |
| `GET /children/:id/teachers/:teacherId/profile` | the parent of a child with consent | the profile of one of the child's assigned teachers, with `nextFreeSlot`     |

## Fields

| Field            | Type                               | Rule                                                                                     |
| ---------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `id`, `name`     | read only                          | the teacher's user id and name                                                           |
| `timeZone`       | read only                          | from the teacher's weekly hours (`/teacher/availability`), else the platform's time zone |
| `city`           | text                               | at most 60 letters, trimmed                                                              |
| `country`        | two-letter code or `null`          | ISO 3166-1, for example `JO` (`" jo "` is saved as `JO`)                                 |
| `nationality`    | two-letter code or `null`          | as `country`                                                                             |
| `languages`      | list of two-letter codes           | ISO 639-1, for example `ar`, at most 5, each once                                        |
| `subjects`       | list of `{ subject, description }` | `subject` is `quran` or `arabic`, each once; `description` at most 300 letters           |
| `bio`            | text                               | at most 1000 letters                                                                     |
| `experiences`    | list, at most 20                   | `title` and `place` (1 to 100 letters), `from` and `to` as `YYYY-MM`, `current`          |
| `qualifications` | list, at most 20                   | `name` and `institution` (1 to 100 letters)                                              |
| `updatedAt`      | read only                          | the last save, or `null` before the first one                                            |

An experience is either current (`current: true`, `to: null`) or finished (`current: false`, with a
`to` month that is not before `from`). Any other field is refused, in the profile and in each item.

The body of `PUT /teacher/profile` may be up to 32 KB (other routes take 10 KB), because a full
profile in Arabic passes 10 KB.

## The parent's answer

`GET /children/:id/teachers/:teacherId/profile` gives the same fields, plus `nextFreeSlot`: the
soonest weekly time this child could book with this teacher, by the same rules as booking (a start
on the lesson grid, fully inside the teacher's hours, not taken by the teacher or by the child, and
not started yet), in the teacher's time zone. It is `null` when nothing is free.

```json
{
  "status": "success",
  "teacher": {
    "id": "64b000000000000000000001",
    "name": "Ahmad",
    "timeZone": "Asia/Amman",
    "city": "Amman",
    "country": "JO",
    "nationality": "JO",
    "languages": ["ar", "en"],
    "subjects": [{ "subject": "quran", "description": "Tajweed for beginners" }],
    "bio": "Teaching children for ten years",
    "experiences": [
      {
        "title": "Quran teacher",
        "place": "Amman centre",
        "from": "2020-09",
        "to": null,
        "current": true
      }
    ],
    "qualifications": [{ "name": "Ijazah in Hafs", "institution": "Amman centre" }],
    "updatedAt": "2026-12-11T10:00:00.000Z",
    "nextFreeSlot": {
      "weekday": 1,
      "start": "16:00",
      "date": "2026-12-14",
      "startsAt": "2026-12-14T13:00:00.000Z"
    }
  }
}
```

The teacher's own answer (`GET` and `PUT /teacher/profile`) is `{ "status": "success", "profile":
{ ... } }` with the same fields and no `nextFreeSlot`.

## Errors

| Status | When                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------- |
| 400    | invalid input: `errors` lists each problem as `{ field, message }`, for example `experiences.0.to` |
| 401    | no login                                                                                           |
| 403    | the wrong role, or (parent) the child has no active consent                                        |
| 404    | (parent) not the parent's child, or not one of the child's active assigned teachers                |
| 413    | a body over 32 KB                                                                                  |

## Decisions

1. **One `PUT` for the whole profile.** The screen edits the experience and qualification lists in
   place and sends the whole profile on Save. To remove an item, send the list without it.
2. **One place for each fact.** The name stays on the user and the time zone on the teacher's
   hours, so they never disagree.
3. **Parents only see their child's assigned teachers.** There is no public list of teachers; any
   other id is 404, so ids cannot be probed.
4. **Only profile fields leave the server.** No email or account data; taken times never say whose
   they are.
5. **No audit event.** It is the teacher's own public profile, with nothing about a child.
6. **The photo comes later,** reusing the child photo upload (`apps/api/docs/child-photo.md`). It
   will add one field and change nothing else.
