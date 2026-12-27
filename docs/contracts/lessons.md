# Lessons contract: Google Meet, topics, cancelling, reminders and group sessions (v1.2)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree. v1.1 (2026-12-13) adds the family's time
  zone, the lesson's topic,
  cancelling one lesson and the cancelling rule. v1.2 (2026-12-16) adds `biggestGap` to the
  teacher's bookings (Reserved sessions · Session details).
- Code: `lessonRoomController.js`, `lessonCancelController.js`, `lessonTopicController.js`, `groupSessionController.js` in `apps/api/src/features/*/controllers`, and
  `lessonRoom.js`, `lessonReminders.js`, `teacherNotices.js` in `apps/api/src/features/teaching/services`.

Lessons use **Google Meet**. Jitsi is removed. All routes are under `/api/v1`.

## How a lesson gets its link

1. The teacher makes a meeting in Google Meet and copies its link.
2. The teacher saves the link once on the weekly lesson. It is used every week.
3. From 15 minutes before the lesson until it ends, the parent and the teacher can open it.

The API never talks to Google, so no Google account or key is needed on the server.

| Route                                         | Who           | Body                     | Answer        |
| --------------------------------------------- | ------------- | ------------------------ | ------------- |
| `PUT /teacher/bookings/:id/meeting-link`      | teacher       | `{ url }` (null removes) | `{ booking }` |
| `POST /teacher/bookings/:id/room`             | teacher       | none                     | `{ room }`    |
| `POST /children/:id/bookings/:bookingId/room` | parent, child | none                     | `{ room }`    |

```json
{
  "status": "success",
  "room": {
    "provider": "google_meet",
    "url": "https://meet.google.com/abc-defg-hij",
    "opensAt": "2026-12-16T12:45:00.000Z",
    "startsAt": "2026-12-16T13:00:00.000Z",
    "closesAt": "2026-12-16T13:30:00.000Z"
  }
}
```

- `url` must look exactly like `https://meet.google.com/abc-defg-hij`, with nothing after it.
- Every booking now has `hasMeetingLink`. Only the teacher's own list also has `meetingUrl`.
- Open the link only when the person presses Join: each `POST .../room` is written down as "joined",
  and the teacher's past lessons read it.

| 409 on `.../room`                      | Show                                     |
| -------------------------------------- | ---------------------------------------- |
| `error: "room_closed"`, with `opensAt` | "The lesson opens at ..."                |
| `error: "no_link"`                     | "The teacher has not added the link yet" |

`PUT .../meeting-link` answers 409 when the link is already used for another lesson.

## The emails about a session

Each is in English, goes out after the answer, and never names the child. One that fails
changes nothing: it is only logged, with ids.

| When                                              | The parent                | The teacher              |
| ------------------------------------------------- | ------------------------- | ------------------------ |
| a parent asks for a weekly session                | -                         | new request, to answer   |
| the teacher accepts                               | booked, the first session | accepted                 |
| the teacher declines                              | declined                  | declined                 |
| the parent withdraws a request                    | withdrawn                 | withdrawn                |
| one session, or the weekly one, is cancelled      | cancelled, and by whom    | cancelled, and by whom   |
| an admin ends the assignment                      | cancelled by the team     | cancelled by the team    |
| a seat in a group session is taken, or given back | seat booked, or cancelled | a child joined, or left  |
| the teacher cancels a group session               | cancelled                 | cancelled                |
| 15 minutes before                                 | with the Meet link        | with a button to the app |
| at the start                                      | -                         | the session has started  |

A teacher's button opens `/<locale>/teacher/sessions`, not Google Meet: Join there writes down that
the teacher came.

## The email after a booking

After the teacher accepts, the parent gets one email, in English: the teacher, the
day and time of the first lesson in the family's time zone, the length, the topic, and a button to
`/<locale>/dashboard/sessions` on `CLIENT_ORIGIN`.

- It is sent after the answer, so the parent never waits for it. If it fails, the lesson stays booked.
- One email for each booking, not for each week. The Meet link comes with the reminder.
- It does not name the child. The topic is sent as the parent typed it.

## Cancelling

A lesson repeats every week. It can be cancelled for one date, or for good.

| Route                                                          | Who     | What                                    |
| -------------------------------------------------------------- | ------- | --------------------------------------- |
| `PATCH /children/:id/bookings/:bookingId/lessons/:date/cancel` | parent  | one lesson, `date` such as `2026-12-16` |
| `PATCH /teacher/bookings/:bookingId/lessons/:date/cancel`      | teacher | one lesson                              |
| `PATCH /children/:id/bookings/:bookingId/cancel`               | parent  | the weekly lesson, for good             |
| `PATCH /teacher/bookings/:bookingId/cancel`                    | teacher | the weekly lesson, for good             |

No body. Each answers `{ booking }`, and every booking now also has:

```json
{
  "nextLesson": {
    "date": "2026-12-23",
    "startsAt": "2026-12-23T13:00:00.000Z",
    "endsAt": "2026-12-23T13:30:00.000Z",
    "topic": "Surah Al-Ikhlas"
  },
  "topics": [{ "date": "2026-12-23", "topic": "Surah Al-Ikhlas" }],
  "cancelledDates": ["2026-12-16"]
}
```

- **Show `nextLesson` instead of working out the day in the app,** or a cancelled lesson still shows.
- `notInPlan` has the coming dates the family's plan has no session for ([limits](admin-plans.md#limits)): there is no lesson then.
- `topics` and `cancelledDates` have today and the coming dates only. `nextLesson` is `null` for an ended lesson.
- **The 15-minute rule:** the parent and the teacher can cancel anytime until 15 minutes before the lesson starts. Ending the weekly
  lesson follows the next lesson that is still on. It is the same for both (Mohammad, 2026-12-25).
- Both sides get a `lesson_cancelled` notification with the day, and `bookingId`: the parent also
  keeps the one they cancelled themselves.
- `POST /children/:id/bookings` takes an optional `subject`, one the teacher gives (409 otherwise). It
  is filled in when the teacher gives only one. With a teacher of both, the web app makes the parent
  choose. `GET /children/:id/bookings` has `subject` and
  `teacher: { id, name }`.
- A cancelled lesson sends no reminder, gives no link and is not in the teacher's past lessons.

| Status | When                                                                        |
| ------ | --------------------------------------------------------------------------- |
| 400    | not a date, no lesson on that day, or more than 56 days ahead               |
| 404    | not this family's or this teacher's lesson                                  |
| 409    | `error: "too_late"` with `cancelBefore` , already cancelled, or has started |

## Times and time zones

Both time zones are set automatically: the web app saves the device's on the family
(`PATCH /families/me`) and on the teacher (`PATCH /teacher/settings`) when they open their dashboard.
So 1 PM for a family in New York is 9 PM for a teacher in Amman (8 PM in summer), and each reads
their own hour.

A weekly lesson stays at the **teacher's** hour, in the zone they were in when it was booked.
`weekday`, `start`, `end`, `windows`, `taken` and every `date` are in the zone beside them
(`timeZone`). The family reads instants instead, in UTC (`startsAt`, `endsAt`), and the app shows them
in `familyTimeZone`.

When a teacher moves, their hours and lessons stay at the same moments, so no family sees a change.
The teacher's routes answer in the zone they are in now; `nextLesson.date` (and `date` of a past
lesson) still names the lesson in addresses, and `day` is the day to show.

| Answer                                          | What a family uses                                          |
| ----------------------------------------------- | ----------------------------------------------------------- |
| `GET /children/:id/teachers`                    | `familyTimeZone`, and `freeSlots` of each teacher           |
| `GET /children/:id/teachers/:teacherId/profile` | `familyTimeZone`, and `teacher.nextFreeSlot.startsAt`       |
| `GET /children/:id/bookings`                    | `familyTimeZone`, and `nextLesson.startsAt` of each booking |

```json
{ "weekday": 1, "start": "22:00", "date": "2026-12-14", "startsAt": "2026-12-14T19:00:00.000Z" }
```

- `freeSlots` is every time this child can still book, once, with its next date, soonest first.
- Each teacher also has `nationality`, `yearsOfExperience` and `subjects` (`teacher-profile.md`).
- **To book:** show `startsAt` in `familyTimeZone`, then send that slot's `weekday` and `start` as they came,
  and the teacher's `timeZone`: 409 when the teacher has moved since, as that hour is another moment.
- **To cancel or name one lesson:** send `nextLesson.date` as it came. For the family it can be another day.
- Until the family's time zone is saved (`parent-settings.md`),
  `familyTimeZone` is the platform's, `FAMILY_TIME_ZONE`.
- When the clocks change in one country only, the family's hour moves and the teacher's does not.

## The topic of a lesson

**The parent, when booking:** `POST /children/:id/bookings` also takes an optional `topic`, 1 to 100
characters. `null`, or no `topic`, leaves it to the teacher. Every booking has it back as `topic`, for
the family and for the teacher. It is for every week, and cannot be changed after booking.

**A note for the teacher:** `POST /children/:id/bookings` also takes an optional `parentNote`, 1 to 500
characters, about the child or the lesson. The booking has it back for the parent and the teacher. It
cannot be changed after booking, is `null` for the child's own login, and is in no notification.

**The teacher, for one date:** `PUT /teacher/bookings/:bookingId/lessons/:date/topic` with
`{ "topic": "Surah Al-Ikhlas" }`. It answers `{ lesson: { date, topic }, booking }`.

- It comes before the parent's topic, on that date only. The booking's `topic` stays as it was.
- 1 to 100 characters. `null` removes it, and the lesson has the parent's topic again.
- It can be written up to 56 days ahead, and up to 28 days after the lesson.
- **Show `nextLesson.topic`:** the teacher's topic, else the parent's, else `null` (the teacher decides).
- The teacher's past lessons have `topic` too.
- 400: a bad topic, or no lesson on that day. 404: not this teacher's lesson. 409: the lesson is cancelled.

## The child's biggest gap (v1.2)

`GET /teacher/bookings` gives each booking `biggestGap`, for the hint in the design's "Teacher sets
title" (Reserved sessions · Session details).

```json
{
  "biggestGap": {
    "surah": 112,
    "name": { "en": "Al-Ikhlas", "ar": "الإخلاص" },
    "ayah": 3,
    "count": 4
  }
}
```

- The ayah the child made the same mistake on most often (the newest of a tie), from the counts the
  learner profile keeps. `null` before any repeated mistake.
- It is never built from a recording: children's recordings are not kept.

## The reminder

15 minutes before a lesson or a group session, the parent and the teacher each get one notification
in `GET /notifications`:

- `type: "lesson_starting"`, with `bookingId` or `groupSessionId`, and `childId` for a family.
- If the teacher has not added the link, their text asks for it.
- The link is never in the notification.

There is no push: the app shows it the next time it reads the notifications.

**The child** is reminded in Child World at the same time: the pet and the bell say it, with Join. A
child's login cannot read notifications, so the page reads the child's own sessions every minute.

**When it starts,** the teacher gets one more notification, `type: "lesson_started"`, with `bookingId`
and `childId`, or `groupSessionId`, and an email. Neither is sent later than 10 minutes after the start.

**The teacher also gets an email** with the 15-minute reminder. It never waits for the link: without
one, it asks the teacher to add it.

**The parent also gets an email,** for a lesson and for a group session: the teacher, the day, the
time in the family's time zone, the length, the topic and a button with the Google Meet link.

- It goes once, 15 minutes before. One that fails is tried again every minute until the start.
- With no link yet, it waits for the teacher to add one. 5 minutes before the start it goes without
  the link, and its button opens `/<locale>/dashboard/sessions`.
- It does not name the child, and asks the parent not to send the link to anyone.
- **Someone who joins from the email is not written down as joined:** Google Meet opens directly, so
  `POST .../room` is never called. In the teacher's past lessons "did not join" can be wrong.
- The PM asked for the link itself (2026-12-14). A button to the app would keep the access check and
  the record of who joined.

## What else the teacher is told

Also in `GET /notifications`, each with a ready `title` in English and Arabic:

| `type`                 | When                                                                                                             | What it opens                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `lesson_booked`        | a parent booked a weekly lesson                                                                                  | `bookingId`                     |
| `lesson_tomorrow`      | once for each lesson, from 24 hours before it, while it is still tomorrow for the teacher                        | `bookingId` or `groupSessionId` |
| `recitation_to_review` | a recitation of the child waits in `GET /teacher/notes`. One unread notice for each child, up to 5 minutes later | `childId`                       |

- The first two say "Add the Meet link" while the lesson has none.
- A group session nobody joined, a cancelled lesson and a child without consent give no notice.

## Mark all as read (everybody)

`PATCH /notifications/read` with `{ "lastNotificationId": "..." }`, the newest notification on the
screen. It marks that one and the older ones, so one that arrives at the same moment stays unread.
The answer is `{ "status": "success", "read": 4, "unread": 0 }`.

## The parent's past sessions

`GET /children/:id/sessions/past?from=&to=`: what this child already had, weekly lessons and group
sessions together, newest first. The days are the family's (`YYYY-MM-DD`): the last 28 days when left
out, 90 at most.

```json
{
  "familyTimeZone": "Asia/Amman",
  "from": "2026-11-17",
  "to": "2026-12-15",
  "sessions": [
    {
      "kind": "weekly",
      "bookingId": "665f1c2ab7e4d20012a3b4c5",
      "date": "2026-12-09",
      "startsAt": "2026-12-09T13:00:00.000Z",
      "endsAt": "2026-12-09T13:30:00.000Z",
      "title": "Short surahs",
      "subject": "quran",
      "note": {
        "id": "665f1c2ab7e4d20012a3b4c9",
        "text": "Great focus today.",
        "createdAt": "2026-12-09T14:00:00.000Z",
        "reply": null,
        "readAt": null
      },
      "joined": { "teacher": true, "child": true },
      "teacher": { "id": "665f1c2ab7e4d20012a3b4c6", "name": "Mariam" }
    }
  ]
}
```

- `kind: "group"` has `groupSessionId` in place of `bookingId` and `date`, always a `title` and a
  `subject`, and `joined: null` (it is not worked out for a group).
- `title` is the lesson's topic, or `null`. `subject` is `null` for a weekly lesson booked before
  subjects were kept.
- A cancelled lesson is not in the list. The lessons of a teacher who no longer has the child are.
- `note` is the note the teacher submitted, or `null`.
- `hasRecording` says whether the teacher submitted the session's video. For a group session the
  parent watches it through `POST /children/:id/group-sessions/:sessionId/recording-link`.

### The teacher's note and the parent's reply

| Route                                                           | Who     | Body          |
| --------------------------------------------------------------- | ------- | ------------- |
| `PUT /teacher/bookings/:bookingId/lessons/:date/note`           | teacher | `{ text }`    |
| `PUT /teacher/group-sessions/:sessionId/children/:childId/note` | teacher | `{ text }`    |
| `POST /children/:id/session-notes/:noteId/reply`                | parent  | `{ text }`    |
| `PATCH /children/:id/session-notes/read`                        | parent  | `{ noteIds }` |

Only for a session that is over (409). The parent replies once.

### Drafts, and submitting to the parent (Mohammad, 2026-12-25)

The note and the video of a session are the teacher's **drafts** until they submit them together.

| Route                                                    | Who     | Body |
| -------------------------------------------------------- | ------- | ---- |
| `POST /teacher/bookings/:bookingId/lessons/:date/submit` | teacher | none |
| `POST /teacher/group-sessions/:sessionId/submit`         | teacher | none |
| `DELETE /teacher/bookings/:bookingId/lessons/:date/note` | teacher | none |

- **Until then** the teacher saves the note again, deletes it, and replaces or removes the video. The
  parent sees neither, is told nothing, and gets 404 for a link to the video or a reply. Platform admins
  can already watch the video (`admin-sessions.md`).
- **After it** changing or removing either is 409 `already_submitted`. What was not there yet, such as the
  video after the note, can still be added and submitted in turn.
- For the teacher, `note` and `recording` have `submitted`. `note.createdAt` is when it was submitted.
- Submit answers `{ note, recording }` (a group: `{ recording }`). It can be repeated and then changes
  nothing. 409 `nothing_to_submit` when there is neither a note nor a video.
- What was sent before this change counts as submitted.
- The video is still deleted `SESSION_VIDEO_RETENTION_DAYS` after its upload, submitted or not.

For the parent, `note` also has `readAt`: the note is new while it is `null` and there is no `reply`.
`PATCH /children/:id/session-notes/read` marks up to 100 of the child's notes as read and answers
`{ read }`, how many were new. The first time is kept; a note of another child is left alone. The
teacher does not see `readAt`.

Submitting a note sends the parent a `session_note` notification, unless they turned
`teacherNotes` off. It has `childId`, `noteId`, `subject`
(when the session has one) and a `details` line with the session's topic, never the note's text.
Marking the note as read marks its notification too.

`GET /teacher/lessons/past` has each weekly lesson's `subject` and `note`. For the teacher, `note` also
has `replyReadAt`: the reply is new while there is a `reply` and `replyReadAt` is `null`. A group
session is not in that list.

`PATCH /teacher/session-notes/:noteId/read` (no body) marks the reply as read and answers `{ note }`.
The first time is kept. 409 when there is no reply yet, 404 when the note is not the teacher's or the
child is no longer theirs.

## Group sessions

A teacher plans a session once (not weekly). Every parent sees the sessions of every active teacher,
and gives their child a seat.

| Route                                                         | Who           | Body                                                                                         |
| ------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `GET /teacher/group-sessions`                                 | teacher       | none                                                                                         |
| `GET /teacher/group-sessions/past`                            | teacher       | none                                                                                         |
| `POST /teacher/group-sessions`                                | teacher       | `title`, `subject`, `startsAt`, `minutes`, `seats`, `description?`, `ageBand?`, `meetingUrl` |
| `PUT /teacher/group-sessions/:sessionId/meeting-link`         | teacher       | `{ url }`                                                                                    |
| `PATCH /teacher/group-sessions/:sessionId/cancel`             | teacher       | none                                                                                         |
| `POST /teacher/group-sessions/:sessionId/room`                | teacher       | none                                                                                         |
| `PUT /teacher/group-sessions/:sessionId/recording`            | teacher       | multipart, the file in `video`                                                               |
| `DELETE /teacher/group-sessions/:sessionId/recording`         | teacher       | none                                                                                         |
| `GET /children/:id/group-sessions`                            | parent, child | none                                                                                         |
| `POST /children/:id/group-sessions/:sessionId/enroll`         | parent        | none                                                                                         |
| `PATCH /children/:id/group-sessions/:sessionId/leave`         | parent        | none                                                                                         |
| `POST /children/:id/group-sessions/:sessionId/room`           | parent, child | none                                                                                         |
| `POST /children/:id/group-sessions/:sessionId/recording-link` | parent        | none                                                                                         |
| `GET /families/me/group-sessions`                             | parent        | none                                                                                         |

| Field         | Rule                                                                                 |
| ------------- | ------------------------------------------------------------------------------------ |
| `title`       | 1 to 100 characters                                                                  |
| `description` | up to 300 characters                                                                 |
| `subject`     | `quran` or `arabic`                                                                  |
| `ageBand`     | `6-8`, `9-11`, `12-14`, or `null` for every age                                      |
| `startsAt`    | a date and time **with its zone** (`2026-12-20T16:00:00+03:00`), up to 90 days ahead |
| `minutes`     | 15 to 120                                                                            |
| `seats`       | 2 to 100                                                                             |

A session in an answer also has `id`, `endsAt`, `seatsLeft`, `hasMeetingLink` and `status`. The
teacher also gets `meetingUrl` and `children` (names). A family also gets `teacher` and `enrolled`,
and **never** who the other children are.

A parent with no child yet sees the sessions and the teachers too, and can book nothing until they
have one. `GET /families/me/group-sessions` lists the sessions to come for every age, without
`enrolled`. `GET /families/me/teachers` and `GET /families/me/teachers/:teacherId/profile` answer as
the routes under `/children/:id` do, with the teachers' own free times.

A parent can give the seat back, and the teacher can cancel the session, until 15 minutes before it starts (409 `too_late` with `cancelBefore`),
and the other side is told.

409 means: the time is taken, the session is full or has started, or the child already has a seat.
When the teacher creates a session or saves its link, `error` says which: `time_taken`, or
`link_taken` (another lesson has this Google Meet link).

The teacher is busy for the session's whole time: parents see those hours as busy, and the teacher's
Availability page shows them locked, in the week the session is in. The weekly hours do not change.

### The recording

The teacher must upload the video of a group session once it is over (409 before).
`GET /teacher/group-sessions/past` lists the last 28 days, newest first, with `children` (who had a
seat), `recording` (`bytes`, `contentType`, `uploadedAt`, `expiresAt`, or `null`) and
`needsRecording`: `true` until it is submitted, when at least one child had a seat. The web app
sends the teacher to the session's upload page from any of their pages, as soon as the session ends,
and they cannot leave it before the video is submitted. Two exceptions: from 15 minutes before another
lesson until it ends, and when the server answers that it takes no video.

`meetingUrl` is required when the session is created, and `meeting-link` changes it but cannot
remove it.

Only the parents of the children who had a seat, and the platform admins (`admin-sessions.md`), can
watch it. `recording-link` answers `{ token }`
for `GET /session-videos?token=`, and the seat is checked again on every request. The video is kept
encrypted and deleted after `SESSION_VIDEO_RETENTION_DAYS`. Deleting one of the children deletes the
whole video, as a child cannot be cut out of it.

## Decisions

These were made so the work could go on. Mohammad can change any of them.

1. **The teacher makes the link,** not the system. Making links automatically needs a paid Google
   Workspace account and access to teachers' calendars.
2. **A lesson opens 15 minutes early** (it was 10), so it opens when the reminder arrives.
3. **Any child of the right age can join a group session,** also of a teacher they are not assigned to
   (Mohammad, 2026-12-21; before, only assigned children could). The parent's booking lets the
   teacher see the child's name and levels in that session, and write its note. It does not make the
   child their student: no progress, messages or reviews (security gate 2).
4. **One link for one lesson.** Two families must never meet in the same room by mistake.
5. **A weekly lesson can still be booked over a group session.** The other way round is refused (409).
   A session happens once, so it does not block a weekly time for good.
6. **Nobody can cancel in the last 15 minutes before a lesson,** the parent or the teacher (Mohammad,
   2026-12-25; before, a parent had until 24 hours and a teacher until the start).
7. **A cancelled lesson cannot be put back,** and its time is not offered to another family.
8. **The parent can ask for a topic when booking, and the teacher can set another for a date.** The
   family cannot change the teacher's topic, and is not
   notified about it.
9. **A child can leave a group session until 15 minutes before it starts.**
10. **The teacher does not see the family's time zone.**
11. **Anyone who has a Meet link can try to join.** Google does not know our accounts, so the teacher
    must keep "Host must join first" and admitting people by hand turned on.
