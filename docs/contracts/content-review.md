# Content review contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: Qussai agreed to the `approved` and `rejected` statuses on 2026-12-13. The shape of
  `rejection` is proposed, for Qussai to agree.
- Code: `apps/api/src/controllers/contentController.js`, `apps/api/src/Models/Content.js`.

A content admin sends content to review. A reviewer approves it, or rejects it with notes. The
author fixes rejected content and sends it again.

## Statuses

| `status`    | Meaning                           | What can happen next                           |
| ----------- | --------------------------------- | ---------------------------------------------- |
| `draft`     | Being written                     | edit, submit, publish (if no review is needed) |
| `in_review` | Waiting for a reviewer            | approve, reject                                |
| `approved`  | Approved, waiting to be published | publish, reject                                |
| `rejected`  | Sent back with notes              | edit, submit again                             |
| `published` | Children can see it               | a new version                                  |
| `archived`  | Replaced by a newer version       | nothing                                        |

## Routes

All under `/api/v1`. They answer `{ content }`.

| Route                              | Who           | Body                  | From                    |
| ---------------------------------- | ------------- | --------------------- | ----------------------- |
| `PATCH /content/:id/submit-review` | Content Admin | none                  | `draft`, `rejected`     |
| `PATCH /content/:id/approve`       | Reviewer      | none                  | `in_review`             |
| `PATCH /content/:id/reject`        | Reviewer      | `{ notes: string[] }` | `in_review`, `approved` |
| `PATCH /content/:id/publish`       | Content Admin | none                  | `draft`, `approved`     |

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

## Errors

| Status | When                                                                         |
| ------ | ---------------------------------------------------------------------------- |
| 400    | no notes, an empty note, more than 10, or a note over 500 characters         |
| 403    | the wrong role, or approving content you created                             |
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
