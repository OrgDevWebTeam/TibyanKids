# Platform settings

- Code: `apps/api/src/shared/settings/platformSettings.js` (what each setting is, and its value now),
  `apps/api/src/features/admin/controllers/platformSettingsController.js`, `apps/web/src/features/admin/pages/settings-page.tsx`.

Only Platform Admins read or change them. Other staff who open the page are told so with their own
role, and the page asks the API for nothing.

## The settings

| Key                   | Today, until someone saves it  | Options                          | High risk | State      |
| --------------------- | ------------------------------ | -------------------------------- | --------- | ---------- |
| `timeZone`            | `FAMILY_TIME_ZONE`, else `UTC` | 11 IANA zones and the host's own | no        | active     |
| `supportEmail`        | none                           | an email, up to 200 characters   | no        | active     |
| `instagramUrl`        | none                           | a link on instagram.com, or none | no        | active     |
| `youtubeUrl`          | none                           | a link on youtube.com, or none   | no        | active     |
| `facebookUrl`         | none                           | a link on facebook.com, or none  | no        | active     |
| `whatsappNumber`      | none                           | `+` and 8 to 15 digits, or none  | no        | active     |
| `defaultLanguage`     | `ar`                           | `ar`, `en`                       | no        | active     |
| `parentConsent`       | on                             | none                             | yes       | locked     |
| `childDataReason`     | off                            | on, off                          | yes       | active     |
| `auditRetentionDays`  | none: kept for good            | whole days, 30 to 3650           | yes       | saved only |
| `inactiveChildMonths` | none: never deleted            | 12, 24, 36                       | yes       | saved only |
| `adminTwoStep`        | off                            | on, off                          | yes       | active     |
| `adminIdleMinutes`    | none: no limit                 | 15, 30, 60, 120                  | yes       | active     |
| `reauthMinutes`       | 5                              | 2, 5, 10, 15                     | yes       | active     |
| `siteAddress`         | `CLIENT_ORIGIN`                | an https address, without a page | yes       | active     |
| `googleClientId`      | `GOOGLE_CLIENT_ID`             | a Google client id, or none      | yes       | active     |
| `childSessionMinutes` | `CHILD_SESSION_MINUTES`        | 5 to 1440                        | no        | active     |
| `trialDays`           | `BILLING_TRIAL_DAYS`           | 0 to 90                          | yes       | active     |
| `lessonMinutes`       | `LESSON_MINUTES`               | 15 to `BOOKING_MINUTES`          | no        | active     |
| `reviewSamplePercent` | `REVIEW_SAMPLE_PERCENT`        | 0 to 100                         | no        | active     |
| `apiRateLimit`        | `API_RATE_LIMIT`               | 300 to 20000 in 15 minutes       | yes       | active     |
| `authRateLimit`       | `AUTH_RATE_LIMIT`              | 10 to 200 in 15 minutes          | yes       | active     |
| `uploadRateLimit`     | `UPLOAD_RATE_LIMIT`            | 10 to 500 in 15 minutes          | yes       | active     |

The values in the design are examples. What the platform did before this page was kept, so it starts
with UTC, Arabic, no idle limit and no retention values. Once a limit or a retention value is chosen
it can be changed but not cleared.

## What enforces each one

- **Time zone.** Every place that used `FAMILY_TIME_ZONE` now reads `settings.timeZone`; the variable
  is only the first value. A booking keeps the zone it was made in. A teacher's hours follow the
  teacher's own device, and this zone only until one is saved. Days in plans, summaries, streaks and rewards follow
  the new zone from then on, so an activity close to midnight can count for another day.
- **Default language.** New accounts start with it, and it opens an address that names no language
  when neither a saved choice nor the browser's language is Arabic or English. Nobody's own choice
  changes. The web app reads it from `GET /api/v1/platform`, which answers it, `googleClientId`,
  `supportEmail`, `instagramUrl`, `youtubeUrl`, `facebookUrl` and `whatsappNumber`. No other setting is public.
- **Support email.** In the emails ([admin-emails.md](admin-emails.md)) and in the landing page's footer.
  Without one, neither shows an address.
- **Social accounts and WhatsApp.** In the landing page's footer, which shows only the saved ones. A link must be
  `https`, on that network's own site (a subdomain such as `www.` too, and `fb.com` for Facebook) and name an
  account. The number is saved without spaces, and its link is `https://wa.me/<digits>`. Saved as none, it is gone.
- **Parent consent.** Always on, in the routes that already check it. The API refuses any change.
- **Reason for child data.** See below.
- **Retention and inactive accounts.** Kept only. No job reads them and nothing is deleted.
  The audit log has no retention job and refuses deletion. A child is deleted only by the parent.
- **2-step verification.** The password, then a code by email: [admin-two-step.md](admin-two-step.md).
- **Site address.** In the links of every email, PayPal's way back, and the browsers' right to call the API
  (CORS). `CLIENT_ORIGIN` keeps that right too, so Settings can still be opened there after a wrong one.
- **Google client id.** For the API's check and for the button of the web app. `VITE_GOOGLE_CLIENT_ID` is only
  used when the API does not answer. Saved as none, Google sign-in is off.
- **Request limits.** Read at each request. The lowest values keep a mistake from closing the platform.
- **Inactivity.** `authenticate` keeps when each login of a content, review or platform admin was last
  used (`AdminSession`, a digest of the token). Over the limit it answers 401 `session_idle` and that
  login never works again. A new or shorter limit applies to logins that are already open. A page
  left open keeps showing what it had until its next request.
- **Re-authentication.** How long a started "Confirm it's you" may be finished
  ([admin-reauthentication.md](admin-reauthentication.md)). It is set when the confirmation starts, so
  a change never affects one already started, its own included.

## From the server's `.env` to this page

A value saved here wins over the server's variable, which is only the first value. Payments
([admin-payments.md](admin-payments.md)) and the email account have a form of their own, because they hold a secret.

**Email account.** `GET /api/v1/admin/settings/email` answers `version`, `from`, `source` (`saved`, `server` or
`none`) and `hasKey`. `POST` takes `{ version, from, apiKey }` with the password; `apiKey: null` keeps the key in use.
Before it is saved, one email goes to Resend's own test address, so nobody gets it. The key is encrypted
(AES-256-GCM, a key made from `JWT_SECRET`) and never in an answer or the audit log. `version` is that of all the settings.
Errors: 400 `key_missing`, 400 `email_refused`, 400 `unchanged`, 502 `email_unavailable`, 409 `stale`. So
staging and production start without `RESEND_API_KEY` and `MAIL_FROM`; until an account is there, no email leaves
the server.

**Ready for launch.** `GET /api/v1/admin/settings/readiness` answers `environment` and `checks`, each
`{ key, ok, where, variable }`. It only says whether something is there, never a value.

**What stays on the server**, on purpose:

- What the API needs before it can read a setting: `NODE_ENV`, `PORT`, `DATABASE`, `DATABASE_PASSWORD`, `TRUST_PROXY`.
- Secrets that saved data depends on: `JWT_SECRET` and the encryption keys. Another one makes recordings, pictures
  and videos unreadable, or signs everybody out.
- Folders, buckets and the addresses of our own AI, voice and translation services: children's recordings are
  sent there, so a stolen admin login must not be able to send them somewhere else.
- How long recordings and videos are kept, and whether teachers may listen: the terms promise 14 days.
- `BOOKING_MINUTES` and `WEEK_STARTS_ON`: booked lessons and saved weeks are built on them.

## Reason for child data

While `childDataReason` is on, a teacher says why before a child's progress is shown:

`POST /api/v1/teacher/children/:childId/access` with `{ "reason": "lesson_preparation" }`, 201. The
reason is one of `lesson_preparation`, `progress_review`, `parent_question`, `support_request` and
`child_safety`; there is no free text, because the audit log can never be corrected.
It opens that child for that login for 15 minutes, and writes `child.data_accessed` with the teacher,
the child, the time, `field: "progress"` and the reason.

Until then `GET /teacher/children/:childId` and its `/level-up` answer 403 `reason_required`, and in
`GET /teacher/children` the child has `reasonRequired: true` without `current` and `lastReview`.
Parents and children are never asked.

Not covered, because they are part of a lesson or a review and not the progress report: the recitation
a teacher reviews, the "biggest gap" beside a booked lesson, the level in the list, and messages.

## Routes

`GET /api/v1/admin/settings` answers `version` and `settings`, each with `section`, `state`, `risk`,
`value`, and `options` or `min` and `max`. The page takes all of these from here.

`POST /api/v1/admin/settings`:

```json
{
  "version": 3,
  "changes": {
    "timeZone": { "from": "UTC", "to": "Asia/Amman" },
    "adminIdleMinutes": { "from": 30, "to": 60 }
  },
  "confirmationId": "...",
  "password": "..."
}
```

`confirmationId` and `password` are sent only when a change is high risk. They follow the shared
confirmation, which binds the admin, login, version and every old and new value. The answer is that
of `GET` and `events`, one `{ setting, auditId }` for each change.

| Status | `error`                                   | When                                                            |
| ------ | ----------------------------------------- | --------------------------------------------------------------- |
| 400    |                                           | Any wrong, unknown or unchangeable setting. `errors` names each |
| 403    | `confirmation_required`, `wrong_password` | A high-risk change without the right password                   |
| 409    | `confirmation_expired`                    | The confirmation is old, used or for other values               |
| 409    | `stale`                                   | Someone saved first: the version or an old value differs        |
| 429    | `confirmation_locked`                     | Too many wrong passwords                                        |

Everything is saved in one transaction or nothing is.

Each request of a signed-in person reads the saved settings right after their token is checked, and the
jobs read them twice a minute, so every server uses a change at once. If the settings cannot be read, the
request ends with 503 `unavailable`: at once without a database connection, and after three seconds at
most. It never goes on with old values, which could skip a rule such as the idle sign-out. A visitor
without a valid token gets a 401 without the database being asked.

## Audit

`settings.updated` for each setting, with `field`, `oldValue`, `newValue` and `method` (`password` or
`none`). It counts as a high-risk action on the dashboard. A high-risk change without a password, and
an attempt to change parental consent, are written as `access.denied`.

Audit references are the events' own ids, so the page lists them. There are no `AUD-` numbers.

## Decided

1. Nothing deletes audit records or child accounts. Both settings stay saved only.
2. The options of each list and the 3650-day maximum are approved for now.
3. The reason is a fixed list.

Still to come: a designer's review of the reason dialog and of the Arabic, dark and tablet versions.
