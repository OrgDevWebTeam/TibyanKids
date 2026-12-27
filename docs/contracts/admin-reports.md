# Platform Admin reports

- Code: `apps/api/src/features/admin/controllers/operationalReportController.js`,
  `apps/api/src/features/admin/services/operationalReports.js`, `apps/web/src/features/admin/pages/reports-page.tsx`.

The page lists and counts every report of [content-reports.md](content-reports.md) (the
`ContentReport` collection), open or closed. The Platform Admin handles those about the app: the general
reports of the types `technical` and `other`, and everything teachers send
(`harassment`, `parent_behaviour`, `child_safety`, `session`, `technical`, `other`). A report linked to content, and a general one of the type
`content`, belongs to the Review Admin. It is only read here (`manageable: false`, type `content`), and the
routes that change a report answer 404 for it.

## Status

| Here          | Stored                                                 |
| ------------- | ------------------------------------------------------ |
| `new`         | `status: "open"` with no `assignedTo` or `forwardedAt` |
| `in_progress` | `status: "open"` with `assignedTo` or `forwardedAt`    |
| `resolved`    | `status: "fixed"`                                      |
| `dismissed`   | `status: "dismissed"`                                  |

The stored values did not change, so the review team's routes keep working. A closed report cannot be
opened again.

## Routes

All under `/api/v1/admin/reports`. Platform Admin only, `Cache-Control: no-store`.

| Route               | Body               | Answer                                                    |
| ------------------- | ------------------ | --------------------------------------------------------- |
| `GET /`             |                    | `metrics`, `items`, `total`, `page`, `pages`              |
| `GET /:id`          |                    | `report` with its `activity`, and `owners` to choose from |
| `POST /:id/assign`  | `version`, `owner` | `report`. An active, verified Platform Admin, else 409    |
| `POST /:id/resolve` | `version`, `note`  | `report`, `notified`. The note is 1 to 500 characters     |
| `POST /:id/dismiss` | `version`          | `report`, `notified`                                      |

`GET /` takes `days` (7, 30 or 90, default 30), `search` (subject, the reporter's own name for the
problem, type or reference), `role` (`parent` or `teacher`), `status` (one of the four, or
`active` for new and in progress; without it every report), `page` and `limit`. Newest first, then by id.

Each change needs the `version` that was read. An old one, or a closed report, gets 409 `stale`. The
change, its audit event and the notice are one transaction.

## The numbers

- **All reports** (`total`): every report ever sent, open or closed.
- **New** and **In progress**: all such reports now. The period does not hide an old open report.
- **Resolved**: resolved in the last `days` days, by the time of the decision. Dismissed ones are
  never in it.
- **Median time to resolve**: from submission to decision, for exactly those. `null` without any.
- **This week**: `before` holds the same numbers as they were 7 days ago, worked out from the
  saved dates. Resolved and the median then look back `days` days from that moment. `before` is `null`
  when no report was 7 days old yet, and the page then says there is nothing to compare.
- The search and filters change the list only.

`GET /admin/shell` adds `newReports` for the sidebar badge: only the new ones the Platform Admin
handles. `openReports` and the dashboard's "Pending reports" mean every report without a decision, so new
plus in progress, those about content included.

## Privacy

- The list and the details name the account that reported: `reporter` is `{ id, name }`, and `null` once the
  account is deleted. No email and no family. Only the Platform Admin gets it: the review team still sees
  the role only ([content-reports.md](content-reports.md)).
- A report from a child's login is the parent's account's. `reporter` is the parent and `reporterRole` is
  `child`, which the page shows as "Parent · through the child's account". No name, id or other detail of
  the child is sent. `role=parent` finds these reports too.
- The note and the text stay in the report. Audit events (`report.assigned`, `report.decided` with
  `fixed` or `dismissed`) hold neither.
- The parent, or the teacher, gets the existing `report_resolved` notice, for a dismissal too, as the reports contract
  already says. It has the reference and outcome and never the note. `notified` is `true` only when
  the notice was saved, and `false` when the family is gone.

## Not here

1. **"Payment" and "Account access" as types.** Parents choose technical, content or other, and teachers
   have their own list. For "other" the page shows their own words.
2. **A link to the session.** A report does not save which session it is about, so no related
   resource is shown.
3. **One way to close a report.** `PATCH /api/v1/content/reports/:id` can still close these reports,
   now only with a note (400 `note_required`).

| Closing a report about the app         | Resolve     | Dismiss         |
| -------------------------------------- | ----------- | --------------- |
| Reports page, `/admin/reports/:id/...` | note needed | no note         |
| Review route, `/content/reports/:id`   | note needed | **note needed** |

Reports about content are closed on the review route, and their note stays optional.
