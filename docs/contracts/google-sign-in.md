# Google sign-in contract (v1.1)

- Owners: Osama (the API and the screens).
- Status: proposed on 2026-12-16, for Qussai and Mousa to review.
- Code: `apps/api/src/features/accounts/controllers/googleAuthController.js`, `apps/api/src/shared/security/googleToken.js`.

It sits next to the email and password (`login.md`), which did not change. For parents and teachers.

## Setup

One OAuth client id (type "Web application") from Google Cloud Console, with the web app's addresses
under "Authorized JavaScript origins". The same value goes in two settings:

- `GOOGLE_CLIENT_ID` for the API. Unset: the routes answer 503 `google_off`.
- `VITE_GOOGLE_CLIENT_ID` for the web app, when it is built. Empty: no button.

It is public. No client secret is used.

## Routes

Under `/api/v1`, without a login. `credential` is the ID token from Google's button.

| Route                        | Body                                                           | Success                       |
| ---------------------------- | -------------------------------------------------------------- | ----------------------------- |
| `POST /auth/google`          | `{ credential }`                                               | 200 `{ token, user }`         |
| `POST /auth/google/register` | `{ credential, name, policyVersion, country?, childConsent? }` | 201 `{ token, user, family }` |

`childConsent` is `true` or left out: the parent's consent for their children (`parent-settings.md`,
`childConsentAt`). Call `/auth/google` first. On 404 `no_account`, show the name, country and policies, then register.

| Status | `error`                                    | When                                                                                                             |
| ------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| 404    | `no_account`                               | a new parent, with `profile: { name, email }`. Nothing is saved                                                  |
| 401    | `google_token_invalid`                     | not Google's token, not for us, expired (1 hour), or the email not verified                                      |
| 403    | `google_refused`                           | an admin's or reviewer's account                                                                                 |
| 403    | `account_suspended`, `account_deactivated` | an admin closed the account ([login.md](login.md)). Said only when Google runs the address or the two are joined |
| 409    | `use_password`                             | the email has an account that cannot be joined safely                                                            |
| 409    | `try_again`                                | the account changed at the same moment                                                                           |
| 503    | `google_off`                               | no client id                                                                                                     |
| 503    | `google_unavailable`                       | Google's keys cannot be read                                                                                     |
| 429    |                                            | too many requests                                                                                                |

## Decisions

1. **No emailed code:** Google has checked the email, so the account is verified at once.
2. **The policies are still accepted** by a new parent, on our own screen.
3. **The same email is the same account.** It is joined once (audited as `account.google_linked`), only
   when Google runs the mailbox: Gmail or a Google Workspace domain. Another address may have changed
   owner since Google checked it, so that person logs in with the password.
4. **An account whose email was never verified loses its password** when it is joined: a stranger may
   have made it with someone else's email.
5. **Staff do not use it,** as with a forgotten password (SEC-012).
6. **A Google account has no known password.** Changing the password asks for the current one, so the
   parent sets it first with "Forgot password?".

## Deleting the account

`DELETE /families/me` takes `{ password }` as before, or `{ credential }`: a token from Google's
button made in the last 5 minutes, for the Google account joined to this parent. Never both.

| Status | `error`                            | When                                      |
| ------ | ---------------------------------- | ----------------------------------------- |
| 403    | `google_mismatch`                  | another Google account, or none is joined |
| 403    | `google_expired`                   | an old or bad token: confirm again        |
| 503    | `google_off`, `google_unavailable` | as above                                  |

## Leaving the child's screens

`POST /families/me/confirm` (the parent's login) takes `{ credential }`, with the same rules and
refusals as above, and answers 200 `{ status: "success" }`. It changes nothing and gives no new
token. Refusals count in the failed-login limit (429). The web app's "Return to Dashboard" uses it
in place of the password, only when the account has `passwordUnset`.

`GET /families/me` has `passwordUnset: true` when the parent has no password of their own: the account
was made with Google, or joined to it before its email was verified. Setting one with "Forgot
password?" removes it. Accounts made with Google before 2026-12-17 do not have the mark.

## The account

`GET /families/me` has `googleLinked: true` when a Google account is joined, and no such field
otherwise. Choosing the Google account deletes nothing: the parent still ticks the box and presses
the red button.
