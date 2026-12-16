# Review Admin dashboard

The existing reviewer account opens `/:locale/review`. The reviewer console has no content creation, publishing, assignment or platform administration actions.

## GET /api/v1/content/review-dashboard

Requires an authenticated reviewer. Other roles receive 403. This read is never cached.

The response has `date` (YYYY-MM-DD), `timeZone` and three sections. Each section has an exact `total` and the five newest `items` with `id`, `title` and ISO timestamp `at`. The reporting day follows the configured platform time zone, from midnight inclusive to the next midnight exclusive.

- `review` counts distinct items still in review with a successful submission event today. The latest submission determines their order.
- `publish` counts content approved today that remains approved, passes the existing publication checks, has a different creator and approver and has active competency mappings. This is a readiness summary under current rules. No scheduling or publication authority is inferred from the task date.
- `reported` counts reports received today across statuses. Show a reference or the linked content title, falling back to null for missing content. The response omits account data and report free text.

## Notifications

`GET /api/v1/notifications` optionally takes `read=true` or `read=false` alongside the existing `before` cursor. The unread count always covers the signed-in recipient's full inbox. Use `PATCH /api/v1/notifications/:id/read` for one and `PATCH /api/v1/notifications/read` with `lastNotificationId` for the inbox through that ID. Later arrivals stay unread.

The reviewer menu and inbox link only to the console's summaries and notifications. The queue and report workflows are deferred.
