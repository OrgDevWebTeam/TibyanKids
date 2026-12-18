# Platform Admin support flags

All paths below are relative to /api/v1/admin/support-flags. Platform Admin only. Responses are private and must not be cached. Manual cases only.

- GET / accepts search (user name or reason), owner (eligible account ID or unassigned), priority (low, medium, high), status (open, in_progress, resolved), page and limit. Returns items, page, pages, total, owners and counts. Counts cover all statuses under the other filters. Only active verified Platform Admins are eligible owners.
- POST / takes targetType (User or Child), targetIds (one to eight distinct accounts or one child), reason, description, priority and optional owner. Creates one open flag per target atomically. Returns 201 and flags.
- GET /:id returns flag, owners and related audit events. Use the flag ID for API calls and its reference for display. Private description, internal notes, history and resolution belong to the case. General audit metadata excludes case text.
- PATCH /:id takes version and changes to owner (null clears), priority or status (in_progress only).
- POST /:id/notes takes version and text. POST /:id/resolve requires version, outcome and note. Resolution records the administrator and time. The outcome must be an exact code from the table below. The separate note is required for every outcome (1–2000 characters after trimming). Invalid submissions return 400. No reopening or closure email workflow is defined.
- Writes use transactional audit records. Reload after a stale version conflict (409). Suspension follows the existing account workflow and leaves the case unchanged.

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

Dashboard supportFlags and shell openFlags count only open cases. Cases in progress have a separate tab. Customers and Staff show unresolved summaries and accept flag=open, in_progress or none (no unresolved cases). Child profiles are separate from accounts and use audited /api/v1/admin/children?scope=support lookup. No child account action is implied.
