# 2-step verification for admins

- Code: `apps/api/src/features/admin/controllers/adminTwoStepController.js`, `apps/api/src/shared/security/adminCode.js`,
  `apps/api/src/features/admin/models/AdminCode.js`, `apps/web/src/features/admin/components/two-step.tsx`, `AdminCodeForm` in
  `apps/web/src/features/sign-in/pages/auth-page.tsx`.

While the setting `adminTwoStep` is on ([admin-settings.md](admin-settings.md)), a Content Admin, Review Admin or
Platform Admin signs in with the password **and** a 6-digit code sent to their email. Parents, teachers and
children are never asked. Logins that are already open go on; it applies from each admin's next sign-in.

## Signing in

1. `POST /api/v1/auth/login` with the right password answers 200 with `twoStep` and **no** token or user:
   `{ challenge, email, minutes, sent }`. Most of `email` is hidden. A wrong password gets the usual 401, and
   no code is sent.
2. `POST /api/v1/auth/login/verify` with `{ challenge, code }` answers what a login answers: `token` and `user`.
3. `POST /api/v1/auth/login/resend` with `{ challenge }` sends another code. The old one stops working.

`sent: false` happens only on a developer's computer, with an address such as `name@site.test` that no email
can reach: the code is printed in the API's console instead.

| Status | `error`          | When                                                                     |
| ------ | ---------------- | ------------------------------------------------------------------------ |
| 400    | `wrong_code`     | With `attemptsLeft`                                                      |
| 400    | `code_expired`   | Older than 10 minutes, used, five wrong tries, or no such sign-in        |
| 400    | `sign_in_again`  | Over 30 minutes since the password, or the account was closed or changed |
| 429    | `too_many_codes` | Five codes in 15 minutes for one account                                 |
| 503    | `code_not_sent`  | The email could not be sent                                              |

## Turning it on

Only a Platform Admin whom a code reached can turn it on: otherwise the save answers 409 `two_step_unconfirmed`.

- `GET /api/v1/admin/two-step`: `email`, `confirmed` and `unreachable`, the number of other admins whose
  address belongs to nobody. They could not sign in any more.
- `POST /api/v1/admin/two-step/code` and `POST /api/v1/admin/two-step/confirm` with `{ code }`.

The proof belongs to the address (`User.twoStepEmail`), so another address has to be confirmed again. It is a
high-risk setting, so it also asks for [the password](admin-reauthentication.md). Turning it off needs no proof.

**If the codes stop arriving** and no admin is signed in, whoever runs the server sets `ADMIN_TWO_STEP=off` and
restarts the API. Admins then sign in with their password only, and Settings says that the server turned it off.

## Rules

- Only a keyed hash (HMAC-SHA256, key from `JWT_SECRET`) of a code is kept, and only a digest of the challenge.
  Each account has one code for each purpose. It is deleted within an hour.
- A try is counted before the code is compared, and a right code works once, also with many requests at the same
  moment. A code for the test in Settings never signs anyone in.
- Audit: `account.signed_in` with `method: "password_and_code"`, and `account.sign_in_failed` with the reason
  `wrong_code`. Never the code.
- Not covered: a high-risk change still asks for the password only, and a new admin's first password is set
  with the emailed invitation code, after which they sign in as above.
