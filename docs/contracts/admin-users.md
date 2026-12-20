# Admin users contract (v1.1)

- Owners: Mousa (the API), Osama (the screens), Ola (the design: "Platform admin", sections 3, 4 and 8).
- Status: proposed on 2026-12-15, for Qussai to agree. v1.1 adds new accounts and roles.
- Code: `apps/api/src/controllers/adminUserController.js`, `apps/api/src/middlewares/adminConfirmation.js`.

Platform admins only. All routes are under `/api/v1`.

| Route                              | Body                                              | Answer                          |
| ---------------------------------- | ------------------------------------------------- | ------------------------------- |
| `GET /admin/users`                 | none                                              | `{ total, page, pages, users }` |
| `GET /admin/users/:id`             | none                                              | `{ user }`, with `children`     |
| `POST /admin/users/:id/suspend`    | `{ reason, password, confirmationId }`            | `{ user }`                      |
| `POST /admin/users/:id/reactivate` | `{ password, confirmationId }`                    | `{ user }`                      |
| `POST /admin/users`                | `{ name, email, role, password, confirmationId }` | 201, `{ user, codeSent }`       |
| `PATCH /admin/users/:id/role`      | `{ role, password, confirmationId }`              | `{ user }`                      |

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

## Customers tab

`GET /api/v1/admin/users?scope=customers` accepts the same search, status and paging fields
with an optional display filter `role=parent|teacher|admin`. Admin covers content_admin,
reviewer and platform_admin. Rows keep their actual roles. Child profiles and analytics
support are excluded. `accounts` and `needAttention` are unfiltered totals in this scope.
`total` is the filtered count. The provisional attention rule matches Dashboard.

Bulk suspension uses the existing password-confirmed suspension endpoint once per selected
account, stopping on the first error. Earlier successes remain committed and are reported.
Refresh before retrying an uncertain outcome. There is no customer export permission.

## The list

`GET /admin/users?search=&role=&status=&page=&limit=`, the newest accounts first, 20 at a time (100 at
most).

- `search`: 2 to 100 characters of the name or the email, or the whole id.
- `role`: `parent`, `teacher`, `content_admin`, `reviewer` or `platform_admin`.
- `status`: `active`, `pending` (the email is not verified, so they cannot sign in) or `suspended`.

`children` in `GET /admin/users/:id` is how many children depend on the account: a teacher's (assigned
to them, or with a weekly lesson or request booked) or a parent's own. Use it for the warning before suspending. For the account's recent activity
use `GET /admin/audit-events?actorId=`.

## Staff workspace

`GET /admin/users?scope=staff` supports the same search, status and pagination and an exact
staff role. It returns filtered `total`, unfiltered `accounts` and `roleCounts` for teacher,
content_admin, reviewer and platform_admin. `GET /admin/users/:id?scope=staff` excludes
nonstaff and adds `invitedBy`, the latest five audit summaries (action, result, timestamp),
`upcomingGroups` (active group sessions still to end), and a teacher profile with public
experience fields and qualifications (name, institution, year and subjects). Customers uses
`scope=customers&role=teacher` to filter accounts and shares the Staff detail request.
Only Customers and Staff appear in Users. Both legacy Platform Admin bookmarks remain protected.
`/:locale/admin/assignments` redirects to `/:locale/admin/users/assignments`, which retains
the existing assignment tools for compatibility. Held sessions are unknown. The children count covers active assignments only.

Role PATCH accepts an optional `fromRole` precondition (409 if stale). Neither the invitation nor
the role endpoint can grant platform_admin. Verified attempts return 403 with `owner_required`
and a denied audit reference. Successful role and status changes include `auditId`.
No assignment moves automatically.

## New accounts and roles

`role` for invitations and role changes is `teacher`, `content_admin` or `reviewer`. Parents sign up themselves, and a
parent's account cannot become a staff account. `password` is the **admin's own** password, for both.

A new account:

1. The admin sends the name, email and role. The account is `pending`.
2. The person gets a 6-digit code by email. **Nobody else knows their password,** not even the admin.
3. They open "Forgot password" in the web app, at the step where the code and a new password are
   typed (`POST /auth/reset-password`), and then log in. The account is now `active`.

The code works for 15 minutes. If it ran out, or `codeSent` is `false`, they type their email in
"Forgot password" to get a new one. Tell the admin to say this to the person. After the first password,
content admins, reviewers and platform admins can no longer set one by email (`forgot-password.md`).

Changing a role signs the person out of every device. A teacher with children or coming group sessions
keeps the role until those have ended (409, with the number in `message`), so no family loses a lesson
without anyone seeing it. The audit log gets `user.created` and `role.changed`, with the old and new role.

## Suspending and reactivating

- `password` is the **admin's own** password ("Confirm it's you"), for both.
- `reason`: `shared_login`, `security`, `broke_rules`, `left_the_team`, `asked_by_owner` or `other`.
- Suspending signs the person out of every device at once, and a parent's children out of theirs.
  After reactivating they sign in again.
- A suspended parent's family is closed too: teachers no longer see the children.
- Nothing is deleted. Teachers keep their children and lessons stay booked, so both come back.
- Both are in the audit log: `user.suspended` (with the reason) and `user.reactivated`.

| Status | When                                                                                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | a missing or unknown field, or a filter that is not in the lists above                                                                                     |
| 403    | not a platform admin, or `error: "wrong_password"`                                                                                                         |
| 404    | no such account                                                                                                                                            |
| 409    | the admin's own account, an account already in that state or role, an email in use, a parent's role, or a teacher who still has children or group sessions |
| 429    | 10 wrong passwords in 15 minutes                                                                                                                           |

## Not here yet, and in the design

1. **The note for the audit log.** The log holds no free text, because it can never be changed or
   deleted and a note can name a child. Only the reason is kept.
2. **The email about the suspension.** Email is used only for codes, sessions and payments.
3. **Children in the list.** A child has no account. They are found through their parent.
4. **"Last seen".** It is not saved anywhere.
5. **Deactivate.** Account recovery is in [its own contract](admin-account-recovery.md).

See [Support Flags](admin-support-flags.md) for account filtering and flag summaries.
