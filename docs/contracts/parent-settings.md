# Parent settings contract (v1.1)

- Owners: Mousa (the API), Osama (the parent settings screen, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree. v1.1 (2026-12-13) adds `timeZone`.
- Code: `apps/api/src/controllers/familySettingsController.js`, `changePassword` in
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

| Field               | Notes                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`              | 1 to 80 characters                                                                                                                               |
| `country`           | a two-letter code (ISO 3166-1), or `null` if never given                                                                                         |
| `locale`            | the site language, `ar` or `en`; starts as `ar`                                                                                                  |
| `timeZone`          | an IANA name such as `Europe/London`, or `null` if never chosen                                                                                  |
| `joinedAt`          | read only                                                                                                                                        |
| `passwordChangedAt` | read only; `null` = never changed since sign-up                                                                                                  |
| `googleLinked`      | read only; `true` when a Google account signs in to this one too, else left out                                                                  |
| `passwordUnset`     | read only; `true` when the parent has no password of their own (signed up with Google), else left out. They set one through `forgot-password.md` |

## The time zone

- It is for **lesson times**: see "Times and time zones" in `lessons.md`.
- The browser knows it: `Intl.DateTimeFormat().resolvedOptions().timeZone`. When `timeZone` is `null`,
  the web saves that one the first time the parent opens the dashboard (a zone already there is never
  changed). There is no setting for it yet.
- The daily task reminder (`task_reminder`) is sent at 07:30 in this zone.
- An offset such as `+03:00` is refused (400): it does not know when the clocks change.
- **Not yet:** the days in daily plans, summaries, weekly reports, the growth map and streaks. They
  still start at midnight in the platform's time zone (`FAMILY_TIME_ZONE`).

## Changing the password

The new password follows the sign-up rules (6 to 72 characters, a capital letter, a special
character) and must differ from the current one.

**The web app must replace its saved token with the `token` in the answer.** Every older login stops
working at once, on every device, and that includes the token that made the request.

## What each switch does today

| Switch          | Starts | Today                                                                                               |
| --------------- | ------ | --------------------------------------------------------------------------------------------------- |
| `weeklyReport`  | on     | **Works.** Off = no notice about a new weekly report. The report itself is still made.              |
| `dailyReminder` | on     | **Works.** Off = no `task_reminder` at 07:30 (family time) about the tasks still open.              |
| `teacherNotes`  | on     | **Works.** Off = no notice about a new message or lesson note from a teacher. Both are still there. |
| `productNews`   | off    | Saved only, with the date the parent agreed. Nothing is sent yet                                    |

Whoever builds one of those notices must check its switch first. A cancelled lesson, a
lesson that starts soon, the daily summary, an unfinished Quran session and a finished task (`task_done`)
have no switch: they are always sent.

## Errors

| Status | When                                                                                   |
| ------ | -------------------------------------------------------------------------------------- |
| 400    | a bad value, an empty change, or a field that is not listed (`email` included)         |
| 401    | no login, or a login from before the last password change                              |
| 403    | not a parent; or the **current password is wrong** (not 401, which means "signed out") |
| 409    | the password was changed by another request at the same moment                         |
| 429    | too many wrong passwords (counted together with failed logins)                         |

## Decisions

1. **The email is not changed here.** `PATCH /auth/email` changes it only before it is verified.
   Changing a verified email needs its own design (prove the password and the new address first), so
   it is a later piece.
2. **The site language stays on the family** (`Family.locale`), where it already was.
3. **The family's name is not changed** when the parent changes theirs ("Lina's Family" is set at
   sign-up).
4. **Tokens carry a version number** that goes up at each password change. Tokens from before this
   change count as version 0, so nobody is signed out when it ships.
