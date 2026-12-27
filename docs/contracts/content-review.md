# Content review contract (v1.4)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: Qussai agreed to the `approved` and `rejected` statuses on 2026-12-13. `rejection`,
  the chosen reviewer, the notifications, the problems and the history are proposed, for Qussai to agree.
- Code: `apps/api/src/features/content/controllers/contentController.js`, `apps/api/src/features/content/models/Content.js`.

A content admin sends content to review. A reviewer approves it, or rejects it with notes. The
author fixes rejected content and sends it again.

## Statuses

| `status`    | Meaning                           | What can happen next                           |
| ----------- | --------------------------------- | ---------------------------------------------- |
| `draft`     | Being written                     | edit, submit, publish (if no review is needed) |
| `in_review` | Waiting for a reviewer            | approve, reject, taken back by the author      |
| `approved`  | Approved, waiting to be published | publish, reject, taken back by the author      |
| `rejected`  | Sent back with notes              | edit, submit again                             |
| `published` | Children can see it               | a new version                                  |
| `archived`  | Replaced or withdrawn             | correction draft only after report withdrawal  |

## Taking content back

The author can edit content until it is published. `PATCH /content/:id/withdraw` (content team, no
body) makes what is `in_review` or `approved` a `draft` again and clears the approval, its day and
when it was sent, so nothing a reviewer has not read can be published. A story comes back with its
missions. A `draft` or `rejected` item stays as it is (200); `published` and `archived` answer 409. It
is audited as `content.updated` with the reason `withdrawn`. The author then edits it and sends it to
review again.

## Routes

All under `/api/v1`. They answer `{ content }`.

| Route                              | Who                                                       | Body                     | From                    |
| ---------------------------------- | --------------------------------------------------------- | ------------------------ | ----------------------- |
| `PATCH /content/:id/submit-review` | Content Admin                                             | none                     | `draft`, `rejected`     |
| `PATCH /content/:id/approve`       | Reviewer                                                  | `{ publishDate, note? }` | `in_review`             |
| `PATCH /content/:id/reject`        | Reviewer                                                  | `{ notes: string[] }`    | `in_review`, `approved` |
| `PATCH /content/:id/publish`       | Authorized staff or Reviewer (approved only for Reviewer) | none                     | `draft`, `approved`     |

A Platform Admin can use all four. `GET /content?status=` takes every status above.

`notes` has 1 to 10 notes, one for each thing to fix, each up to 500 characters.

## The rejection

The content team gets `rejection` with every content item. It is `null` when there is none.

```json
{
  "status": "rejected",
  "rejection": {
    "notes": ["Shorten the title", "The question is not clear"],
    "by": { "id": "665f1c2ab7e4d3a1c0f9e8d7", "name": "Sh. Yusuf" },
    "at": "2026-12-13T10:42:00.000Z"
  }
}
```

`by` is `null` when the account no longer exists.

## Correcting a withdrawn version

Content Admin or Platform Admin can use the existing POST /content/:id/new-version on a report-withdrawn version even after dismissal. An active draft or a newer published version prevents another correction from the same source. The original stays archived with its history. The correction requires a fresh submission, approval date and manual publication. Approval and subsequent date edits use the same publishDate field.

## Moderation and scheduling

All paths use the /api/v1 prefix. GET /content?queue=true is restricted to the content team. Optional q searches title, content ID and submitter name. ageBand filters submissions. sort accepts oldest (default) and newest. page starts at 1, limit defaults to 20 and is capped at 100. The response contains items, ageBands, total, page and pages. Each item includes id, title, type, ageBand, submitter, submittedAt, assigned and unavailable. The latest successful submission audit supplies the name and waiting start. Missing history stays null. A missing or inactive assigned account is flagged without inferring availability from login times.

GET /content/:id includes today, timeZone and content.reviewComments for the team. POST /content/:id/review-comments accepts a nonblank note up to 500 characters while in review. The reviewer or Platform Admin can comment. Authors get a private notification without comment text. Comments remain on that version.

Approval now requires publishDate (YYYY-MM-DD) in the configured publication timezone, today or later. Older clients must send it. Optional note uses the same length limit. Rejection still requires at least one nonblank note. Approval and scheduling commit together. Midnight only enables manual publication. PATCH /content/:id/undo-approval with an empty object returns an approved version to review, clears approval and scheduling, audits the transition and notifies the author. Only the approver or Platform Admin may undo before publication. No screen uses the reviewer routes below.

## The chosen reviewer

| Route                         | Who                           | Body                             | Answer                                |
| ----------------------------- | ----------------------------- | -------------------------------- | ------------------------------------- |
| `GET /content/reviewers`      | the content team              | none                             | `{ reviewers: [{ id, name, role }] }` |
| `PATCH /content/:id/reviewer` | Content Admin, Platform Admin | `{ reviewerId: string \| null }` | `{ content }`                         |

Every content item has `assignedReviewer`: `{ id, name }`, or `null`. It can change while the content
is `draft`, `rejected` or `in_review`. A `reviewerId` of `null` takes the choice away.

`assignedReviewer` is who was chosen. `reviewedBy` is who really approved it.

## The author's notifications

They come from `GET /notifications` like all the others, with the `contentId` to open. **v1.4:**
the sentences and the line under them (`details`) are Ola's Notifications page (tibyan v2, "content
admin", 217-166464). Notices saved before keep their old words.

| `type`              | When                      | `title.en`                        | `details.en`                                                       |
| ------------------- | ------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| `content_rejected`  | a reviewer sent it back   | “Honesty challenge” was rejected  | Edit it, then resend it to review.                                 |
| `content_approved`  | a reviewer approved it    | “Honesty challenge” was approved  | The Review Admin approved it. See it in In review, under Approved. |
| `content_published` | someone else published it | “Honesty challenge” is live       | Children can now see it on the Manners planet.                     |
| `content_reported`  | someone reported it       | New report on “Honesty challenge” | A parent reported a content issue. (only the role, never who/what) |

- **`note`** (new, `content_rejected` only): the reviewer's first note, read from the content
  when the list is shown, and only for its author. It is never saved in the inbox, and it is gone
  once the content is approved. The screen shows it before `details`.
- **`total`** (new, next to `unread`): how many notices the user has, for "All · 6".

## The reviewer's notification

`content_review_requested` ("Honesty challenge" is waiting for your review) is for the chosen
reviewer, with the `contentId` too. They get it each time the content is submitted, and when they
are chosen while it is already in review. With no chosen reviewer, nobody gets it.

## What stops it

`GET /content/:id/problems` (the content team) answers with everything that is missing before the
content can be submitted, and before it can be published. An empty list means it can go on.

```json
{
  "submit": [
    {
      "code": "competency_missing",
      "field": "competencies",
      "message": "Add at least one competency"
    }
  ],
  "publish": [
    {
      "code": "competency_missing",
      "field": "competencies",
      "message": "Add at least one competency"
    },
    { "code": "approval_missing", "field": null, "message": "A reviewer must approve it first" }
  ]
}
```

When submitting or publishing is refused for these reasons, the 409 has the same list as `problems`.
Show your own text for each `code`. More codes will come, so show `message` for one you do not know.

## The history

`GET /content/:id/history?before=` (the content team) is what the team did to the content, in all its
versions, the newest first, 50 at a time. `next` is the `before` of the next page, or `null`.

```json
{
  "events": [
    {
      "id": "693d4c1ab7e4d3a1c0f9e8d7",
      "action": "content.updated",
      "at": "2026-12-13T10:42:00.000Z",
      "version": 1,
      "by": { "id": "665f1c2ab7e4d3a1c0f9e8d7", "name": "Huda K." },
      "role": "content_admin",
      "fields": ["title", "level"]
    }
  ],
  "next": null
}
```

- `action` is `content.created`, `content.updated`, `content.version_created`, `content.submitted`,
  `content.approved`, `content.rejected`, `content.reviewer_changed`, `content.published`,
  `content.archived` or `content.report_decided`.
- `fields` is the names of the changed fields, for `content.updated`. It is empty for the others.
- `by` is `null` when the account no longer exists.

## Errors

| Status | When                                                                         |
| ------ | ---------------------------------------------------------------------------- |
| 400    | no notes, an empty note, more than 10, or a note over 500 characters         |
| 403    | the wrong role, or approving content you created                             |
| 400    | `reviewerId` is not an active reviewer or Platform Admin                     |
| 409    | choosing the author as the reviewer, or after the approval                   |
| 404    | no such content                                                              |
| 409    | the status does not allow it, or it needs an approval before it is published |

## Decisions

1. **Quran and faith content always needs a review** (Mohammad, 2026-12-13), and so do Quran tasks
   and family tasks. The API sets `reviewRequired` to `true`, whatever the request says. Content that
   was already published stays published.
2. **The notes stay while the content is reviewed again,** so the reviewer sees what was asked for.
   An approval removes them.
3. **Approved content can still be sent back** until it is published. It loses its approval.
4. **Parents, teachers and children never get `rejection`,** or any content that is not published.
5. **The audit log records who submitted, approved and rejected, and when,** never the notes.
6. **Any reviewer can decide,** not only the chosen one, so content never waits for someone who is
   away.
7. **Choosing a reviewer is not an edit.** It does not change `updatedBy` or `updatedAt`.
8. **Nobody is told what they did themselves.** An author who publishes their own content gets no
   notification.
9. **A notification never has the reviewer's notes or the report's text,** and never says who
   reported. The app reads them from the content and the reports.
10. **Content needs a competency before it is submitted,** not only before it is published, as the
    design says.
11. **The history leaves out reports by families and teachers,** because the team never sees who
    reported. It comes from the audit log, so nobody can change it.
