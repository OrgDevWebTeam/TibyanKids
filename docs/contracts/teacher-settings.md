# Teacher settings contract (v1.1)

- Owners: Mousa (the API), Osama (the teacher settings screen, FE-08), Ola (the design).
- Status: proposed on 2026-12-11, for Qussai to agree.
- Code: `teacherSettingsSchema` in `apps/api/src/features/teaching/validation/teacherValidation.js`, the
  `preferences` of `apps/api/src/features/accounts/models/User.js`.

The teacher's settings screen has the language, the theme, the time zone and a log out button.
Log out needs no API (the web app forgets the token), and neither does the theme: it stays in the
browser.

## Routes

All under `/api/v1`, for teachers only.

| Route                     | What                                                                      |
| ------------------------- | ------------------------------------------------------------------------- |
| `GET /teacher/settings`   | the teacher's settings                                                    |
| `PATCH /teacher/settings` | saves **only the settings sent** (at least one); answers with all of them |

## Fields

| Field      | Values       | Default                             | Can change |
| ---------- | ------------ | ----------------------------------- | ---------- |
| `locale`   | `ar`, `en`   | `ar`                                | yes        |
| `timeZone` | an IANA name | the platform's (`FAMILY_TIME_ZONE`) | yes        |

```json
{ "status": "success", "settings": { "locale": "en", "timeZone": "Asia/Amman" } }
```

## Errors

| Status | When                                                  |
| ------ | ----------------------------------------------------- |
| 400    | an unknown value, an empty change, or any other field |
| 401    | no login                                              |
| 403    | not a teacher                                         |

## Decisions

1. **`PATCH`, not `PUT`.** It saves only what is sent, so a setting added later is never reset by a
   screen that does not know it.
2. **The theme is not saved on the server** (Osama, 2026-12-12). It is a choice for one screen, and
   the web app already keeps it in the browser (`apps/web/src/shared/utils/theme.ts`). Sending it is a 400.
3. **The time zone follows the teacher's device** (Mohammad, 2026-12-19). The web app saves it; the
   screens only show it. Changing it moves the weekly hours' clock times, never the moments: see
   "Times and time zones" in `lessons.md`.
