# Platform Admin delivery and PR #233 description update

## Scope ready for review

The console has nine navigation entries. Users contains Customers and Staff, including teacher information. Existing teacher assignment controls remain restricted. The dashboard reports real counts and leaves unsupported activity and comparisons unavailable. Account management supports suspension and reactivation with role and assignment safeguards.

Sessions use scheduled end times with cancellation precedence. Historical meeting access is audited per occurrence. Support Flags has eight documented outcomes and requires a separate note. The audit log offers immediate, redacted CSV and JSON downloads of up to 5,000 records with password confirmation and no-store responses.

High-risk actions require single-use confirmation bound to actor, session and proposed operation. Keep the 10-attempt, 15-minute lockout. Account Recovery remains blocked. Platform Reports handles technical and other cases while content moderation stays with Review Admin. Show only reporter role in place of identity. The sidebar counts new cases and the dashboard includes open work.

Settings enforce timezone, default language, child access reason policy and session and confirmation limits. Subscriptions are read-only. Revenue uses confirmed live payments by currency, excludes unknown payment modes and retains anonymized accounting history. Legacy undated refunds use a fallback date and cannot establish exact historical timing.

## Delivery decisions

- **A - Local correction awaiting approval.** Replayed captures after family deletion preserve settled dates and refunded status. Concurrent cumulative refunds append only the increase over the stored total. A larger notice arriving first cannot establish individual dates for earlier unseen refunds. No historical balances were rewritten. This change is outside remote head `30be51f`.
- **B - Dependencies.** Coordinate occurrence-specific recording storage with Mousa. Confirm owners for verified phone enrollment, an approved SMS service and sufficient independent recovery evidence. Only two of three required checks are currently available. Confirm ownership for richer teacher report categories and session references. Do not infer links from descriptions.
- **C - Mohammad.** Confirm the provisional pending plus suspended attention metric, recovery evidence and reset delivery policy, MFA provider and policy, automated flagging and closure email. Decide whether encrypted export delivery is required before rollout. Support contact and retention values are stored only. Keep destructive cleanup disabled pending a separately approved policy and implementation.
- **D - Optional follow-up.** Profile large booking histories, consider audit deep links and verifiable integrity evidence. Historical activity comparisons and richer payment history need reliable source data. No payer identification or payment export expansion is included.

## Deployment checklist

- [ ] Review local changes before publication. Refresh main, check conflicts, verify CI on the actual candidate and obtain review.
- [ ] Back up the database. Confirm replica-set transactions and aggregation pipeline updates. Verify schema indexes including confirmation TTL and unique constraints before traffic. Check legacy payments without mode or refund entries, reports without assignment history and sessions without historical links.
- [ ] Deploy API and web together. Drain stale clients using old confirmation payloads, GET audit export or missing resolution notes. Check effective timezone against `FAMILY_TIME_ZONE`.
- [ ] Smoke-test role rejection, revoked sessions, confirmation replay, child consent and assignment checks, report separation, export redaction and recovery blocking. Verify Arabic and English navigation.
- [ ] Reconcile live payment totals per currency with provider records. Review historical discrepancies manually. Monitor webhook failures and audit writes. For rollback restore compatible web and API builds together and preserve ledger, settings and audit records.

## Local verification

176 targeted API tests passed across 13 files including replay and concurrent refund coverage. Six Playwright tablet checks passed with mocked APIs. The original checkout passed 11 avatar tests separately. Remote checks apply only to the published head.
