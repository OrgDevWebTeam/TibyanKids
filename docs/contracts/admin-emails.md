# Platform Admin emails

- Code: `apps/api/src/features/admin/controllers/adminEmailsController.js`, `apps/api/src/features/admin/services/`,
  `apps/api/src/shared/email/accountEmails.js`, `apps/api/src/shared/email/newsEmails.js`,
  `apps/web/src/features/admin/pages/emails-page.tsx`, `apps/web/src/app/pages/stop-news-page.tsx`.

All of them are sent as every other email of the platform: with Resend, from `MAIL_FROM`, in English only
(`MAIL_LANGUAGES` in `apps/api/src/shared/email/layout.js`).

Every automatic email opens with a greeting and closes with the team's name. The footer has the platform's
support email, when the settings have one, and a link to the terms. An email with a code has no link to the terms.
When what an email says about suspending, plans or sessions changes, change the terms too (`terms` in both
dictionaries, sections 5, 7, 13 and 18).

## Emails about an account

Sent automatically, to the account's own email if it was verified.

| When                                        | Says                                                               |
| ------------------------------------------- | ------------------------------------------------------------------ |
| An admin suspends or deactivates an account | Nobody can log in, nothing was deleted, and the admin's reason     |
| An admin activates it again                 | It is open, with a link to log in                                  |
| A parent deletes their account              | It is gone for good, and nothing more is paid                      |
| An admin deletes an account                 | It and its personal data are gone for good, and the admin's reason |

The reason `other` is left out. The support email of the platform's settings is in them when there is one. The
address of a deleted account is forgotten after that email.

`POST /api/v1/admin/users/:id/status-email` sends the one about a suspended or deactivated account again, with the
reason of that change. No password, as with a setup code: it changes no access. 409 `account_open` or
`not_verified`, 429 after 3 in an hour, 502 `email_failed`. Audited as `user.status_emailed`.

## How many were sent

`automatic` counts what the platform sends by itself, for the last 30 days at most: `since` (the first day that is
counted, or null) and `kinds`, every kind with `sent`, `failed` (tries, so one email can be in it more than once)
and `lastSentAt`. `EmailTally` keeps one row for a day and a kind for 90 days: no address, account or text.
Emails from before it was there are not counted.

"Sent" means that Resend accepted the email. Whether it arrived is only known in Resend. An address that belongs
to nobody (`example.com`) never counts as sent while Resend is on. An email an admin wrote that reached nobody
says so on the page, and its numbers go up by themselves while it is being sent.

## Emails an admin writes

| `kind`    | Who gets it, of the people the admin picks                                                                | Coupon |
| --------- | --------------------------------------------------------------------------------------------------------- | ------ |
| `news`    | Only those who turned `productNews` on                                                                    | never  |
| `offer`   | Every parent whose family can use the coupon, also with `productNews` off, but not one who stopped offers | always |
| `message` | Everyone, picked by name. For a question about an account                                                 | never  |

All of them need an active account with a verified email. `productNews` is off at first (parents and content admins, in
their settings), and the date they agreed is kept. News can be sent when nobody has it on: it reaches nobody.

**Offers go to people who did not ask for them** (Mohammad, 2026-12-26). So every offer says why it came and has a link
that stops offers (`preferences.offersStoppedAt`), and nobody who used it gets another. Product news is not changed by it.
The terms say this in sections 11 and 18: change both together.

- `GET /api/v1/admin/emails`: `real` (false: no email provider is set up), `publicLinks` (false: `CLIENT_ORIGIN` is not an https address, so links in emails work for nobody and mailboxes may call them spam), `automatic` (below), `readers` (how many have product news on now), `limits`, `plans`, `coupons` (the ones that
  work now) and the last 20 in `news`, each with `kind`, `audience`, `coupon`, `status`, `total`, `sent` and `failed`.
- `GET /api/v1/admin/emails/people?search=`: up to 10 accounts by name or email, each with `plan`, `productNews` and
  `offers` (a parent who did not stop them).
- `POST /api/v1/admin/emails/news`: `{ kind, audience, coupon, subject, body, link }`, with
  [the password](admin-reauthentication.md). `audience` is `{ type: "all" }`, `{ type: "plans", plans }` (the plan a
  family has now, `free` without one) or `{ type: "people", ids }` (up to 100). `coupon` is a code or null, and `link`
  is null or `{ label, url }` with an https address. 409 `no_readers` (never for news) or `coupon_not_live`. Audited as `news.sent`.
- `POST /api/v1/admin/emails/news/count`: `{ kind, audience, coupon }` gives `total`, how many would get it now.
- `POST /api/v1/admin/emails/news/test`: the same without the password, only to the admin's own email. 409 `test_address` when that belongs to nobody.

**An offer** has the coupon's code, discount, plans and last day. It goes only to parents whose family can still
use it: on a plan the coupon is for, and not used before. The code is not tied to the people who got it: a
coupon for one person is one with `maxFamilies` 1 ([coupons](admin-coupons.md)).

It is sent after the answer, one email a second, so other emails are not held up. How far it is is saved after each
one: a server that stops goes on where it was, and nobody gets it twice. When Resend does not work, it is tried
again every 5 minutes for 3 days (`sending`), and then it is `stopped`. Who it is for is kept only until it is
sent.

Every `news` email and every `offer` has a link to `/:locale/stop-news#<token>`. That page sends `POST /api/v1/product-news/stop` with
`{ token }`, without signing in: it turns off product news, or offers when the token starts with `offers.`, for that account and does nothing else. 400 `bad_link`.
