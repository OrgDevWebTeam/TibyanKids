# Content drafts contract (v1.0)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/features/content/controllers/draftController.js`, `apps/api/src/features/content/controllers/contentController.js`
  (`listContent`), `apps/api/src/features/content/validation/contentValidation.js`.

The content admin's Drafts page (tibyan v2, "content admin" · 13 · Drafts, 434-165385) lists
"Everything you saved and haven't sent to review yet", and its "Delete this draft?" dialog says the
draft "and its files are removed. You can't undo this."

## My drafts: `GET /api/v1/content?status=draft&mine=true`

`mine=true` (the only value; anything else is refused with 400) keeps the list to what the
signed-in person made (`createdBy`). It is for the content team; families and teachers still see
only published content. It works with every other option of the list (`search`, `type`, `domain`,
`editedWithinDays`, `sort=edited`, `page`, `limit`).

## Delete a draft: `DELETE /api/v1/content/:id/draft`

Removes a draft for good. Content admins and platform admins.

| Answer | When                                                          |
| ------ | ------------------------------------------------------------- |
| 200    | `{ "status": "success", "deleted": ["<id>", …] }`             |
| 403    | Someone else made the draft                                   |
| 404    | No such content (or not an id)                                |
| 409    | It is not a draft, or it belongs to a published story package |

- **A story** goes with its package and with its missions that are still the author's drafts.
  `deleted` lists them all.
- **A mission of a story** leaves the story: as the second mission, the package's `secondTaskId`
  becomes `null`. As the story's own mission, the draft package goes too (a package always has its
  mission). The story stays, and gets a new mission the next time its Mission step is saved.
- **Files:** the video and the learning material are removed once the drafts are gone, unless
  another version still uses the same file (a new version starts with its published version's
  files).
- Each deleted item writes `content.deleted` to the audit log.
- `DELETE /api/v1/content/:id` (archive) does not change.

## Open questions

1. **Qussai:** archived content is kept, but a deleted draft is gone, as Ola's dialog says. Is a
   real delete fine for drafts that never went to review?
