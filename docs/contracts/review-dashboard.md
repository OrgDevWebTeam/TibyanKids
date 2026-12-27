# Review Admin dashboard

The existing reviewer account opens `/:locale/review`. The reviewer console has no content creation, assignment or platform administration actions.

## GET /api/v1/content/review-dashboard

Requires an authenticated reviewer. Other roles receive 403. This read is never cached.

Optional `range`: `today` (the default) or `week`, the last 7 days with today (Mohammad, 2026-12-26). Any other value is a 400. The response echoes `range` and gives `from`, the first day counted (`date` itself, or six days before it). For `week`, every "today" below means from `from` to `date`, and `publish` counts content scheduled on any of those days; each `publish` item also has its `publishDate`. The badges stay the same.

The response has `date` (YYYY-MM-DD), `timeZone` and three sections. Each section has an exact `total` and the five newest `items` with `id`, `title` and ISO timestamp `at`. The reporting day follows the configured platform time zone, from midnight inclusive to the next midnight exclusive.

- `review` counts distinct items still in review with a successful submission event today. The latest submission determines their order.
- `publish` counts content scheduled for today that remains approved, passes the existing publication checks, has a different creator and approver and has active competency mappings. This is a readiness summary under current rules. No scheduling or publication authority is inferred from the task date.
- `reported` counts content-related reports received today across statuses. Show a reference or the linked content title, falling back to null for missing content. The response omits account data and report free text.

## Notifications

`GET /api/v1/notifications` optionally takes `read=true` or `read=false` alongside the existing `before` cursor. The unread count always covers the signed-in recipient's full inbox. Use `PATCH /api/v1/notifications/:id/read` for one and `PATCH /api/v1/notifications/read` with `lastNotificationId` for the inbox through that ID. Later arrivals stay unread.

The reviewer menu and inbox link to the console’s summaries, publication queue and notifications. The sidebar and dashboard link to `/:locale/review/queue` and `/:locale/review/reports`. Sidebar `badges.review` counts all pending submissions, while `badges.reported` counts all unresolved content reports, including forwarded reports. These counts span all days.

## Taxonomy

GET /api/v1/content/taxonomy returns competencies and mapped content summaries for reviewers, content admins and platform admins. Filter names, immutable codes, domain, mapped content type and status locally. Reviewers may also use the existing PATCH /api/v1/curriculum/competencies/:id with ageBands and levels only (a reviewer sending name or domain gets 403; Mohammad, 2026-12-26), or its /status route with active. They cannot create competencies or content. Omitted legacy restrictions allow all existing age bands and levels. Each list must be nonempty and distinct. Both dimensions must match. Existing mappings cannot be invalidated and published mappings prevent deactivation.

PATCH /api/v1/content/:id/tags is Taxonomy's pen, reviewer only. Body: `ageBands` (1 or more, distinct) and `levels` (distinct; empty for a task). Nothing else is accepted, so the words and video never change here. Only published content (404 otherwise). A lesson has exactly one age band and one level, a story may have several of both, and a task has one or more age bands and no level (400 otherwise). Every competency of the content must allow all of them (409 otherwise). The first of each list becomes `ageBand` and `level`. Audited as `content.updated` with field `ageBands,levels`. Answers `{ status, ageBands, levels }`.

## Publication

GET /api/v1/content/publication-queue returns today, timeZone and items with state (blocked, ready or published), block (unscheduled, future, mapping, approval or null), content details and available publication metadata. Reviewer only.

PATCH /api/v1/content/:id/publication-date accepts a reviewer’s publishDate (YYYY-MM-DD, today or later) for an approved version. The date is audited as a content update. Rejection removes it. The configured platform day uses FAMILY_TIME_ZONE. Its start is inclusive. Scheduling never publishes automatically. The queue and dashboard include refreshAfterMs until the next platform midnight. The client then reloads eligibility with GET only. Both publish actions require explicit confirmation of the content and date and the decision to publish now.

PATCH /api/v1/content/:id/publish supports reviewers on approved, scheduled versions. All callers must meet the date and mapping checks for approved versions. The existing staff path for direct drafts that need no review and legacy approval records remains separate. An approval alone no longer means ready. Successful publication stores actor and time, audits the content version, archives earlier live versions and notifies the author. Refresh after a 409. The dashboard shows today’s dates only, the queue also includes earlier eligible items.

### Approve with a day, or publish by hand (Mohammad, 2026-12-26)

PATCH /api/v1/content/:id/approve now takes an optional `publishDate` (still today or later when given). Without one, the content is approved with no day and the audit's reason is `by hand`. For a reviewer, neither a missing day (`unscheduled`) nor a later one (`future`) blocks PATCH /:id/publish any more: they publish it at any time. Content admins and platform admins still wait for the day, as before. The publication queue (reviewer only) therefore reports `block: null` for those, and the dashboard's `publish` also counts approved content with no day, every day until it is published (its `publishDate` is null). Approval, mapping and content checks are unchanged.

## Mission statistics

GET /api/v1/content/mission-statistics is reviewer-only. Optional filters are q (task title or ID), domain, level, competency (ID), from and to (inclusive observation dates in the same timezone). Sort by total, independent, reminder or not_observed using sort and order (asc or desc). Items include task metadata, total and outcomes with count and percent. Percentages are null without responses. Each saved parent observation counts once through its matching assignment, regardless of completion flags. Not observed implies no judgment of ability. No family identifiers, notes, child activity or thresholds are returned.
