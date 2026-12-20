# Platform settings

- Code: `apps/api/src/config/platformSettings.js` (what each setting is, and its value now),
  `apps/api/src/controllers/platformSettingsController.js`, `apps/web/src/pages/admin/settings-page.tsx`.

Only Platform Admins read or change them. Other staff who open the page are told so with their own
role, and the page asks the API for nothing.

## The settings

| Key                   | Today, until someone saves it  | Options                          | High risk | State       |
| --------------------- | ------------------------------ | -------------------------------- | --------- | ----------- |
| `timeZone`            | `FAMILY_TIME_ZONE`, else `UTC` | 11 IANA zones and the host's own | no        | active      |
| `supportEmail`        | none                           | an email, up to 200 characters   | no        | saved only  |
| `defaultLanguage`     | `ar`                           | `ar`, `en`                       | no        | active      |
| `parentConsent`       | on                             | none                             | yes       | locked      |
| `childDataReason`     | off                            | on, off                          | yes       | active      |
| `auditRetentionDays`  | none: kept for good            | whole days, 30 to 3650           | yes       | saved only  |
| `inactiveChildMonths` | none: never deleted            | 12, 24, 36                       | yes       | saved only  |
| `adminTwoStep`        | off                            | none                             | yes       | unavailable |
| `adminIdleMinutes`    | none: no limit                 | 15, 30, 60, 120                  | yes       | active      |
| `reauthMinutes`       | 5                              | 2, 5, 10, 15                     | yes       | active      |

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
  changes. The web app reads it from `GET /api/v1/platform`, the only public setting.
- **Support email.** No page or email shows a support contact yet. The page says so.
- **Parent consent.** Always on, in the routes that already check it. The API refuses any change.
- **Reason for child data.** See below.
- **Retention and inactive accounts.** Kept only. No job reads them and nothing is deleted.
  The audit log has no retention job and refuses deletion. A child is deleted only by the parent.
- **2-step verification.** Does not exist on the platform. The API refuses to turn it on and the page
  shows it as unavailable.
- **Inactivity.** `authenticate` keeps when each login of a content, review or platform admin was last
  used (`AdminSession`, a digest of the token). Over the limit it answers 401 `session_idle` and that
  login never works again. A new or shorter limit applies to logins that are already open. A page
  left open keeps showing what it had until its next request.
- **Re-authentication.** How long a started "Confirm it's you" may be finished
  ([admin-reauthentication.md](admin-reauthentication.md)). It is set when the confirmation starts, so
  a change never affects one already started, its own included.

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
an attempt to change consent or 2-step verification, are written as `access.denied`.

Audit references are the events' own ids, so the page lists them. There are no `AUD-` numbers.

## Decided

1. Nothing deletes audit records or child accounts. Both settings stay saved only.
2. The options of each list and the 3650-day maximum are approved for now.
3. The reason is a fixed list.

Still to come: a designer's review of the reason dialog and of the Arabic, dark and tablet versions.
