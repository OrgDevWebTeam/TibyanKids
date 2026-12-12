# Content reports contract (v1.0)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree.
- Code: `apps/api/src/controllers/contentReportController.js`, `apps/api/src/Models/ContentReport.js`.

A parent or a teacher reports a lesson, story or task that is wrong or not suitable (SEC-013). The
content team reads the reports and closes them.

## Routes

All under `/api/v1`.

| Route                              | Who                               | Body or query                      | Answer                            |
| ---------------------------------- | --------------------------------- | ---------------------------------- | --------------------------------- |
| `POST /content/:id/reports`        | parent, teacher, the content team | `{ reason, details? }`             | 201 `{ report }`                  |
| `GET /content/reports`             | the content team                  | `status?`, `contentId?`, `before?` | `{ reports, next }`, 20 at a time |
| `PATCH /content/reports/:reportId` | the content team                  | `{ status, note? }`                | `{ report }`                      |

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

1. **The team sees the role of who reported, never who.** It needs the problem, not the family.
2. **A report does not hide the content.** The team archives it when the report is right.
3. **When a family deletes its account,** its reports stay without the person and without the text.
