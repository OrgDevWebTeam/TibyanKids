# Platform Admin support flags

All paths below are relative to /api/v1/admin/support-flags. Platform Admin only. Responses are private and must not be cached. An admin makes a flag, or the platform raises one itself (see Shared login).

- GET / accepts search (user name or reason), owner (eligible account ID or unassigned), priority (low, medium, high), status (open, in_progress, resolved), page and limit. Returns items, page, pages, total, owners and counts. Counts cover all statuses under the other filters. Only active verified Platform Admins are eligible owners.
- POST / takes targetType (User, always), targetIds (one to eight distinct accounts, parents or staff), reason, description, priority and optional owner. Creates one open flag per target atomically. Returns 201 and flags.
- GET /:id returns flag, owners and related audit events. Use the flag ID for API calls and its reference for display. Private description, internal notes, history and resolution belong to the case. General audit metadata excludes case text.
- PATCH /:id takes version and changes to owner (null clears), priority or status (in_progress only).
- POST /:id/notes takes version and text. POST /:id/resolve requires version, outcome and note. Resolution records the administrator and time. The outcome must be an exact code from the table below. The separate note is required for every outcome (1–2000 characters after trimming). Invalid submissions return 400. No reopening or closure email workflow is defined.
- Writes use transactional audit records. Reload after a stale version conflict (409). Suspension follows the existing account workflow and leaves the case unchanged.

## Who handles a flag

Only the assigned admin (the owner) changes, notes or resolves a flag, or starts an account recovery
from it. The API checks this inside the transaction of each write:

- Another admin gets 403 `not_owner`. Everyone can still read the case.
- A flag without an owner can only be assigned (`{ version, owner }`), by any admin, to anyone.
  Everything else gets 403 `not_assigned`. An admin who takes it for themselves may also change its
  priority and status in the same request.
- The owner hands a flag over, or releases it, by changing `owner`.
- An owner who is no longer an active admin counts as none, so a flag is never stuck.

The page shows admins by name only, never an id. The name of the flagged person opens their details.

## Shared login

The platform raises a flag when an account, a parent's or staff's, is used from two places within 24
hours. A place is the country of the request's address and the time zone the browser reports
(`X-Time-Zone`). Two places differ when both countries are known and are not the same, or when the
clocks of the two time zones show another time.

- `automatic` is `shared_login`, `creator` is null, priority is medium, and there is no owner.
  `GET /:id` adds `places`: `{ country, timeZone, at }` for each of the two.
- At most one in 30 days for an account, and none while the last one is unresolved.
- It is a sign and not a proof: travel, a family in two places or a VPN look the same. Nothing happens
  to the account by itself.
- The country comes from a file inside the app (`apps/api/src/shared/security/ipCountry.js`, public domain).
  The address is never saved, logged or sent anywhere. The account keeps only the countries and time
  zones of the last day of use, and the parent's data export has them. Deleting the account removes them,
  also from its flags.
- Child logins do not count: a child may learn in another place than the parent.
- **`TRUST_PROXY` must be right in production** (`apps/api/.env.example`). Without it every request
  has the proxy's address and no country is known. Time zones still work.
- The country file ages. Update `@ip-location-db/geo-whois-asn-country-mmdb` with the other packages.

## Resolution outcomes

POST /:id/resolve accepts `{"version":0,"outcome":"issue_resolved","note":"Confirmed with the user."}` and returns a flag summary with id, status and version. A stale version or already resolved case returns 409. The selection records a reported action only. It never modifies an account, changes a password or revokes sessions. GET /:id retains the original outcome, note, by and at fields. Display known codes using the current language and render unrecognized historical text as plain text without rewriting it.

| Code              | English                    | Arabic                    |
| ----------------- | -------------------------- | ------------------------- |
| password_changed  | Password changed           | تم تغيير كلمة المرور      |
| account_recovered | Account recovered          | تم استرداد الحساب         |
| account_verified  | Account verified           | تم التحقق من الحساب       |
| account_suspended | Account suspended          | تم تعليق الحساب           |
| issue_resolved    | Issue resolved             | تم حل المشكلة             |
| no_further_action | No further action required | لا يلزم اتخاذ إجراء إضافي |
| false_alarm       | False alarm                | إنذار كاذب                |
| other             | Other                      | أخرى                      |

Dashboard supportFlags and shell openFlags count only open cases. Cases in progress have a separate tab. Customers and Staff show unresolved summaries and accept flag=open, in_progress or none (no unresolved cases). A flag is always about an account. Flags about a child, made until December 2026, stay readable.
