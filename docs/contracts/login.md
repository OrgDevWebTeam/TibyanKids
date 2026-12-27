# Log in and email verification contract (v1.1)

- Owners: Mousa (the API), Osama (the sign-in screens, G03, G04 and G06).
- Status: proposed on 2026-12-13, for Qussai to agree.
- Code: `apps/api/src/features/accounts/controllers/authController.js` and `src/shared/middleware/authenticate.js`.

## The rule

**No account signs in before its email is verified** (FR-AUTH-001). It is the same for parents,
teachers and staff.

## Log in

`POST /api/v1/auth/login` with `{ email, password }`:

| Status | When                                          | Answer                                            |
| ------ | --------------------------------------------- | ------------------------------------------------- |
| 200    | right password, verified email                | `{ token, user }`                                 |
| 403    | right password, the email is not verified yet | `error: "email_not_verified"`, with `token, user` |
| 403    | right password, an admin suspended it         | `error: "account_suspended"`                      |
| 403    | right password, an admin deactivated it       | `error: "account_deactivated"`                    |
| 401    | wrong email or password                       | the same for both                                 |
| 429    | too many failed logins                        |                                                   |

On `email_not_verified`, show the code screen. Its `token` works only for these three, until the email is verified:

- `POST /auth/resend-verification`: the code lasts 10 minutes, so ask for a new one first
- `POST /auth/verify-email-code` with `{ code }`
- `PATCH /auth/email`, to correct the address

Every other route answers 403 `email_not_verified`. After the code is right, the same token opens the
account, so the password is not asked again. The token from `POST /auth/register` works the same way.

## Decisions

1. **Each 403 comes only after the right password,** so it does not tell a stranger who has an account,
   or that it was closed. "Forgot password?" still gives everyone the same answer.
2. **Verification needs email,** which is sent with Resend (BE-20). Staging and production do not
   start without its settings.
3. **A platform admin adds teachers and staff** (`admin-users.md`). They set their first password with
   an emailed code, which also verifies the email. The first platform admin is added by hand, with
   `emailVerifiedAt` set, as `scripts/seed-admin.js` does in development.
