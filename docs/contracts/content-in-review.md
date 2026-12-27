# Content in review contract (v1.0)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/features/content/controllers/sentController.js`, `apps/api/src/features/content/models/Content.js`
  (`submittedAt`), `apps/api/src/features/content/controllers/contentController.js` (`submitForReview`),
  `apps/api/src/features/content/validation/contentValidation.js` (`sentContentQuery`).

The content admin's In review page (tibyan v2, "content admin" · In review, 434-166809) shows
"Everything you sent to the Review admin · they approve or reject each item", in four tabs with
their counts (All, In review, Approved, Rejected), and the reviewer's notes under rejected items.

## New field: `Content.submittedAt`

The date the content was last sent to review. `PATCH /content/:id/submit-review` sets it, also
when rejected content is sent again. Content sent before this field has none; the page shows its
last edit instead.

## What I sent: `GET /api/v1/content/sent`

Content admins and platform admins. Only what the signed-in person made (`createdBy`).

| Option                | Values                                           | Default |
| --------------------- | ------------------------------------------------ | ------- |
| `tab`                 | `all`, `in_review`, `approved`, `rejected`       | `all`   |
| `type`                | a content type                                   | —       |
| `domain`              | a domain (Faith is `faith`, Manners `character`) | —       |
| `family`              | `true`: only family tasks; `false`: none of them | —       |
| `search`              | words of the title, or the code (`CW-0124`)      | —       |
| `submittedWithinDays` | `1`, `7` or `30`                                 | —       |
| `page`, `limit`       | as in `GET /content` (limit at most 100)         | 1, 20   |

- **In review:** `status: in_review`.
- **Approved:** `status: approved`, and also `published` once a reviewer approved it
  (`approvedAt` is set). Content published without a review is not in the list.
- **Rejected:** `status: rejected`, with `rejection { notes, by { id, name }, at }`.
- Newest sent first (`submittedAt`, then the last edit).

```json
{
  "status": "success",
  "total": 8,
  "page": 1,
  "pages": 1,
  "counts": { "all": 8, "in_review": 3, "approved": 3, "rejected": 2 },
  "items": [
    {
      "_id": "…",
      "code": "CW-0117",
      "title": "…",
      "type": "lesson",
      "status": "rejected",
      "submittedAt": "…",
      "rejection": { "notes": ["…"], "by": { "id": "…", "name": "…" }, "at": "…" },
      "story": null
    }
  ]
}
```

`counts` follows the type, domain, search and day filters, not the tab, so every tab shows the same
counts. Items are the team view of `GET /content`, with `story` for missions.

Anything else gives 400; reviewers, teachers and families get 403.

## Open questions

1. **Qussai:** is `submittedAt` on `Content` fine, or should the date come from the audit log
   (`content.submitted`)?
