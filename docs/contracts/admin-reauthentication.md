# Platform Admin action confirmation

Deploy the web client and API together. Old clients without a confirmation ID cannot perform these operations.

## Protocol

1. Use the verified Platform Admin bearer session to POST `/api/v1/admin/reauthentication` with a relative admin path and the exact proposed JSON fields. For example, `{"path":"/users/0123456789abcdef01234567/suspend","values":{"reason":"security"}}`. Never include credentials in values. A 201 returns confirmationId, expiresAt (UTC) and remainingMs. Opening this dialog neither verifies the administrator nor grants permissions.
2. Within the allowed time (`reauthMinutes` in [the settings](admin-settings.md), five minutes unless changed) send the original fields plus confirmationId and the acting administrator's password in the JSON body of the protected request. Never use query strings or persist credentials. The existing validation, authorization, password hash comparison and operation checks still apply. Responses use no-store.
3. One confirmation covers one request. Each selected bulk target uses a distinct context. The client submits sequentially, stops on failure and reports partial completion. A network error can leave the result uncertain. Refresh and check the audit log before repeating a change.

The allowed operations relative to `/api/v1/admin` are POST /users (staff invitation), PATCH /users/:id/role, POST /users/:id/suspend, POST /users/:id/deactivate, POST /users/:id/reactivate, POST /users/export, POST /audit-events/export and POST /recovery/:id/confirm ([account recovery](admin-account-recovery.md)), and POST /settings when a changed setting is high risk ([settings](admin-settings.md)), POST /subscriptions/:id/plan and /subscriptions/:id/cancel ([subscriptions](admin-subscriptions.md)) and POST /plans ([plans](admin-plans.md)). Support Flags uses the same suspension flow and does not resolve a flag. Ordinary flag management is unchanged. Export keeps the reason, format, filters and 5,000-row cap with truncation headers.

## Verification policy

The API stores a digest of the random ID and a digest binding the verified account, bearer session, path including target and proposed fields. Server time gates atomic consumption after password verification and before dispatch. TTL cleanup does not authorize expired requests. A missing, mismatched, expired or consumed context returns 409 confirmation_expired. Restart creates a new context. A consumed context cannot be reused even when business validation subsequently fails.

The existing 10 wrong passwords per administrator in 15 minutes are counted in MongoDB across restarts, dialogs and operations. A wrong password returns 403 wrong_password with remaining and lockSeconds. The tenth failure starts a full 15-minute verification lock. While locked, starting or applying returns 429 confirmation_locked with retryAfter seconds. General API throttling is separate. Authentication and role checks run first.

The existing immutable operation event records passwordConfirmedAt when verified. Wrong credentials and lock exhaustion use access.denied. Verification alone is not a separate success event. Existing transactional account changes include the audit event and recheck the administrator. Role and status changes return auditId, auditedAt and sessionsRevoked. No credential, session token or confirmation ID is written to audit metadata. The public audit projection is unchanged.

A high-risk action is confirmed with the password only. The emailed codes are for signing in ([admin-two-step.md](admin-two-step.md)): neither they nor registration and reset codes can confirm an action.
