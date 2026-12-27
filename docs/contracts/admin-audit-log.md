# Platform Admin audit log

All routes below use /api/v1/admin/audit-events. An authenticated Platform Admin is required. Responses use Cache-Control: no-store. Unknown body fields on export and unknown list filters are rejected. Anonymous requests return 401 and unauthorized roles return 403. Event updates and deletion are unavailable. The existing append-only model and retention rules remain in force.

## What is recorded

`apps/api/src/shared/security/auditCatalog.js` lists every action once, under its **area** (`category`) and its **risk**:

- Areas: `security`, `accounts`, `children`, `consent`, `sessions`, `content`, `payments`, `support`, `platform`.
- `high`: changes who can do what, closes or deletes an account, moves money or prices, writes to many people, or takes data out of the platform. The dashboard's high-risk numbers count exactly these.
- `medium`: an account's safety, a child's data, consent, a failed payment, or what children see.
- `low`: everyday use, such as signing in, booking and payments received.

The web keeps a copy in `apps/web/src/features/admin/utils/audit-catalog.ts`. An API test fails when they differ.

Not recorded, on purpose: a child's answers, reading, time and rewards (learning data, deleted with the child), drafts nobody was sent, opening a list or page that holds no child's data, and a visitor's IP address or device. No event has a child's name, an email address, a password, a code or the text of a message. For a change of details it has the names of the fields, not their values.

Plans and coupons: `subscription.plan_changed` and `subscription.cancelled` are an admin's, `billing.plan_changed`, `billing.cancelled`, `billing.paused` and `billing.resumed` a parent's, and `billing.plan_ended` the platform's. Each has the plan before and after in `oldValue` and `newValue` ("family, monthly, active", "ends 2027-01-31"). `billing.coupon_added` is a coupon kept for the next payment. `coupon.used` is written when a payment with a coupon went through: the parent is the actor, the coupon the target, and `newValue` has the percentage, the amount taken off and the plan.

Changes to rights, consent, deletions and plans are written in the same transaction as the change: without the event there is no change. Everyday changes are written once they worked, before the answer (`shared/middleware/audited.js`). If that write fails, the change stays and the server's log says so. A failed sign-in has no actor, because nobody proved who they are; for an email without an account it has no target either.

## GET /

Returns status, total, page, pages and items. Results are ordered by createdAt then _id, both descending. Pages start at 1. Limit is 1–100, default 20. The web page requests 8 initially. The list is read-only and does not log its own successful reads.

- q accepts a full event, actor or target ID or a literal name/email search of 2–100 characters across at most 200 matching accounts. For an account it finds what it did, and what was done to it, its family and its children. Child names are never searched. The web page keeps search text out of browser navigation URLs.
- eventId selects an exact event, including for a single-record export. actorId and targetId are exact IDs. role matches stored actorRole, never a role inferred from today's account. action uses the API action registry. category and risk narrow it to an area, a risk level, or both. result accepts success, denied and failure.
- from and to are inclusive ISO dates or timestamps. The UI uses rolling periods or local calendar day boundaries converted to UTC. Date-only API inputs represent UTC midnight. Reversed ranges are invalid.

Items contain _id, createdAt, action, category, risk, result and available actorRole, actorId, actorName, targetType, targetId, targetName, targetRole and safe meta. targetName says what the target is called now: an account's name, a content title, a coupon's code, a payment's amount. For a child or a family it is the parent's name, and for a weekly lesson the teacher's. It is null once the target is deleted. targetRole is for accounts only. Safe meta can also have route (what was refused), date (of one cancelled lesson) and teacherId. The drawer reuses the row or fetches the exact ID through the list. Names are current account display names. Unavailable names stay null. Child-login events omit the parent's actor ID and name. Only recognized role values, reason codes, field labels and supported request references pass through. No raw case notes, device or location inference, password timestamps or integrity attestations. No shareable record URLs.

## POST /export

This supersedes GET /export. Deploy the API and admin web client together. Older builds using GET cannot export. The GET references in the authorization matrix and review describe the previous transport. The same Platform Admin restriction, export reasons, logging and row cap apply. Use a JSON body with the same filters except pagination, plus [confirmationId](admin-reauthentication.md), password (current administrator), format (csv by default or json) and reason (incident, security_review, legal_request, family_request, regular_check or other). Never send the password in the URL. Existing rate limiting and password confirmation apply. Missing reasons or malformed filters return 400. Incorrect password returns 403. Failed confirmations are audited as access denials.

The server records audit.exported before reading rows, retaining reason code, format and filter names only. Failure to log prevents download. Direct attachments include at most the newest 5,000 matches. X-Export-Truncated indicates truncation. The browser can read the header across origins. Truncated files carry a -truncated filename suffix and the UI warns after the download. CSV quotes delimiters, line breaks and quotes and neutralizes formula prefixes. JSON includes exportedAt, truncated and items. Both formats contain createdAt, action, result, actorId, actorRole, targetType, targetId, filtered meta, category and risk. No account names or raw gateway data. No encrypted file service, expiring links or background queue is promised.

## GET /payments

Separate read-only snapshot of existing Payment records. It is not a ledger of historical status transitions. Accepts page, limit, from, to, q (exact payment ID), kind (start, upgrade, switch, due, resume, renewal) and state (pending, paid, failed, refunded). Dates and ordering use charge creation time. Same pagination envelope with _id, createdAt, kind, plan.key, amountCents, currency, status and refundedCents when recorded. Amounts use the billing system's hundredths. Family IDs, billing addresses, gateway references and payment instruments are excluded. No verified payer identity is available. Payment snapshots cannot be exported through audit export. Recorded billing audit actions remain in All activity.
