# Teacher profile contract (v1.1)

- Owners: Mousa (the API), Osama (the teacher and parent screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-11, for Qussai to agree. v1.1 follows Ola's updated field list.
- Code: `apps/api/src/Models/TeacherProfile.js` (fields and limits, `PROFILE_LIMITS`),
  `teacherProfileSchema` in `apps/api/src/validations/teacherValidation.js`, and
  `apps/api/src/teaching/nextFreeSlot.js`.

A teacher fills in a profile that a parent reads before booking a weekly lesson. The parent also
sees the soonest time their child could book with that teacher. The teacher's photo comes later.

## Routes

All under `/api/v1`.

| Route                                           | Who                                | What                                                                                              |
| ----------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET /teacher/profile`                          | the teacher                        | their own profile, with empty fields before the first save                                        |
| `PUT /teacher/profile`                          | the teacher                        | saves the **whole** profile, lists included; a field left out is saved empty (the name is needed) |
| `GET /children/:id/teachers/:teacherId/profile` | the parent of a child with consent | the profile of one of the child's assigned teachers, with `nextFreeSlot`                          |

## Fields

| Field               | Type                      | Rule                                                                    |
| ------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `id`                | read only                 | the teacher's user id                                                   |
| `name`              | text, **required**        | the full name, 1 to 80 letters, trimmed; saved on the teacher's account |
| `nationality`       | two-letter code or `null` | ISO 3166-1, for example `JO` (`" jo "` is saved as `JO`)                |
| `yearsOfExperience` | whole number or `null`    | years of teaching, 0 to 60                                              |
| `subjects`          | list                      | `quran` and/or `arabic`, each once                                      |
| `experiences`       | list, at most 20          | see below                                                               |
| `qualifications`    | list, at most 20          | see below                                                               |
| `updatedAt`         | read only                 | the last save, or `null` before the first one                           |

An **experience**:

| Field          | Rule                                                        |
| -------------- | ----------------------------------------------------------- |
| `title`        | the job title, 1 to 100 letters                             |
| `organization` | the school or organisation, 1 to 100 letters                |
| `location`     | free text, for example `Amman, Jordan`, up to 100 letters   |
| `from`, `to`   | months as `YYYY-MM`                                         |
| `current`      | still teaching there                                        |
| `taught`       | what the teacher taught there, free text, up to 200 letters |

An experience is either current (`current: true`, `to: null`) or finished (`current: false`, with a
`to` month that is not before `from`).

A **qualification**:

| Field         | Rule                                                                                     |
| ------------- | ---------------------------------------------------------------------------------------- |
| `name`        | the certificate, 1 to 100 letters                                                        |
| `institution` | 1 to 100 letters                                                                         |
| `year`        | a whole year from 1950 to this year                                                      |
| `subjects`    | what it qualifies the teacher to teach: `quran` and/or `arabic`, at least one, each once |

Any other field is refused, in the profile and in each item.

The body of `PUT /teacher/profile` may be up to 48 KB (other routes take 10 KB): a profile with
every field full in Arabic is about 31 KB.

## The parent's answer

`GET /children/:id/teachers/:teacherId/profile` gives the same fields, plus `nextFreeSlot`: the
soonest weekly time this child could book with this teacher, by the same rules as booking (a start
on the lesson grid, fully inside the teacher's hours, not taken by the teacher or by the child, and
not started yet). `weekday` and `start` are in the slot's `timeZone`, the teacher's. It is `null`
when nothing is free.

```json
{
  "status": "success",
  "teacher": {
    "id": "64b000000000000000000001",
    "name": "Ahmad Saleh",
    "nationality": "JO",
    "yearsOfExperience": 8,
    "subjects": ["quran", "arabic"],
    "experiences": [
      {
        "title": "Quran teacher",
        "organization": "Al-Noor School",
        "location": "Amman, Jordan",
        "from": "2020-09",
        "to": null,
        "current": true,
        "taught": "Tajweed and memorisation for ages 6-10"
      }
    ],
    "qualifications": [
      {
        "name": "Ijazah in Hafs",
        "institution": "Amman centre",
        "year": 2019,
        "subjects": ["quran"]
      }
    ],
    "updatedAt": "2026-12-11T10:00:00.000Z",
    "nextFreeSlot": {
      "weekday": 1,
      "start": "16:00",
      "timeZone": "Asia/Amman",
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
| 413    | a body over 48 KB                                                                                  |

## Decisions

1. **One `PUT` for the whole profile.** The screen adds, edits and deletes experiences and
   qualifications in place and sends the whole profile on Save. To delete an item, send the list
   without it.
2. **One place for each fact.** The name is saved on the teacher's account, together with the
   profile (both or neither). The time zone is a teacher setting, not part of the profile.
3. **Parents only see their child's assigned teachers.** There is no public list of teachers; any
   other id is 404, so ids cannot be probed.
4. **Only profile fields leave the server.** No email or account data; taken times never say whose
   they are.
5. **No audit event.** It is the teacher's own public profile, with nothing about a child.
6. **Chosen for Ola's v1.1 list, confirmed by Osama on 2026-12-12:** the teacher can edit their name;
   experience dates are months (`2020-09`); `location` and `taught` are free text.
7. **The photo comes later,** reusing the child photo upload (`apps/api/docs/child-photo.md`). It
   will add one field and change nothing else.
