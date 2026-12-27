# Admin users contract (v1.2)

- Owners: Mousa (the API), Osama (the screens), Ola (the design: "Platform admin", sections 3, 4 and 8).
- Status: proposed on 2026-12-15, for Qussai to agree. v1.1 adds new accounts and roles, v1.2 deactivating and exporting.
- Code: `apps/api/src/features/admin/controllers/adminUserController.js`, `apps/api/src/shared/middleware/adminConfirmation.js`.

Platform admins only. All routes are under `/api/v1`.

| Route                              | Body                                                 | Answer                          |
| ---------------------------------- | ---------------------------------------------------- | ------------------------------- |
| `GET /admin/users`                 | none                                                 | `{ total, page, pages, users }` |
| `GET /admin/users/:id`             | none                                                 | `{ user }`, with `children`     |
| `POST /admin/users/:id/suspend`    | `{ reason, password, confirmationId }`               | `{ user }`                      |
| `POST /admin/users/:id/deactivate` | `{ reason, password, confirmationId }`               | `{ user }`                      |
| `POST /admin/users/export`         | `{ ids, content, reason, password, confirmationId }` | a CSV file                      |
| `POST /admin/users/:id/reactivate` | `{ password, confirmationId }`                       | `{ user }`                      |
| `POST /admin/users`                | `{ name, email, role, password, confirmationId }`    | 201, `{ user, codeSent }`       |
| `POST /admin/users/:id/invite`     | none                                                 | `{ status }`                    |
| `POST /admin/users/:id/delete`     | `{ reason, email, password, confirmationId }`        | `{ auditId, auditedAt }`        |
| `POST /admin/users/check-email`    | `{ email }`                                          | `{ available, account }`        |
| `PATCH /admin/users/:id/role`      | `{ role, password, confirmationId }`                 | `{ user }`                      |

```json
{
  "id": "665f1c2ab7e4d20012a3b4c5",
  "name": "Omar Haddad",
  "email": "omar@example.com",
  "role": "teacher",
  "status": "active",
  "joinedAt": "2026-12-01T09:00:00.000Z",
  "lastActiveAt": "2026-12-20T09:30:00.000Z"
}
```

The account also keeps the countries and time zones it was used from in the last day of use
([admin-support-flags.md](admin-support-flags.md), "Shared login"). They are not in these answers.

`lastActiveAt` is when the person last used the account while signed in, to 5 minutes. It is `null`
for an account not used since this was first kept (December 2026). A child's own login does not
count as the parent's. Only the latest time is kept (`apps/api/src/shared/security/lastActive.js`), and it is in
the parent's own data export.

## Customers tab

`GET /api/v1/admin/users?scope=customers` lists parents only, with the same search, status and paging fields and no
`role` (400). `accounts` and `needAttention` are unfiltered totals in this scope. `total` is the
filtered count. The provisional attention rule is the Dashboard's, which counts the staff too.

`GET /admin/users/:id?scope=customers` is a parent's details (404 for staff) and adds
`plan: { type, state }`, as in [admin-subscriptions.md](admin-subscriptions.md): `free`, `starter`,
`family`, `family_plus` or `custom`.

Bulk suspension and deactivation use the password-confirmed endpoint once per selected
account, stopping on the first error. Earlier successes remain committed and are reported.
Refresh before retrying an uncertain outcome. An export is one request for all of them.

## The list

`GET /admin/users?search=&role=&status=&page=&limit=`, the newest accounts first, 20 at a time (100 at
most).

- `search`: 2 to 100 characters of the name or the email, or the whole id.
- `role`: `parent`, `teacher`, `content_admin`, `reviewer` or `platform_admin`.
- `status`: `active`, `pending` (the email is not verified, so they cannot sign in), `suspended` or `deactivated`.

`children` in `GET /admin/users/:id` is how many children depend on the account: a teacher's (assigned
to them, or with a weekly lesson or request booked) or a parent's own. Use it for the warning before suspending or deactivating.
A parent's details show it as "Children on this account". For the account's recent activity
use `GET /admin/audit-events?actorId=`.

## Staff workspace

`GET /admin/users?scope=staff` supports the same search, status and pagination and an exact
staff role. It returns filtered `total`, unfiltered `accounts` and `roleCounts` for teacher,
content_admin, reviewer and platform_admin. `GET /admin/users/:id?scope=staff` excludes
nonstaff and adds `invitedBy`, the latest five audit summaries (action, result, timestamp),
`upcomingGroups` (active group sessions still to end), and a teacher profile with public
experience fields and qualifications (name, institution, year and subjects). New staff accounts are
made here. A platform admin's row has no role control.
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
2. The person gets an invitation by email, with their role, a 6-digit code and a link to
   `/:locale/set-password#email=...`. **Nobody else knows their password,** not even the admin. The email
   is after the `#`, so it reaches no server log.
3. On that page they type the code and choose a password (`POST /auth/reset-password`), and then log
   in. The code also proves the email is theirs. The account is now `active`.

The code works once, for 24 hours, with 5 tries. If it ran out, or `codeSent` is `false`, the admin sends
a new one with `POST /admin/users/:id/invite` (409 once the password is set, 429 after 5 codes in an
hour, audited as `user.invite_resent`), or the person asks for one on the same page. The invite route
needs no password: it changes no access and only writes to the account's own email. After the first password,
content admins, reviewers and platform admins can no longer set one by email (`forgot-password.md`).

Changing a role signs the person out of every device. A teacher with children or coming group sessions
keeps the role until those have ended (409, with the number in `message`), so no family loses a lesson
without anyone seeing it. The audit log gets `user.created` and `role.changed`, with the old and new role.

## Suspending, deactivating and reactivating

**Suspended** means held back for now. **Deactivated** means closed, for example when someone left the
team. Both work the same way for every role, and an admin can open both again:

| Now               | Can become               |
| ----------------- | ------------------------ |
| active or pending | suspended or deactivated |
| suspended         | active or deactivated    |
| deactivated       | active                   |

- `password` is the **admin's own** password ("Confirm it's you"), for all three.
- `reason`: `shared_login`, `security`, `broke_rules`, `left_the_team`, `asked_by_owner` or `other`.
- Both sign the person out of every device at once, and a parent's children out of theirs.
  After reactivating they sign in again.
- When they sign in with the right password or Google, they are told that the account is suspended or
  deactivated ([login.md](login.md)).
- The parent's family is closed too: teachers no longer see the children, and no payment is taken.
- A deactivated account does not count as needing attention on the Dashboard.
- Nothing is deleted. Teachers keep their children and lessons stay booked, so both come back.
- The person is told by email, with the reason, if their email was verified ([admin-emails.md](admin-emails.md)).
- All are in the audit log: `user.suspended` and `user.deactivated` (with the reason) and
  `user.reactivated`.

## Deleting

`POST /admin/users/:id/delete` removes an account for good, of any role and in any state except the admin's own.
It cannot be undone. To block a person or keep the data, deactivate the account instead.

- `email` is the account's own email, typed again. Another one is 409 `email_mismatch`.
- **A parent** goes with the family, every child and all their data, exactly as when the parent does it
  (`apps/api/src/features/accounts/services/deleteAccount.js`). The plan ends and PayPal forgets the saved accounts first. If a payment is still on its
  way or PayPal cannot be reached: 503 `payments_open`. If a recording cannot be removed: 503 `files_left`. The account
  stays in both cases and can be tried again. No refund is made.
- **A teacher** with children, lessons or coming group sessions is refused (409), as for a role change.
- **Staff**: the account, profile, picture, hours and notifications go. Content, reviews, notes and past sessions
  stay, without a name.
- What remains of anyone: the audit log (ids only), consent records, and payments without who paid.
- The email is free again, also for a staff account. The person is told by email ([admin-emails.md](admin-emails.md)).
- Audited as `user.deleted`, in the same transaction, with the reason and the old role.

## One email, one account

An email belongs to one account on the whole platform: parent or staff, and pending, suspended and deactivated ones
too. Capitals and spaces around it make no difference. `POST /admin/users/check-email` says so before the admin's password
is asked: `{ available, account: { id, role, status } | null }`. `POST /admin/users` checks again (409 `email_in_use`), and the
database allows an email only once, so two admins at the same moment cannot both make it.

## Exporting

`POST /admin/users/export` gives 1 to 100 accounts of any role as one CSV file, which Excel opens with
Arabic names as they are. `404` if one of them does not exist, so a file never misses an account.

- `content: "details"`: one line for each account: id, name, email, role, status, number of children,
  plan (parents), country, and when it was verified, made and last used.
- `content: "activity"`: what the audit log holds about them, newest first: the date, what was done, the
  result, by whom (the account's owner or a role, never another person's name) and the reason. At most
  5,000 events, with `X-Export-Truncated: true` when there are more. What a child did with their own
  login is left out.
- `reason`: as for the audit log's export ([admin-audit-log.md](admin-audit-log.md)).

No child is named, and no password, code or token is in the file. Each account gets a
`user.data_exported` event before the file is sent. A parent's whole family data is another file, which
only the parent can download (`GET /families/me/export`).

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

Account recovery is in [its own contract](admin-account-recovery.md).

See [Support Flags](admin-support-flags.md) for account filtering and flag summaries.
