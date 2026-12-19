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
- POST /sessions/:id/room uses the existing audited Google Meet room response and checks
  teacher status, active assignments, family, child and consent. Before the first lesson a child is
  booked and not assigned yet: then the booking stands in for the assignment, as for the teacher. Only request on an explicit
  open action. This room endpoint releases no links before the 15-minute window, after the end or after cancellation.
  An unavailable room returns 409. Invalid or inaccessible sessions return 404.

Each item contains id, type (group or individual), title, teacher name, children, startsAt,
endsAt, minutes, state, meeting (open, scheduled, historical or unavailable), recordingAvailable and the legacy null recordingUrl.
No participant identities, provider secrets or raw meeting links appear in lists or details.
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
occurrence and Platform Admin authentication. They return `{ status: "success", url }`
after logging session.link_accessed with the occurrence key and link kind. URLs never enter
the audit log. Other roles receive 403, incomplete or cancelled sessions 409 and missing
or unauthorized resources 404. The regular room window is unchanged.

Teacher link edits retain the prior value privately until its replacement time. An occurrence
uses the Google Meet URL in effect immediately before its scheduled end. For older records
the only baseline is the saved meetingUrl. Earlier overwritten values cannot be recovered.

## Recording integration contract pending provider implementation

Teachers upload videos of their lessons (`SessionRecording`, `GroupRecording`), and only the
parents of the children in them can watch. This page does not open them: who else may watch is not
decided, so recordingAvailable stays false. Recitation recordings are unrelated.
The proposed server integration is `app.locals.sessionRecordings` with an `origins` Set
of approved HTTPS playback origins and `authorizedLinks(actor, ids)` returning a Map
from exact session keys to authorized playback URLs. Group keys are group IDs. Weekly
keys are booking ID, underscore and local YYYY-MM-DD. Never reuse a series-wide recording.

The provider must enforce consent, retention and private access, omit missing or denied
keys and never return provider credentials. The API checks availability in batches and
rechecks authorization on each click. Missing integration means recordingAvailable is
false. Only validated playback URLs on approved origins are accepted. Meet URLs are
never valid recordings.

## Scaling

Pagination limits the response, but computing totals still scans group sessions and expands
weekly booking history on each request. Longer histories can increase CPU use and latency.
Benchmark representative histories before scaling and evaluate indexed occurrence summaries
if needed, preserving cancellation, time zone and privacy rules.
