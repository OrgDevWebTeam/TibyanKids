# Platform Admin delivery and PR #233 description update

## Status on 19 December 2026

PR #233 is an open draft from `feat/platform-admin-core` to `main`. It is not merged or deployed. It includes main up to `f26892d` and has no conflicts with it. All GitHub checks passed on `d990d94`, the last commit before this note was updated. See the pull request for the current checks.

## Scope ready for review

The console has nine navigation entries. Users contains Customers and Staff, including teacher information. Existing teacher assignment controls remain restricted. The dashboard reports real counts and leaves unsupported activity and comparisons unavailable. Account management supports suspension and reactivation with role and assignment safeguards.

Sessions use scheduled end times with cancellation precedence. Historical meeting access is audited per occurrence. Support Flags has eight documented outcomes and requires a separate note. The audit log offers immediate, redacted CSV and JSON downloads of up to 5,000 records with password confirmation and no-store responses.

High-risk actions require single-use confirmation bound to actor, session and proposed operation. Keep the 10-attempt, 15-minute lockout. Account Recovery works without a second proof of ownership ([contract](contracts/admin-account-recovery.md)). Platform Reports handles technical and other cases while content moderation stays with Review Admin. Platform Reports names the account that reported, the parent's for a child's report, and never the child. The review team sees the role only. The sidebar counts new cases and the dashboard includes open work.

Settings enforce timezone, default language, child access reason policy and session and confirmation limits. Subscriptions: an admin can change or cancel a parent's plan ([contract](contracts/admin-subscriptions.md)) and edit the plans and prices ([contract](contracts/admin-plans.md)). Neither takes a payment or makes a refund. The PayPal account that gets the money is in Settings ([contract](contracts/admin-payments.md)). Revenue uses confirmed live payments by currency, excludes unknown payment modes and retains anonymized accounting history. Legacy undated refunds use a fallback date and cannot establish exact historical timing.

## Delivery decisions

- **A - Payment correction, in the pull request.** Commit `c62b364`, to be reviewed with the rest. Replayed captures after family deletion preserve settled dates and refunded status. Concurrent cumulative refunds append only the increase over the stored total. A larger notice arriving first cannot establish individual dates for earlier unseen refunds. No historical balances were rewritten.
- **B - Dependencies.** Recordings of each lesson are now stored (#242) and only the child's parent can watch them, so the admin Sessions page shows them as unavailable. Decide whether admins may watch them. Confirm owners for verified phone enrollment, an approved SMS service and sufficient independent recovery evidence. Only two of three required checks are currently available. Confirm ownership for richer teacher report categories and session references. Do not infer links from descriptions.
- **C - Mohammad.** Confirm the provisional pending plus suspended attention metric, recovery evidence and reset delivery policy, MFA provider and policy, automated flagging and closure email. Decide whether encrypted export delivery is required before rollout. Support contact and retention values are stored only. Keep destructive cleanup disabled pending a separately approved policy and implementation.
- **D - Optional follow-up.** Profile large booking histories, consider audit deep links and verifiable integrity evidence. Historical activity comparisons and richer payment history need reliable source data. No payer identification or payment export expansion is included.

## Deployment checklist

- [ ] Obtain review and mark the pull request ready. Before merging, refresh main, check conflicts and verify CI on the final commit. The E2E job took 19m46s of its 20-minute limit, so decide whether to raise the limit or split the job.
- [ ] Back up the database. Confirm replica-set transactions and aggregation pipeline updates. Verify schema indexes including confirmation TTL and unique constraints before traffic. Check legacy payments without mode or refund entries, reports without assignment history and sessions without historical links.
- [ ] Run `apps/api/scripts/migrate-booking-indexes.js` once. It removes the old booking indexes, which do not know teacher time zones. It has not been run for this pull request.
- [ ] Run `apps/api/scripts/migrate-planet-time-index.js` once. It removes the old index that deletes the time on the planets after three days. Child growth now shows that time from the child's first day.
- [ ] Deploy API and web together. Drain stale clients using old confirmation payloads, GET audit export or missing resolution notes. Check effective timezone against `FAMILY_TIME_ZONE`.
- [ ] Smoke-test role rejection, revoked sessions, confirmation replay, child consent and assignment checks, report separation, export redaction and account recovery. Verify Arabic and English navigation.
- [ ] Reconcile live payment totals per currency with provider records. Review historical discrepancies manually. Monitor webhook failures and audit writes. For rollback restore compatible web and API builds together and preserve ledger, settings and audit records.

## Verification

On GitHub, at `d990d94`: all 11 checks passed, including the API integration tests and 404 browser tests.

Locally, after merging main: TypeScript, ESLint and Prettier reported no errors and 779 web unit tests passed. The full API run passed 1862 of 1864 tests. The other two passed when run again: one was interrupted when the computer went to sleep, and one depended on timing and was corrected in `d990d94`.
