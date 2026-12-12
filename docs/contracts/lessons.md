# Lessons contract: Google Meet, reminders and group sessions (v1.0)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree.
- Code: `lessonRoomController.js`, `groupSessionController.js` in `apps/api/src/controllers`, and
  `lessonRoom.js`, `lessonReminders.js` in `apps/api/src/teaching`.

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

## The reminder

15 minutes before a lesson or a group session, the parent and the teacher each get one notification
in `GET /notifications`:

- `type: "lesson_starting"`, with `bookingId` or `groupSessionId`, and `childId` for a family.
- If the teacher has not added the link, their text asks for it.
- The link is never in the notification.

There is no push or email yet: the app shows it the next time it reads the notifications.

## Group sessions

A teacher plans a session once (not weekly). A parent gives their child a seat.

| Route                                                 | Who           | Body                                                                           |
| ----------------------------------------------------- | ------------- | ------------------------------------------------------------------------------ |
| `GET /teacher/group-sessions`                         | teacher       | none                                                                           |
| `POST /teacher/group-sessions`                        | teacher       | `title`, `subject`, `startsAt`, `minutes`, `seats`, `description?`, `ageBand?` |
| `PUT /teacher/group-sessions/:sessionId/meeting-link` | teacher       | `{ url }`                                                                      |
| `PATCH /teacher/group-sessions/:sessionId/cancel`     | teacher       | none                                                                           |
| `POST /teacher/group-sessions/:sessionId/room`        | teacher       | none                                                                           |
| `GET /children/:id/group-sessions`                    | parent, child | none                                                                           |
| `POST /children/:id/group-sessions/:sessionId/enroll` | parent        | none                                                                           |
| `PATCH /children/:id/group-sessions/:sessionId/leave` | parent        | none                                                                           |
| `POST /children/:id/group-sessions/:sessionId/room`   | parent, child | none                                                                           |

| Field         | Rule                                                                                 |
| ------------- | ------------------------------------------------------------------------------------ |
| `title`       | 1 to 100 characters                                                                  |
| `description` | up to 300 characters                                                                 |
| `subject`     | `quran` or `arabic`                                                                  |
| `ageBand`     | `6-8`, `9-11`, `12-14`, or `null` for every age                                      |
| `startsAt`    | a date and time **with its zone** (`2026-12-20T16:00:00+03:00`), up to 90 days ahead |
| `minutes`     | 15 to 120                                                                            |
| `seats`       | 2 to 12                                                                              |

A session in an answer also has `id`, `endsAt`, `seatsLeft`, `hasMeetingLink` and `status`. The
teacher also gets `meetingUrl` and `children` (names). A family also gets `teacher` and `enrolled`,
and **never** who the other children are.

409 means: the time is taken, the session is full or has started, or the child already has a seat.

## Decisions

These were made so the work could go on. Mohammad can change any of them.

1. **The teacher makes the link,** not the system. Making links automatically needs a paid Google
   Workspace account and access to teachers' calendars.
2. **A lesson opens 15 minutes early** (it was 10), so it opens when the reminder arrives.
3. **Only children assigned to the teacher can join a group session** (security gate 2).
4. **One link for one lesson.** Two families must never meet in the same room by mistake.
5. **A weekly lesson can still be booked over a group session.** The other way round is refused (409).
   A session happens once, so it does not block a weekly time for good.
6. **Anyone who has a Meet link can try to join.** Google does not know our accounts, so the teacher
   must keep "Host must join first" and admitting people by hand turned on.
