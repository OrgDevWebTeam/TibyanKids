# Admin users contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design: "Platform admin", sections 3, 4 and 8).
- Status: proposed on 2026-12-15, for Qussai to agree.
- Code: `apps/api/src/controllers/adminUserController.js`, `apps/api/src/middlewares/confirmPassword.js`.

Platform admins only. All routes are under `/api/v1`.

| Route                              | Body                   | Answer                          |
| ---------------------------------- | ---------------------- | ------------------------------- |
| `GET /admin/users`                 | none                   | `{ total, page, pages, users }` |
| `GET /admin/users/:id`             | none                   | `{ user }`, with `children`     |
| `POST /admin/users/:id/suspend`    | `{ reason, password }` | `{ user }`                      |
| `POST /admin/users/:id/reactivate` | `{ password }`         | `{ user }`                      |

```json
{
  "id": "665f1c2ab7e4d20012a3b4c5",
  "name": "Omar Haddad",
  "email": "omar@example.com",
  "role": "teacher",
  "status": "active",
  "joinedAt": "2026-12-01T09:00:00.000Z"
}
```

## The list

`GET /admin/users?search=&role=&status=&page=&limit=`, the newest accounts first, 20 at a time (100 at
most).

- `search`: 2 to 100 characters of the name or the email, or the whole id.
- `role`: `parent`, `teacher`, `content_admin`, `reviewer` or `platform_admin`.
- `status`: `active`, `pending` (the email is not verified, so they cannot sign in) or `suspended`.

`children` in `GET /admin/users/:id` is how many children depend on the account: a teacher's assigned
ones or a parent's own. Use it for the warning before suspending. For the account's recent activity
use `GET /admin/audit-events?actorId=`.

## Suspending and reactivating

- `password` is the **admin's own** password ("Confirm it's you"), for both.
- `reason`: `shared_login`, `security`, `broke_rules`, `left_the_team`, `asked_by_owner` or `other`.
- Suspending signs the person out of every device at once, and a parent's children out of theirs.
  After reactivating they sign in again.
- A suspended parent's family is closed too: teachers no longer see the children.
- Nothing is deleted. Teachers keep their children and lessons stay booked, so both come back.
- Both are in the audit log: `user.suspended` (with the reason) and `user.reactivated`.

| Status | When                                                                   |
| ------ | ---------------------------------------------------------------------- |
| 400    | a missing or unknown field, or a filter that is not in the lists above |
| 403    | not a platform admin, or `error: "wrong_password"`                     |
| 404    | no such account                                                        |
| 409    | the admin's own account, or an account that is already in that state   |
| 429    | 10 refused tries in 15 minutes                                         |

## Not here yet, and in the design

1. **The note for the audit log.** The log holds no free text, because it can never be changed or
   deleted and a note can name a child. Only the reason is kept.
2. **The email about the suspension.** Email is used only for codes, sessions and payments.
3. **Children in the list.** A child has no account. They are found through their parent.
4. **"Last seen".** It is not saved anywhere.
5. **Deactivate, change role, create user, account recovery and support flags.**
