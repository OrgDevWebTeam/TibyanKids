# Teacher profile contract (v1.3)

- Owners: Mousa (the API), Osama (the teacher and parent screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-11, for Qussai to agree. v1.1 follows Ola's updated field list.
  v1.2 (2026-12-14) adds the picture and the details of the teacher's card. v1.3 (2026-12-19,
  Mohammad) adds `honorific`, `city`, `country`, `background`, `ageBands` and `teaches`, and
  takes `subjects` out of a qualification: the profile's own `subjects` say what the teacher teaches.
- Code: `apps/api/src/features/teaching/models/TeacherProfile.js` (fields and limits, `PROFILE_LIMITS`),
  `teacherProfileSchema` in `apps/api/src/features/teaching/validation/teacherValidation.js`, and
  `apps/api/src/features/teaching/services/nextFreeSlot.js`.

A teacher fills in a profile that a parent reads before booking a weekly lesson. The parent also
sees the soonest time their child could book with that teacher.

## Routes

All under `/api/v1`.

| Route                                           | Who                                | What                                                                                              |
| ----------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET /teacher/profile`                          | the teacher                        | their own profile, with empty fields before the first save                                        |
| `PUT /teacher/profile`                          | the teacher                        | saves the **whole** profile, lists included; a field left out is saved empty (the name is needed) |
| `GET /children/:id/teachers/:teacherId/profile` | the parent of a child with consent | the profile of a teacher the child can book, with `nextFreeSlot`                                  |
| `GET /families/me/teachers/:teacherId/profile`  | any parent, also with no child yet | the same                                                                                          |

The picture has its own routes, see "The picture" below.

## Fields

| Field               | Type                                              | Rule                                                                                                             |
| ------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`                | read only                                         | the teacher's user id                                                                                            |
| `name`              | text, **required**                                | the full name, 1 to 80 letters, trimmed; saved on the teacher's account                                          |
| `nationality`       | two-letter code or `null`                         | ISO 3166-1, for example `JO` (`" jo "` is saved as `JO`)                                                         |
| `yearsOfExperience` | whole number or `null`                            | years of teaching, 0 to 60                                                                                       |
| `subjects`          | list                                              | `quran` and/or `arabic`, each once                                                                               |
| `honorific`         | `ustadh`, `ustadha` or `null`                     | shown before the name; the parent's page says "he" or "she" by it                                                |
| `city`, `country`   | text up to 100 letters; two-letter code or `null` | where the teacher lives                                                                                          |
| `background`        | text, up to 500 letters                           | the teacher about themselves                                                                                     |
| `ageBands`          | list                                              | the ages they teach: `6-8`, `9-11`, `12-14`, each once, answered youngest first. The web forms need at least one |
| `teaches`           | `{ quran, arabic }`                               | what they teach in each subject on Tibyan, up to 200 letters each                                                |
| `experiences`       | list, at most 20                                  | see below                                                                                                        |
| `qualifications`    | list, at most 20                                  | see below                                                                                                        |
| `hasPhoto`          | read only                                         | `true` when the teacher has a picture                                                                            |
| `updatedAt`         | read only                                         | the last save, or `null` before the first one                                                                    |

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

| Field         | Rule                                |
| ------------- | ----------------------------------- |
| `name`        | the certificate, 1 to 100 letters   |
| `institution` | 1 to 100 letters                    |
| `year`        | a whole year from 1950 to this year |

Any other field is refused, in the profile and in each item.

The body of `PUT /teacher/profile` may be up to 48 KB (other routes take 10 KB): a profile with
every field full in Arabic is about 31 KB.

## The teacher's card

`GET /children/:id/teachers` gives `honorific`, `nationality`, `city`, `country`, `ageBands`,
`yearsOfExperience`, `subjects` and `hasPhoto` of each teacher, for the cards and the filters of "Book a
one-to-one session". They are empty (`null`, `""` or `[]`) until the teacher saves them. Filter in the app: a child has few teachers, and all are in the answer.

## The picture

| Route                                         | Who                                | Answer                                  |
| --------------------------------------------- | ---------------------------------- | --------------------------------------- |
| `PUT /teacher/profile/photo`                  | the teacher                        | 200, saved or replaced                  |
| `GET /teacher/profile/photo`                  | the teacher                        | 200, `image/webp`, 512 by 512           |
| `DELETE /teacher/profile/photo`               | the teacher                        | 204, also when there is none            |
| `GET /children/:id/teachers/:teacherId/photo` | the parent of a child with consent | 200, the picture of an assigned teacher |

- `PUT` takes a multipart form with one file called `photo`: JPEG, PNG or WebP, up to 8 MB.
- Ask for a picture only when `hasPhoto` is `true`, else show the initials. With none: 404.
- `GET` needs the token, so a plain `<img src>` does not work: fetch it and show the answer.
- It is saved apart from the profile. `PUT /teacher/profile` does not take `hasPhoto`, and keeps the
  picture. Uploading one does not change `updatedAt`.
- 400: no file, or not a picture. 413: too large. 429: too many uploads.
- It is closed to the child's own login.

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
    "honorific": "ustadh",
    "nationality": "JO",
    "city": "Irbid",
    "country": "JO",
    "background": "Short, playful lessons.",
    "ageBands": ["6-8", "9-11"],
    "teaches": { "quran": "Tajweed basics and short surahs", "arabic": "" },
    "yearsOfExperience": 8,
    "subjects": ["quran", "arabic"],
    "hasPhoto": true,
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
        "year": 2019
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
| 404    | (parent) not the parent's child, or not an active teacher they can book                            |
| 413    | a body over 48 KB                                                                                  |

## Decisions

1. **One `PUT` for the whole profile.** The screen adds, edits and deletes experiences and
   qualifications in place and sends the whole profile on Save. To delete an item, send the list
   without it.
2. **One place for each fact.** The name is saved on the teacher's account, together with the
   profile (both or neither). The time zone is a teacher setting, not part of the profile.
3. **Parents see the teachers they can book:** their child's own, and every active teacher with weekly
   hours, also before they have a child. The list needs a parent's login; any other id is 404, so ids
   cannot be probed.
4. **Only profile fields leave the server.** No email or account data; taken times never say whose
   they are.
5. **No audit event.** It is the teacher's own public profile, with nothing about a child.
6. **Chosen for Ola's v1.1 list, confirmed by Osama on 2026-12-12:** the teacher can edit their name;
   experience dates are months (`2020-09`); `location` and `taught` are free text.
7. **The picture** (v1.2) reuses the child photo upload (`apps/api/docs/child-photo.md`): cropped, its
   metadata removed, encrypted, and never served from a public address. The design shows initials only,
   so Ola should confirm where it goes.
