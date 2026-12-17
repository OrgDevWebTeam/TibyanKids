# Platform Admin session monitoring

All routes below require authenticated platform_admin access under /api/v1/admin.
Responses are private and use no-store. The module never changes a lesson, enrollment or attendance.

- GET /sessions accepts teacher and title (literal substrings up to 100 characters), state,
  page (default 1) and limit (default 8, maximum 50). Returns status, total before filters,
  filtered count, page, pages, timeZone and items. Live first, then upcoming soonest first,
  then past and cancelled newest first.
- GET /sessions/:id returns status, timeZone, session and activity. Use the opaque id from
  the list. Activity includes group creation or weekly booking creation, recorded cancellation
  and up to five teacher room-link requests during the window. These do not establish attendance.
- POST /sessions/:id/room uses the existing audited Google Meet room response and checks
  teacher status, active assignments, family, child and consent. Only request on an explicit
  open action. No links before the 15-minute window, after the end or after cancellation.
  An unavailable room returns 409. Invalid or inaccessible sessions return 404.

Each item contains id, type (group or individual), title, teacher name, children, startsAt,
endsAt, minutes, state, meeting (open, scheduled or unavailable) and recordingUrl (null).
No participant identities, provider secrets or raw meeting links appear in lists or details.
The time zone is the configured platform default. Weekly occurrences follow the booking zone.
One-off groups count enrolled seats, as of start or cancellation for historical rows.
Individual bookings represent one child. Counts do not imply attendance.

A weekly series contributes its scheduled history since creation, explicit cancelled dates
and the current or next occurrence. A series cancellation marks the next affected slot once.
An edited weekly Meet link is not a historical snapshot.

Live means within the scheduled interval. Upcoming precedes it. Cancelled takes precedence.
Past means the scheduled end passed. Completed is reserved as a filter for confirmed
completion and currently matches nothing. There is no confirmed completion field, recording
provider, session recording storage or playback authorization policy. Recitation audio
is unrelated and must never be returned here.

## Pending requirements and scaling

Past is an interim state until authoritative completion evidence exists. Showing both the
original meeting link and a separate recording link in the list and detail view remains
pending. This requires a reliable original URL for each occurrence, approved historical
access, and a recording source with consent, retention and playback authorization rules.
Keep the existing room window and audit checks in force.

Pagination limits the response, but computing totals still scans group sessions and expands
weekly booking history on each request. Longer histories can increase CPU use and latency.
Benchmark representative histories before scaling and evaluate indexed occurrence summaries
if needed, preserving cancellation, time zone and privacy rules.
