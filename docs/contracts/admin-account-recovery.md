# Platform Admin account recovery

- Status: built. The new email is taken as soon as the administrator confirms, without a code to it or
  to a phone first (product decision, December 2026).
- Code: `apps/api/src/features/admin/controllers/recoveryController.js`, `apps/api/src/features/admin/models/RecoveryCase.js`,
  `apps/web/src/features/admin/components/account-recovery.tsx`.

A Platform Admin helps a parent who lost their registered email: it was hacked, or they cannot open it
any more. A forgotten password is not a reason; the parent uses "Forgot password" for that. It opens from a parent's
details in Customers or from a support flag. It has no sidebar item and no address of its own. Only
active parents with a verified email are eligible: never staff, administrators or children.

## What protects the account

Only the identity questions and the administrator's judgment show that the account belongs to the
caller. Someone close to the family, or with an old receipt, can know every answer.

What is left against a wrong recovery: the administrator's password, the audit trail, the notice to
the old address, and support that can act on it. A code to something the account already has (a
verified phone) stays the recommended addition.

## Routes

All under `/api/v1/admin/recovery`. Platform Admin only, `Cache-Control: no-store`.

| Route                | Body                                                                                     | Does                                                    |
| -------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `GET /?userId=`      |                                                                                          | `account`, `eligible` and the latest `case`             |
| `POST /`             | `userId`, `source`, `reason`, `flagId?`                                                  | 201. Opens a case, at most one for an account           |
| `POST /:id/identity` | `version`, `check` and its answer                                                        | Records one check. Answers `matched`                    |
| `POST /:id/email`    | `version`, `email`                                                                       | Records the new email, which must be free and different |
| `POST /:id/confirm`  | `version`, `userId`, `email`, `note?`, and the [confirmation](admin-reauthentication.md) | Recovers the account                                    |
| `POST /:id/stop`     | `version`                                                                                | Stops an open case                                      |

`source` is `phone`, `email` or `in_person`. `reason` is `lost_email` or
`account_compromised`; older cases may have `lost_password` or `other`. There is no free text.

Every answer carries the whole `case`. Times left are sent in milliseconds. `version` goes up with
each change, and an old one gets 409 `stale`. Other refusals use a fixed `error`: `not_eligible`,
`flag_unavailable`, `recovery_active`, `recovery_closed`, `account_changed`,
`check_unavailable`, `identity_required`, `email_in_use`, `same_email`, `note_required`, `not_owner` and `not_assigned`. A recovery from a support
flag is only for the admin the flag is assigned to.

## Rules

1. **Identity: every question the account has an answer for, and at least 4.**

   | `check`    | The caller says                                                                                                  | Asked when       |
   | ---------- | ---------------------------------------------------------------------------------------------------------------- | ---------------- |
   | `name`     | The full name. The administrator compares it (`matched`)                                                         | There is a name  |
   | `email`    | The registered email address                                                                                     | Always           |
   | `child`    | `childName`, the whole name as on the profile, and `dateOfBirth` of the first child: the oldest, or one of twins | There is a child |
   | `children` | `count`, how many children the account has, without archived ones                                                | There is a child |
   | `payment`  | `receiptNumber` and `paidOn`, or `cardDigits`: the last 4 digits of a card the account paid with                 | The account paid |

   A free account needs 4 matches and one that paid needs 5 (`identity.required`). An account without
   children cannot be recovered here. The API compares all but the name and never shows the answers. The
   number of children is in the case, and the email on the page, only once everything matched. Answers are not saved,
   and there is no limit on wrong ones (product decision, December 2026). Passing this step never authorizes a change
   by itself.

2. **New email.** The caller names it. It must be free and different. Nothing is sent to it yet. The
   administrator reads it back to the caller, because a mistyped address would give the account to
   whoever owns it.
3. **Confirm.** The password confirmation is bound to the administrator, session, case, account,
   email and version. Everything above is then checked again. An account whose email, password or
   role changed since the case opened is refused.
4. A case lasts 60 minutes. Stopped and expired cases keep their history.

## What a recovery changes

In one transaction: the sign-in email (verified at once), a random password nobody knows, `tokenVersion` (every device,
and the children's logins), and the Google link. Older verification and reset codes stop working. If
the case came from an open support flag, it is resolved as `account_recovered` with the required
note. The family, children and their progress are untouched.

After that two emails go out. A failure of either does not undo the recovery.

- **To the new address, the way in:** a code (`sendResetCode`, 15 minutes) with a button to
  `/:locale/recover-account#email=...`. The parent types it there, chooses a password and signs in.
  Support never asks for it. `result.reset` is `sent` when the email service accepted it, which
  is not proof of delivery, or `failed`. The parent can then use "Forgot password".
- **To the old address:** the notice that the email changed, without the new one, as when a parent
  changes it in Settings.

## Differences from the design

| Design                           | Here                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Reset **link**, 30 minutes       | The platform's reset **code**, 15 minutes (`forgot-password.md`, decision 1) |
| "Signed out of 2 devices"        | All devices. Their number is not recorded                                    |
| 2-step verification is reset     | Parents have none, only admins ([admin-two-step.md](admin-two-step.md))      |
| Case `F-1051`                    | The case has its own `RC-` number and links to the flag                      |
| Children's names                 | Only how many there are                                                      |
| The proposed email is just shown | The administrator enters it in step 2 and reads it back                      |

## Audit and privacy

Actions `recovery.started`, `identity_checked`, `completed` and `stopped`. Each names the
account and administrator, never an email, code or answer. `recovery.completed` is also a
high-risk action on the dashboard. The proposed email is removed from a case when it completes or is
stopped, when the next case replaces an expired one, and when the family deletes its account.

## To decide

- Whether accounts get a verified phone or another second proof, to bring back a code to something the
  account already has.
