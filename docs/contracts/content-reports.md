# Parent and content reports contract (v1.2 proposal)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree.
- Code: `apps/api/src/features/content/controllers/contentReportController.js`, `apps/api/src/features/content/models/ContentReport.js`.

A parent or a teacher reports a lesson, story or task that is wrong or not suitable (SEC-013). The
content team reads the reports and closes them.

## Review Admin moderation

GET /api/v1/content/reports?scope=content returns items, total, page, pages and timeZone. It supports q (title, subject, reference or full report ID), reportId, contentId, reporterRole, status (open, in_review, fixed or dismissed), from and to (inclusive platform dates), sort (newest by default or oldest), page and limit (1–100). Without scope the existing cursor contract remains available. The content filter supports links from the read-only editor. Teacher reports are supported alongside parent and child reports. The role-only privacy contract takes precedence over account identifier search. The assigned name belongs to the content reviewer. Free text may contain information volunteered by reporters and stays within the authorized report view.

PATCH /api/v1/content/reports/:reportId accepts these additional reviewer or Platform Admin commands on a new content report.

- `{"action":"unpublish"}` archives the published version, clears the published cache and keeps the report open. Historical progress is unchanged.
- `{"action":"note","note":"…"}` (1–500 characters after trimming) sends the reviewer's note to the content's author and keeps the report open, shown as in_review ("Note sent"). It records forwardedAt and `authorNote`, which the scoped list returns. The active Content Admin author receives a `content_reported` notice whose details are the note, never what the reporter wrote. If there is no active Content Admin author the active Content Admin team receives it. Absence of recipients returns 409. A note can be sent again while the report is open. `{"action":"forward"}` is gone and returns 400: the report itself is no longer sent to the content admin (Mohammad, 2026-12-26).
- `{"status":"fixed"}` (Resolve) and the existing `{"status":"dismissed"}` close an open report, with or without a note sent, without changing content. `unpublish` also works after a note. Closed or duplicate transitions return 409. State changes and audit writes share a transaction.

## General parent reports

`POST /api/v1/reports` requires a signed-in parent with an active family. A child login and
staff accounts cannot submit through this route. No content ID is needed, even for type
`content`.

```json
{
  "type": "technical",
  "subject": "Lesson playback",
  "description": "The lesson does not start."
}
```

| Field         | Rules after trimming                                                                    |
| ------------- | --------------------------------------------------------------------------------------- |
| `type`        | Required. Exactly `technical`, `content` or `other`                                     |
| `problem`     | Up to 100 characters. Required and nonblank for `other`, omitted from storage otherwise |
| `subject`     | Required, 1–120 characters                                                              |
| `description` | Required, 1–500 characters                                                              |

Invalid fields and unknown keys return 400. Missing authentication returns 401 and unauthorized
access returns 403. A successful submission returns HTTP 201.

```json
{
  "report": {
    "id": "665f1c2ab7e4d20012a3b4c5",
    "reference": "R-0219",
    "status": "open"
  }
}
```

References use an atomic counter and a unique index. The number has at least four digits
and may have gaps. A parent can have several open general reports.

### Teacher reports

`POST /api/v1/teacher/reports`, for a signed-in teacher, takes the same body and gives the same answer. All
of these reports go to the Platform Admin ([admin-reports.md](admin-reports.md)): `content` is not among
the types, so the review team never sees one.

| `type`             | Show                         |
| ------------------ | ---------------------------- |
| `harassment`       | Harassment or abuse          |
| `parent_behaviour` | Rude or disrespectful parent |
| `child_safety`     | Child safety concern         |
| `session`          | Session or booking problem   |
| `technical`        | Technical problem            |
| `other`            | Other (needs `problem`)      |

`description` is up to 2,000 characters here. A teacher can have several open reports. When one is closed,
the teacher gets the `report_resolved` notice, unless the account is suspended or deactivated.

### Review and resolution

The same team uses `GET /api/v1/content/reports` and `PATCH /api/v1/content/reports/:reportId`
for both kinds. Only Platform Admin may list or decide technical and other general reports. The reviewer and Content Admin see linked reports and general reports explicitly typed content. Filtering by `contentId` returns only reports
on that item. General rows carry `reference`, `type`, `subject`, `description` and, for `other`,
`problem` in place of content fields, reason and details. The common fields are `id`,
`reporterRole`, `status`, `createdAt`, `decidedAt` and `decisionNote`. The review team reads
the submitted text. Account details and family identifiers are excluded. The submission
audit records the role and report ID only. The decision audit records the reviewer and outcome.

A manual decision of `fixed` or `dismissed` closes a general report. In the same transaction the
parent receives one bilingual `report_resolved` inbox notification via `GET /api/v1/notifications`.
Its title identifies the reference and outcome without including report text or the team's note.
A repeated decision returns 409. There is no automatic closure or promised response time.

The Platform Admin assigns, resolves and dismisses the `technical` and `other` ones on the Reports page
([admin-reports.md](admin-reports.md)). `PATCH /api/v1/content/reports/:reportId` closes those two types only
with a nonblank `note`, as `fixed` or as `dismissed`: without it 400 `note_required`. For reports about
content the note stays optional.

The family export includes the parent's reports in `contentReports`. Family deletion removes
the private family link and submitted text. The anonymized row remains reviewable, with no
notification recipient.

## Content-specific submissions and shared review routes

All under `/api/v1`.

| Route                              | Who                                                    | Body or query                      | Answer                            |
| ---------------------------------- | ------------------------------------------------------ | ---------------------------------- | --------------------------------- |
| `POST /content/:id/reports`        | parent, teacher, the content team or child (see below) | `{ reason, details? }`             | 201 `{ report }`                  |
| `GET /content/reports`             | the content team                                       | `status?`, `contentId?`, `before?` | `{ reports, next }`, 20 at a time |
| `PATCH /content/reports/:reportId` | the content team                                       | `{ status, note? }`                | `{ report }`                      |

A QR child may report a published story, or a Faith or Manners lesson (type `lesson`, domain `faith` or `character`: the ones with a video and its ⋯, Mohammad 2026-12-26), matching their age band with active consent. Other content gives 404. The server resolves the child from the login. The owning account remains private and shares the existing one-open-report limit for that content. Reviewers see the role `child` and the submitted report text.

The content team is `content_admin`, `reviewer` and `platform_admin`.

| `reason`        | Show                                        |
| --------------- | ------------------------------------------- |
| `inappropriate` | Not suitable for children                   |
| `incorrect`     | Has a mistake                               |
| `not_for_age`   | Not right for this age                      |
| `other`         | Something else (then `details` is required) |

- `details` and `note` are up to 500 characters.
- The list shows `open` reports unless `status` says `fixed` or `dismissed`.
- A report is closed once, as `fixed` or `dismissed`.

## Errors

| Status | When                                                                          |
| ------ | ----------------------------------------------------------------------------- |
| 400    | an unknown reason, or `other` without `details`                               |
| 403    | the wrong role (the child's own login cannot report)                          |
| 404    | no such content (a draft too, for a family or a teacher) or report            |
| 409    | this person already has an open report on it, or the report is already closed |

## Decisions

1. **The review team sees the role of who reported, never who.** It needs the problem, not the family. Only
   the Platform Admin sees the account, on the Reports page ([admin-reports.md](admin-reports.md)).
2. **A report does not hide the content.** The team archives it when the report is right.
3. **When a family deletes its account,** its reports stay without the person and without the text.
