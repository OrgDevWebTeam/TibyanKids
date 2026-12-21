# Platform Admin session monitoring

All routes below require authenticated platform_admin access under /api/v1/admin.
Responses are private and use no-store. The module never changes a lesson, enrollment or attendance.

- GET /sessions accepts teacher and title (literal substrings up to 100 characters), state,
  page (default 1) and limit (default 8, maximum 50). Returns status, total before filters,
  filtered count, page, pages, timeZone and items. Live first, then upcoming soonest first,
  then completed and cancelled newest first.
- GET /sessions/:id returns status, timeZone, session and activity. Use the opaque id from
  the list. Activity includes group creation or weekly booking creation, recorded cancellation
  and up to five teacher room-link requests during the window. These do not establish attendance.
- GET /sessions/:id/parents returns who booked, as `parents`: each parent once with id, name, email and
  `children`, how many of their children have a place. It counts the same seats as the list, and says
  nothing else about the children. `seats` is how many the group has, null for a one-to-one session.
- POST /sessions/:id/room uses the existing audited Google Meet room response and checks
  teacher status, active assignments, family, child and consent. Before the first lesson a child is
  booked and not assigned yet: then the booking stands in for the assignment, as for the teacher. Only request on an explicit
  open action. An admin gets the link at any time before the end, also before the 15 minutes the family and
  the teacher wait for (Mohammad, 2026-12-21), and never after the end or a cancellation.
  An unavailable room returns 409. Invalid or inaccessible sessions return 404.

Each item contains id, type (group or individual), title, teacher name, children, startsAt,
endsAt, minutes, state, meeting (open, scheduled, historical or unavailable), recordingAvailable and the legacy null recordingUrl.
No participant identities (only the parents route has the parents), provider secrets or raw meeting links appear in lists or details.
The time zone is the configured platform default. Weekly occurrences follow the booking zone.
One-off groups count enrolled seats, as of start or cancellation for historical rows.
Individual bookings represent one child. Counts do not imply attendance.

A parent's booking is a request until the teacher accepts it. Requests and declined requests are
not sessions, so they are never listed. An accepted series starts at the teacher's answer, or on
the first day the parent picked (`startsOn`) when that is later.

A weekly series contributes its scheduled history since then, explicit cancelled dates
and the current or next occurrence. A series cancellation marks the next affected slot once.
Upcoming means before the scheduled start. Live includes the start and excludes the end.
Completed starts at the scheduled end. Explicit cancellation overrides the clock.
These states apply per occurrence and never establish attendance.

## Historical access

POST /sessions/:id/links/meeting and POST /sessions/:id/links/recording require a completed
occurrence and Platform Admin authentication. The meeting kind returns `{ status: "success", url }`,
and the recording kind 201 with `{ token, expiresInSeconds }`, after logging session.link_accessed with the occurrence key and link kind. URLs never enter
the audit log. Other roles receive 403, incomplete or cancelled sessions 409 and missing
or unauthorized resources 404. The regular room window is unchanged.

Teacher link edits retain the prior value privately until its replacement time. An occurrence
uses the Google Meet URL in effect immediately before its scheduled end. For older records
the only baseline is the saved meetingUrl. Earlier overwritten values cannot be recovered.

## Recordings

Platform Admins can watch the videos teachers upload (`SessionRecording`, `GroupRecording`), as well as
the parents of the children in them (Mohammad, 2026-12-21). Recitation recordings are unrelated.
`recordingAvailable` is true for a completed session with a video that is still kept (14 days). The
video of a one-to-one session is closed while its child is not active, as for the parent.

The `token` is for `GET /session-videos?token=`. The account must still be an active Platform Admin on
every request.

The page shows one button for each session: Open for a live or upcoming one, View for a completed one
with a recording, and none for a cancelled one.

## Scaling

Pagination limits the response, but computing totals still scans group sessions and expands
weekly booking history on each request. Longer histories can increase CPU use and latency.
Benchmark representative histories before scaling and evaluate indexed occurrence summaries
if needed, preserving cancellation, time zone and privacy rules.
