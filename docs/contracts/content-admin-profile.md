# Content admin profile contract (v1.0)

- Owners: Mousa (the API and the screen), Ola (the design).
- Status: proposed, for Qussai to agree.
- Design: tibyan v2, "content admin" · Admin profile, 434-168251 (and its Editing, tablet, phone,
  Arabic and dark frames).
- Code: `apps/api/src/routes/contentAdminRoutes.js`,
  `apps/api/src/controllers/contentAdminSettingsController.js`.

The content admin's own account: their details, their site language, which notices they get, and a
new email. It follows the parent's settings (`parent-settings.md`). Every route is for the signed-in
content admin only (`authorize("content_admin")`) and takes no user id, so nobody can reach another
account.

## Routes

| Route                                   | Body                                                  | Answer                         |
| --------------------------------------- | ----------------------------------------------------- | ------------------------------ |
| `GET /content-admin/me`                 | none                                                  | `{ account }`                  |
| `PATCH /content-admin/me`               | `{ name?, locale? }`                                  | `{ account }`                  |
| `PATCH /content-admin/me/notifications` | `{ reviewDecisions?, contentReports?, productNews? }` | `{ account }`                  |
| `POST /content-admin/me/email`          | `{ email, password }`                                 | a code goes to the new address |
| `POST /content-admin/me/email/resend`   | none                                                  | another code                   |
| `POST /content-admin/me/email/confirm`  | `{ code }` (6 digits)                                 | `{ email }`                    |

Only the fields sent change; an empty body, or any other field, is a 400.

```json
{
  "account": {
    "id": "…",
    "name": "Huda K.",
    "email": "huda@example.com",
    "role": "content_admin",
    "locale": "en",
    "joinedAt": "2025-09-02T08:00:00.000Z",
    "passwordChangedAt": null,
    "notifications": { "reviewDecisions": true, "contentReports": true, "productNews": false }
  }
}
```

- `passwordChangedAt` is `null` while the password is the first one; the screen then counts from
  `joinedAt`. The password itself changes with `PATCH /auth/password`, as for everyone.
- The theme is kept in the browser, as everywhere in the app.

## The switches

| Switch            | Ola's label           | What it stops                                                     |
| ----------------- | --------------------- | ----------------------------------------------------------------- |
| `reviewDecisions` | Review decisions      | `content_rejected`, `content_approved`, `content_approval_undone` |
| `contentReports`  | Reports on my content | `content_reported`                                                |
| `productNews`     | Product news          | nothing yet: only codes, sessions and payments are emailed        |

`content_published` is always sent. A report the platform admin forwards for review still reaches a
content admin, as it asks for something to be done. Turning `productNews` on keeps the date, as
proof of consent; turning it off clears it.

## A new email

As the parent's (`parent-settings.md`): the password first (`403 wrong_password`), then a 6-digit code
to the new address. Until the code is typed the account keeps its old email. Errors: `same_email`,
`email_taken` (409), `email_not_sent` (503), `wrong_code` with `attemptsLeft`, `code_expired`. The old
address is told once it changed, and the change is audited (`account.email_changed`) without the
addresses.
