# Where the web app, the design and the API do not match

- Checked on 2026-12-14: the API on `feature/teacher-profile`, the web app on
  `feat/web-growth-period-child-address`, and the teacher's screens in the design "tibyan v2".
- Every address the web app calls exists in the API. The differences are below.

## 1. Broken now (web)

**The teacher cannot save their profile.** `apps/web/src/lib/api/teacher-profile.ts` still uses v1.0 of
the contract, and the API refuses unknown fields (400). The fields today are in
`docs/contracts/teacher-profile.md`:

| The web sends                                         | The API takes                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| no `name`                                             | `name`, required                                                       |
| `city`, `country`, `languages`, `bio`                 | removed: do not send them                                              |
| no `yearsOfExperience`                                | `yearsOfExperience`, 0 to 60 or `null`                                 |
| `subjects: [{ subject, description }]`                | `subjects: ["quran", "arabic"]`                                        |
| experience: `title`, `place`, `from`, `to`, `current` | `title`, `organization`, `location`, `from`, `to`, `current`, `taught` |
| qualification: `name`, `institution`                  | `name`, `institution`, `year`, `subjects`                              |

## 2. The API is ready, the web does not use it

### Teacher

| What                                                                                              | Address                                                                            |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Google Meet link of a lesson** (the most important)                                             | `PUT /teacher/bookings/:bookingId/meeting-link`                                    |
| Join a lesson                                                                                     | `POST /teacher/bookings/:bookingId/room`                                           |
| The topic of one lesson                                                                           | `PUT /teacher/bookings/:bookingId/lessons/:date/topic`                             |
| Cancel one lesson only                                                                            | `PATCH /teacher/bookings/:bookingId/lessons/:date/cancel`                          |
| Group sessions                                                                                    | `/teacher/group-sessions`                                                          |
| Messages with the parent (text works, voice is off)                                               | `/teacher/children/:childId/messages`                                              |
| The Notifications page (the bell already works)                                                   | `GET /notifications`                                                               |
| "Mark all as read" (after this branch is merged)                                                  | `PATCH /notifications/read`                                                        |
| The new notices: new lesson, session tomorrow, recitation to review (after this branch is merged) | `lesson_booked`, `lesson_tomorrow`, `recitation_to_review` in `GET /notifications` |
| My students                                                                                       | `GET /teacher/children`, `GET /teacher/children/:childId`                          |
| The surah, last review and messages of each student (after this branch is merged)                 | `current`, `lastReview`, `messagesSent` in `GET /teacher/children`                 |
| Teacher home: replies from parents (after this branch is merged)                                  | `GET /teacher/messages`                                                            |
| What the AI suspects in a recitation                                                              | `findings` and `level` in `GET /teacher/notes/:noteId`                             |
| How sure the AI was, and the earlier tries of the ayah (after this branch is merged)              | `confidence`, `aiChecked`, `earlierAttempts` in `GET /teacher/notes/:noteId`       |
| The comment and the mistakes in a review                                                          | `comment` and `errors` in `POST /teacher/notes/:noteId/decision`                   |
| Confirm the next Quran or Arabic level (`track`: `quran`, the default, or `arabic`)               | `/teacher/children/:childId/level-up`                                              |
| The teacher's picture (after this branch is merged)                                               | `/teacher/profile/photo`                                                           |

### Parent

| What                                                         | Address                                       |
| ------------------------------------------------------------ | --------------------------------------------- |
| The teacher's card and filters (after this branch is merged) | `GET /children/:id/teachers`                  |
| The teacher's picture (after this branch is merged)          | `GET /children/:id/teachers/:teacherId/photo` |
| Group sessions and their seats                               | `/children/:id/group-sessions`                |
| Download the family's data                                   | `GET /families/me/export`                     |
| Past sessions (after this branch is merged)                  | `GET /children/:id/sessions/past`             |
| Free times in the family's time zone                         | `freeSlots` in `GET /children/:id/teachers`   |

### Child

Rewards (`GET /children/:id/rewards`), the Arabic track (`/children/:id/arabic`), and the child's own
answer to a task (`POST /children/:id/tasks/:assignmentId/reflect`).

### Admin and content team

Reported content (`/content/reports`), the content editor and review (`/content`), competencies
(`/curriculum/competencies`), the weekly value (`/content/weekly-value`) and the AI numbers
(`GET /admin/ai-stats`). The audit log page has no label for 12 newer events, such as
`child.signed_in`, `content.approved` and `group_session.cancelled`.

## 3. In the design, missing in the API

| #   | Screen          | What is missing                                                                                         |
| --- | --------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | Quran reviews   | "Requested by parent" and "Requested by child", with a reason: today only the AI sends a recitation     |
| 2   | Session details | a note that belongs to one session, with one reply from the parent (messages are one long conversation) |
| 3   | Session details | uploading the recording of a session, which only the child's parent can watch                           |
| 4   | Sessions        | the subject of a session (Quran or Arabic)                                                              |
| 5   | My students     | "Request support access" to another child                                                               |

## 4. Where the design and a decision do not agree

| Screen             | The design                                     | The decision                                         |
| ------------------ | ---------------------------------------------- | ---------------------------------------------------- |
| Recitation review  | the teacher listens to the child's recording   | children's recitations are never saved               |
| Notes and messages | voice notes between the teacher and the parent | off until the number of days to keep them is decided |
| The teacher's card | a city and ages                                | the teacher's form has no field for them             |
| The teacher        | initials only                                  | the API has a picture now                            |
