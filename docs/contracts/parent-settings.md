# Parent settings contract (v1.2)

- Owners: Mousa (the API), Osama (the parent settings screen, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree. v1.1 (2026-12-13) adds `timeZone`. v1.2 (2026-12-19) adds changing the
  email.
- Code: `apps/api/src/features/accounts/controllers/familySettingsController.js`, `changePassword` in
  `authController.js`, and the schemas in `familyValidation.js` and `authValidation.js`.

## Routes

All under `/api/v1`. The `/families/me` routes are for parents only; `/auth/password` is for every
signed-in user.

| Route                              | Body                                                                                                 | Answer (200)                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `GET /families/me`                 | none                                                                                                 | `{ account }`                           |
| `PATCH /families/me`               | `name?`, `country?`, `locale?`, `timeZone?` (at least one)                                           | `{ account }`                           |
| `PATCH /families/me/notifications` | `dailyReminder?`, `weeklyReport?`, `teacherNotes?`, `productNews?` (at least one, `true` or `false`) | `{ account }`                           |
| `POST /families/me/confirm`        | `credential` (`google-sign-in.md`)                                                                   | `{ status }`                            |
| `POST /families/me/email`          | `email`, and `password` or `credential`                                                              | `{ message }`                           |
| `POST /families/me/email/resend`   | none                                                                                                 | `{ message }`                           |
| `POST /families/me/email/confirm`  | `code`                                                                                               | `{ message, email }`                    |
| `PATCH /auth/password`             | `currentPassword`, `newPassword`                                                                     | `{ message, token, passwordChangedAt }` |

Both `/families/me` changes save **only the fields sent** and answer with the whole account:

```json
{
  "status": "success",
  "account": {
    "id": "665f1c2ab7e4d20012a3b4c5",
    "name": "Lina",
    "email": "lina@example.com",
    "emailVerified": true,
    "country": "JO",
    "locale": "ar",
    "timeZone": "Asia/Amman",
    "joinedAt": "2026-12-01T09:00:00.000Z",
    "passwordChangedAt": null,
    "notifications": {
      "dailyReminder": true,
      "weeklyReport": true,
      "teacherNotes": true,
      "productNews": false
    }
  }
}
```

| Field               | Notes                                                                                                                                                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`              | 1 to 80 characters                                                                                                                                                                                                    |
| `country`           | a two-letter code (ISO 3166-1), or `null` if never given                                                                                                                                                              |
| `locale`            | the site language, `ar` or `en`; starts as `ar`                                                                                                                                                                       |
| `timeZone`          | an IANA name such as `Europe/London`, or `null` if never chosen                                                                                                                                                       |
| `joinedAt`          | read only                                                                                                                                                                                                             |
| `passwordChangedAt` | read only; `null` = never changed since sign-up                                                                                                                                                                       |
| `googleLinked`      | read only; `true` when a Google account signs in to this one too, else left out                                                                                                                                       |
| `passwordUnset`     | read only; `true` when the parent has no password of their own (signed up with Google), else left out. They set one through `forgot-password.md`                                                                      |
| `childConsentAt`    | read only; when the parent consented for their children on the sign-up form (`childConsent: true` at registration), else left out. The web app then records each child's consent (`POST /consents`) as they are added |

## The time zone

- It is for **lesson times**: see "Times and time zones" in `lessons.md`.
- The browser knows it: `Intl.DateTimeFormat().resolvedOptions().timeZone`. The app
  saves it whenever it is another one than the saved one, so it follows the parent's device. `UTC` is
  not saved: it is what a browser that hides the zone answers.
- An offset such as `+03:00` is refused (400): it does not know when the clocks change.
- **Not yet:** the days in daily plans, summaries, weekly reports, the growth map and streaks. They
  still start at midnight in the platform's time zone (`FAMILY_TIME_ZONE`).

## Changing the password

The new password follows the sign-up rules (6 to 72 characters, a capital letter, a special
character) and must differ from the current one.

**The web app must replace its saved token with the `token` in the answer.** Every older login stops
working at once, on every device, and that includes the token that made the request.

## Changing the email

1. `POST /families/me/email` with the new `email` and the parent's `password` (or a Google
   `credential`, as in `google-sign-in.md`). A 6-digit code goes to the **new** address.
2. `POST /families/me/email/confirm` with the `code`. Only now does the email change. The answer has the
   new `email`, and the old address gets a notice.

Until the second step the account keeps its old email. The code works for 15 minutes and 5 tries, and a
new one replaces it. An account can ask for 5 codes an hour. The parent stays signed in.

| Status | `error`                                               | When                                                      |
| ------ | ----------------------------------------------------- | --------------------------------------------------------- |
| 400    | `same_email`                                          | it is already the account's email                         |
| 400    | `wrong_code`, with `attemptsLeft`                     | the code is wrong                                         |
| 400    | `code_expired`                                        | the code is too old, replaced, used, or was tried 5 times |
| 403    | `wrong_password`, `google_mismatch`, `google_expired` | the parent was not confirmed                              |
| 409    | `email_taken`                                         | another account uses the address                          |
| 409    | `no_email_change`                                     | a resend with nothing to confirm                          |
| 429    |                                                       | too many codes, or too many wrong passwords or codes      |
| 503    | `email_not_sent`                                      | the code could not be sent                                |

## What each switch does today

| Switch          | Starts | Today                                                                                                           |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------- |
| `weeklyReport`  | on     | **Works.** Off = no notice about a new weekly report. The report itself is still made.                          |
| `dailyReminder` | on     | **Works.** One `task_reminder` notice per child at 07:30 family time while a task is open                       |
| `teacherNotes`  | on     | **Works.** Off = no notice about a new message or lesson note from a teacher. Both are still there.             |
| `productNews`   | off    | **Works.** On = [product news](admin-emails.md) by email. Offers do not follow it. The date they agreed is kept |

Whoever builds one of those notices must check its switch first. A cancelled lesson, a
lesson that starts soon, the daily summary and an unfinished Quran session have no switch: they are always sent.

## Errors

| Status | When                                                                                   |
| ------ | -------------------------------------------------------------------------------------- |
| 400    | a bad value, an empty change, or a field that is not listed (`email` included)         |
| 401    | no login, or a login from before the last password change                              |
| 403    | not a parent; or the **current password is wrong** (not 401, which means "signed out") |
| 409    | the password was changed by another request at the same moment                         |
| 429    | too many wrong passwords (counted together with failed logins)                         |

## Decisions

1. **A verified email changes only after the password and the new address are proved**, because whoever
   holds the email can set a new password. `PATCH /auth/email` is for an email not verified yet.
2. **The site language stays on the family** (`Family.locale`), where it already was.
3. **The family's name is not changed** when the parent changes theirs ("Lina's Family" is set at
   sign-up).
4. **Tokens carry a version number** that goes up at each password change. Tokens from before this
   change count as version 0, so nobody is signed out when it ships.
