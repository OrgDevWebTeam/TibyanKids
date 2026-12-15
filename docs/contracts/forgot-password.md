# Forgotten password contract (v1.0)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree.
- Code: `apps/api/src/controllers/passwordResetController.js`, `apps/api/src/utils/resetCode.js`.

## Routes

All under `/api/v1`, without a login. For parents and teachers.

| Route                        | Body                           | Answer (200)  |
| ---------------------------- | ------------------------------ | ------------- |
| `POST /auth/forgot-password` | `{ email }`                    | `{ message }` |
| `POST /auth/reset-password`  | `{ email, code, newPassword }` | `{ message }` |

1. The person types their email. **The answer is always the same,** also when there is no account, so
   show "If this email has an account, a code was sent to it" and go to the next screen.
2. The person types the 6 digits from the email and a new password (the sign-up rules).
3. Send them to the login screen. No token is given, and every older login has ended.

The code works once, for 15 minutes, and stops after 5 wrong tries. An account gets at most 5 codes an
hour. Asking again replaces the code before it.

## Errors

| Status | When                                                                       |
| ------ | -------------------------------------------------------------------------- |
| 400    | a bad email or a weak password (with `errors`), or a wrong or expired code |
| 429    | too many requests from one address                                         |

A wrong, expired, used and unknown code all get the same 400, on purpose.

## What is still missing

**No real email is sent yet** (BE-20): no email provider is chosen. In development the code is printed
in the API's console. In staging and production nothing arrives until a provider is added in
`apps/api/src/utils/mailer.js`.

## Decisions

1. **A code, not a link,** like the email verification, so both screens look the same.
2. **Staff accounts cannot reset by email,** except for their first password, after an admin made the
   account (`admin-users.md`). Whoever controls a staff mailbox would control the platform, and staff
   have no second step at login yet (SEC-012).
