# Child login by QR contract (v1.0)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree.
- Code: `apps/api/src/features/children/controllers/childLoginController.js`, `apps/api/src/shared/security/childAccess.js`.

A parent shows a QR, the child scans it with their own device, and the child is signed in there.

## Routes

All under `/api/v1`.

| Route                              | Who      | Body       | Answer                              |
| ---------------------------------- | -------- | ---------- | ----------------------------------- |
| `POST /children/:id/child-login`   | parent   | none       | `{ code, expiresAt, secondsLeft }`  |
| `POST /auth/child-login`           | no login | `{ code }` | `{ token, expiresAt, child }`       |
| `DELETE /children/:id/child-login` | parent   | none       | 204, signs the child out everywhere |

`child` has `id`, `name`, `nickname`, `gender`, `avatarId`, `ageBand`, `homeLanguage` and `hasPhoto`.

## The screens

- **The parent's:** draw the QR from `code`. It works **once, for 1 hour**. Until then
  the answer is the same code (200); after it was used, was ended or its hour is over, it is a new one (201).
  So the page asks again every 10 seconds while the QR is on the screen, and at once when its time is over.
  `secondsLeft` is for the clock: the time on the parent's device may be wrong.
- **What the QR holds:** a link to the web app with the code after a `#`, for example
  `https://<web app>/child-login#<code>`. What comes after `#` is never sent to a server, so the code
  stays out of logs.
- **The child's:** send the code, keep the `token`, and use it like any other login. It lasts 60
  minutes (`expiresAt`). On a 401, ask for a new QR.

## What the child's login can open

Only this child, and only:

- their profile and picture, today's plan, growth, rewards and tasks (with the child's own answer)
- stories and story reports, recitation, Quran sessions and progress, Arabic and placement
- [pet selection, task completion, Faith and planet counts](child-dashboard.md)
- their weekly lessons and group sessions, with Join

`GET /content`, `GET /content/:id` and `GET /stories/:id/task` need `?childId=<the child's id>`.

Everything else answers 403: brothers and sisters, messages, notifications, settings, the PIN,
consent, booking, joining or leaving a group session, general reports and every deletion. A new route stays
closed to children until it is added to the list in `childAccess.js`.

## Errors of `POST /auth/child-login`

| Status | When                                                           |
| ------ | -------------------------------------------------------------- |
| 400    | not a code at all                                              |
| 401    | used, expired, ended, or the child or the parent is not active |
| 429    | too many wrong codes                                           |

## Decisions

These were made so the work could go on. Mohammad can change any of them.

0. **One code at a time, the same on every screen** (2026-12-26). Before, each opening of the page or the
   pop-up made a new code and ended the one a child was about to scan. For this the code is kept
   encrypted beside its hash.
1. **1 hour for the QR** (it was 5 minutes until 2026-12-13), **and 60 minutes for the login.** The
   login's time is a setting (`CHILD_SESSION_MINUTES`, 5 to 1440). A photo of the QR works for that hour
   too, so the parent can end it early with `DELETE /children/:id/child-login`.
2. **The login ends early** when the parent signs the child out, changes or resets the password, or
   withdraws consent, and when the child is archived.
3. **The child has no account of their own.** In the audit log their actions carry the parent's id and
   the role `child`.
