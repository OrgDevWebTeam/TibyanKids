# Platform Admin account recovery

- Status: the workflow is built, and **recovery cannot be completed yet**. See "What blocks it".
- Code: `apps/api/src/controllers/recoveryController.js`, `apps/api/src/Models/RecoveryCase.js`,
  `apps/api/src/services/recoveryPhone.js`, `apps/web/src/pages/admin/account-recovery.tsx`.

A Platform Admin helps a parent who lost access to their sign-in email. It opens from a parent's
details in Customers or from a support flag. It has no sidebar item and no address of its own. Only
active parents with a verified email are eligible: never staff, administrators or children.

## What blocks it

| Missing                                | Effect                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A verified phone number on the account | The phone check is unavailable and no recovery code can be sent                                             |
| An approved SMS provider               | The same                                                                                                    |
| The child's school                     | The school check is unavailable. With the phone also missing, only 2 of 4 can match, so step 1 never passes |

`recoveryPhone.ready` is `false` and there is no setting or mock that changes it. To connect the
service, implement `find` (the number already verified on the account, never one given during the
call) and `send` in that one file. Collecting and verifying phone numbers needs its own approved
design. Steps 2 to 4 are covered by API tests that supply a phone themselves. They have never run
against a real SMS service.

## Routes

All under `/api/v1/admin/recovery`. Platform Admin only, `Cache-Control: no-store`.

| Route                    | Body                                                                                     | Does                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /?userId=`          |                                                                                          | `account`, `eligible`, `pausedUntil`, `smsAvailable` and the latest `case` |
| `POST /`                 | `userId`, `source`, `reason`, `flagId?`                                                  | 201. Opens a case, at most one for an account                              |
| `POST /:id/identity`     | `version`, `check` and its answer                                                        | Records one check. Answers `matched`                                       |
| `POST /:id/sms`          | `version`                                                                                | Sends a 4-digit code to the phone on file                                  |
| `POST /:id/sms/verify`   | `version`, `code`                                                                        | Answers `verified`                                                         |
| `POST /:id/email`        | `version`, `email`                                                                       | Sends a 6-digit code to the proposed email                                 |
| `POST /:id/email/verify` | `version`, `code`                                                                        | Answers `verified`                                                         |
| `POST /:id/confirm`      | `version`, `userId`, `email`, `note?`, and the [confirmation](admin-reauthentication.md) | Recovers the account                                                       |
| `POST /:id/stop`         | `version`                                                                                | Stops an open case, or closes a failed one                                 |

`source` is `phone`, `email` or `in_person`. `reason` is `lost_email`, `lost_password`,
`account_compromised` or `other`. There is no free text.

Every answer carries the whole `case`. Times left are sent in milliseconds. `version` goes up with
each change, and an old one gets 409 `stale`. Other refusals use a fixed `error`: `not_eligible`,
`flag_unavailable`, `recovery_active`, `recovery_paused`, `recovery_closed`, `account_changed`,
`check_unavailable`, `too_many_answers`, `step_done`, `identity_required`, `verification_required`,
`sms_unavailable`, `wait_to_resend`, `no_attempts`, `code_expired`, `delivery_failed`,
`email_in_use`, `same_email` and `note_required`.

## Rules

1. **Identity: 3 of 4 checks.** The administrator compares the name. The API compares the child's
   first name and birth date, and the last two phone digits, so it never shows them. Answers are not
   saved. 5 wrong answers in 24 hours lock those checks for the account. Passing this step never
   authorizes a change by itself.
2. **SMS code.** 5 minutes, used once, bound to the case, account and phone number. Only a keyed hash
   is stored. One a minute, 5 a day.
3. **3 wrong SMS codes** in 24 hours fail the case and pause recovery for 24 hours. A new code, a new
   case or a page refresh does not reset them. The case's support flag is used, or one is created
   ("Account recovery verification failed", high priority), never two. Sign-in is not affected.
4. **New email.** It must be free and different. A 6-digit code, 15 minutes, 5 wrong tries a day,
   proves that the caller opens that mailbox. Its email has its own text, because the caller reads
   this one code aloud. Sign-in, email verification and reset codes do not work here.
5. **Confirm.** The password confirmation is bound to the administrator, session, case, account,
   email and version. Everything above is then checked again. An account whose email, password or
   role changed since the case opened is refused.
6. A case lasts 60 minutes. Stopped and expired cases keep their history and their used attempts.

## What a recovery changes

In one transaction: the sign-in email, a random password nobody knows, `tokenVersion` (every device,
and the children's logins), and the Google link. Older verification and reset codes stop working. If
the case came from an open support flag, it is resolved as `account_recovered` with the required
note. The family, children and their progress are untouched.

After that the normal reset code is sent to the new email. `result.reset` is `sent` when the email
service accepted it, which is not proof of delivery, or `failed`. The recovery stays in both cases and
the parent can use "Forgot password".

## Differences from the design

| Design                           | Here                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Reset **link**, 30 minutes       | The platform's reset **code**, 15 minutes (`forgot-password.md`, decision 1) |
| "Signed out of 2 devices"        | All devices. Their number is not recorded                                    |
| 2-step verification is reset     | The platform has none                                                        |
| Case `F-1051`                    | The case has its own `RC-` number and links to the flag                      |
| Children's names                 | Only how many there are                                                      |
| The proposed email is just shown | The administrator enters it in step 3 and the caller proves it               |

## Audit and privacy

Actions `recovery.started`, `identity_checked`, `sms_code_sent`, `sms_verified`,
`verification_failed`, `email_code_sent`, `email_verified`, `completed` and `stopped`. Each names the
account and administrator, never an email, phone, code or answer. `recovery.completed` is also a
high-risk action on the dashboard. The proposed email is removed from a case when it completes or is
stopped, when the next case replaces an expired one, and when the family deletes its account.

## To decide

- Who verifies phone numbers, when, and how long they are kept.
- Whether the school is ever collected. Without it all three other checks must match.
- Whether the old email address should be told about the change. Nothing is sent to it today.
