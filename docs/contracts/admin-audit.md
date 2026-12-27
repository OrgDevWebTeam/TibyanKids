# Admin audit log and child picker contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design: "Platform admin", Audit log and
  Assignments).
- Status: proposed on 2026-12-15, for Qussai to agree.
- Code: `apps/api/src/features/admin/controllers/adminController.js`, `adminChildrenController.js`.

All routes are for platform admins only. Unknown or invalid parameters give a 400.

## 1. `GET /api/v1/admin/audit-events`

The filters that already worked stay the same: `action`, `result`, `actorId`, `targetId`, `from`,
`to`, `page`, `limit`. New:

| Parameter | What it does                                                                                                                                   |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `q`       | 2 to 100 characters. A whole id finds the event, or the events of that actor or target. Other text finds accounts by letters of name or email. |
| `role`    | The actor's role when the event was written: `child`, `parent`, `teacher`, `content_admin`, `reviewer`, `platform_admin`                       |

- The design's **Actor** list: use `actorId`. The accounts to list come from `GET /admin/users`
  (`admin-users.md`).
- Search by letters looks at accounts only. A child is found by their id, never by name.

Each event has one new field, `actorName`:

```json
{
  "_id": "665f1c2ab7e4d20012a3b4c5",
  "action": "role.changed",
  "result": "success",
  "actorId": "665f1c2ab7e4d20012a3b4c6",
  "actorRole": "platform_admin",
  "actorName": "Huda",
  "targetType": "User",
  "targetId": "665f1c2ab7e4d20012a3b4c7",
  "meta": { "fromRole": "teacher", "toRole": "content_admin" },
  "createdAt": "2026-12-15T09:00:00.000Z"
}
```

`actorName` is `null` when nobody acted (the system), when the account was deleted, and for every
event with `actorRole: "child"`. A child's own login writes the parent's id, so the parent's name
would be wrong there.

## 2. Export (superseded)

The historical GET contract below is replaced by [the password-confirmed POST](admin-audit-log.md). Do not send credentials in URLs.

The same filters as above, without `page` and `limit`, and:

| Parameter | What it does                                                                                               |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| `reason`  | **Required.** `incident`, `security_review`, `legal_request`, `family_request`, `regular_check` or `other` |
| `format`  | `csv` (the default) or `json`                                                                              |

- **Breaking:** an export without `reason` is now a 400. The web's Export button must send it.
- The `audit.exported` event keeps the reason, the format and the filter names, never their values:
  `meta.reason` is for example `incident; json; filters: action,q`.
- Both files hold at most 5000 events, newest first. `X-Export-Truncated: true` says more matched.
- Both have the same fields: `createdAt, action, result, actorId, actorRole, targetType, targetId,
meta`. No names: an exported file leaves the platform.
- JSON: `{ "exportedAt": "...", "truncated": false, "items": [ { ...the fields } ] }`, file name
  `audit-events-2026-12-15.json`.

## 3. `GET /api/v1/admin/children?search=ra&limit=20`

The list to pick a child from in the Assign dialog.

- `search` is required: 2 to 50 letters of the child's name, or the child's whole id.
- `limit`: 1 to 50, default 20. Sorted by name.
- Only children whose parent gave consent: the others cannot be given a teacher.
- Each search writes `child.data_accessed` to the audit log, without the search text.

```json
{
  "children": [
    { "id": "665f...", "name": "Rania", "ageBand": "9-11", "parentName": "Parent 1", "teachers": 1 }
  ]
}
```

`teachers` is how many active teachers the child has. There is no birth date, photo or level.

**Teachers to pick from** need no new route: `GET /admin/users?role=teacher&status=active`
(`admin-users.md`, after that pull request is merged).

## Not here

1. Classes, schools and invitations in the Assign dialog: a product decision (gap 4.11).
2. Names in the exported files, on purpose.
