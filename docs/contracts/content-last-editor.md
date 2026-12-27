# Content last editor contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: agreed with Qussai on 2026-12-13.
- Code: `apps/api/src/features/content/controllers/contentController.js`, `apps/api/src/features/content/models/Content.js`.

The content editor shows who saved the content last, such as "saved 2 min ago by Huda K.".

## The field

Every content item the API returns from `/api/v1/content` to the content team has `updatedBy`. The
content team is `content_admin`, `reviewer` and `platform_admin`.

```json
{
  "updatedAt": "2026-12-13T10:42:00.000Z",
  "updatedBy": { "id": "665f1c2ab7e4d3a1c0f9e8d7", "name": "Huda K." }
}
```

It is in the list, one item, the versions, and the answers of create, edit, submit, approve, publish
and new version.

- The API fills it in. A request that sends `updatedBy` is refused with 400.
- It is `null` for content from before this field, and when the account no longer exists.

## Decisions

1. **Only an edit changes it:** creating, editing a draft, or making a new version. Submitting,
   approving and publishing do not. They do change `updatedAt`.
2. **Parents, teachers and children never get it.** The field is missing from their answers.
