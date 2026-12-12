# Teacher settings contract (v1.0)

- Owners: Mousa (the API), Osama (the teacher settings screen, FE-08), Ola (the design).
- Status: proposed on 2026-12-11, for Qussai to agree.
- Code: `teacherSettingsSchema` in `apps/api/src/validations/teacherValidation.js`, the
  `preferences` of `apps/api/src/Models/User.js`.

The teacher's settings screen has the language, the theme, the time zone and a log out button.
Log out needs no API (the web app forgets the token).

## Routes

All under `/api/v1`, for teachers only.

| Route                     | What                                                                      |
| ------------------------- | ------------------------------------------------------------------------- |
| `GET /teacher/settings`   | the teacher's settings                                                    |
| `PATCH /teacher/settings` | saves **only the settings sent** (at least one); answers with all of them |

## Fields

| Field      | Values          | Default                             | Can change              |
| ---------- | --------------- | ----------------------------------- | ----------------------- |
| `locale`   | `ar`, `en`      | `ar`                                | yes                     |
| `theme`    | `light`, `dark` | `light`                             | yes                     |
| `timeZone` | an IANA name    | the platform's (`FAMILY_TIME_ZONE`) | **not yet** (read only) |

```json
{ "status": "success", "settings": { "locale": "en", "theme": "dark", "timeZone": "Asia/Amman" } }
```

## Errors

| Status | When                                                                                         |
| ------ | -------------------------------------------------------------------------------------------- |
| 400    | an unknown value, an empty change, or any other field (`timeZone` included, while read only) |
| 401    | no login                                                                                     |
| 403    | not a teacher                                                                                |

## Decisions

1. **`PATCH`, not `PUT`.** Each switch saves on its own, so changing the theme never resets the
   language.
2. **Saved on the server,** so the teacher sees the same language and theme on every device. Before
   login the web app can keep using the browser's theme (`apps/web/src/lib/theme.ts`).
3. **The time zone is read only for now.** The API serves one time zone for the whole platform
   (`apps/api/src/teaching/weeklyTime.js`). Letting a teacher change it means their hours, the
   parents' booking screen and the lesson times work across zones; that is a later decision for
   Mohammad and Qussai, once teachers outside the platform's zone join.
