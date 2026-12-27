# Secrets Handling (SEC-004)

Last updated: 2026-12-02

## Purpose

This file explains where secrets live, how they are kept out of source control, and what to do if one is exposed.

## Where secrets live

- Secrets live only in `apps/api/.env` on each developer's or server's machine.
- `.env` and `.env.*` are listed in `.gitignore`, so they are never committed.
- `apps/api/.env.example` shows the variable names with placeholder values only. It is the only env file that is committed.

## Current secrets

| Name                                         | What it is                                                                                                                                                                                                                                                          | Where it is used                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `DATABASE_PASSWORD`                          | Password of the MongoDB Atlas database user                                                                                                                                                                                                                         | `src/shared/settings/env.js`                |
| `JWT_SECRET`                                 | Key used to sign login tokens. Anyone who has it can create a valid token for any user                                                                                                                                                                              | `src/shared/settings/env.js`                |
| `AUDIO_ENCRYPTION_KEY`                       | Key that encrypts stored recordings (64 hex characters). Anyone with it and the files can play every recording. **Back it up apart from the bucket**: without it every recording is lost                                                                            | `src/shared/storage/childRecordings.js`     |
| `AUDIO_TOKEN_SECRET`                         | Signs the short-lived links to a recording. Must differ from `JWT_SECRET`                                                                                                                                                                                           | `src/shared/storage/childRecordings.js`     |
| `SESSION_VIDEO_ENCRYPTION_KEY`               | Key that encrypts the session videos teachers upload (64 hex characters). Must differ from the other keys. Unset, teachers cannot upload videos. **Back it up apart from the videos**: without it every video is lost                                               | `src/shared/storage/sessionVideoStorage.js` |
| `PHOTO_ENCRYPTION_KEY`                       | Key that encrypts the children's and teachers' profile pictures (64 hex characters). Must differ from `AUDIO_ENCRYPTION_KEY`. **Back it up apart from the bucket**: without it every picture is lost                                                                | `src/shared/storage/childPhotos.js`         |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Access to the recordings and the photos bucket (for R2, a token with Object Read and Write on those two buckets only). Read by the AWS SDK                                                                                                                          | `src/shared/storage/s3ObjectStore.js`       |
| `RESEND_API_KEY`                             | Key that sends email from our domain with Resend. Anyone who has it can send email as us. Permission: sending only. One key for each environment                                                                                                                    | `src/shared/settings/env.js`                |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`   | The PayPal app that charges the families' saved accounts. Anyone who has them can take and refund payments. One app for each environment; the live one in production, and on staging only for the last tests with real money. `PAYPAL_WEBHOOK_ID` is kept with them | `src/shared/settings/paypalRules.js`        |

`MAIL_FROM`, the address emails are sent from, is not a secret, but it stays out of the repository too, because the repository is public.

Non-secret settings are kept in the same file for convenience: `REFERENCE_AUDIO_DIR` (the folder with the reference recitation; unset, no audio is served), `FAMILY_TIME_ZONE` (the day of the daily summary and the daily plan, default `UTC`), `WEEK_STARTS_ON` (the first day of the week, default 0 = Sunday), `REVIEW_SAMPLE_PERCENT` (the share of accepted ayat a teacher checks too, default 10), `TEACHER_RECORDING_ACCESS` (`on` lets an assigned teacher listen to a recording to decide a note, default `off`), `BOOKING_MINUTES` (the slot a weekly lesson takes in the teacher's week, the teacher is busy for all of it, default 60), `LESSON_MINUTES` (how long the live lesson lasts inside its slot, shown to parents, default 45), `CHILD_SESSION_MINUTES` (how long a child stays signed in after scanning the QR, default 60), `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `JWT_EXPIRES_IN`, `AI_SERVICE_URL`, `AI_TIMEOUT_MS`, `VOICE_SERVICE_URL` and `VOICE_TIMEOUT_MS` (the voice service that says each child's welcome with their name; unset, or without `PHOTO_ENCRYPTION_KEY`, no name clips are made, default timeout 120000), `API_RATE_LIMIT` (other requests per IP per 15 minutes, default 2000), `AUTH_RATE_LIMIT` (register and verification requests, and separately failed logins, per IP per 15 minutes, default 20), `UPLOAD_RATE_LIMIT` (recitation and picture uploads per signed-in account per 15 minutes, default 60), `UPLOAD_DIR` (the folder for profile pictures, default `uploads`), `PHOTO_STORE`, `PHOTO_S3_BUCKET`, `PHOTO_S3_REGION` and `PHOTO_S3_ENDPOINT` (where profile pictures are kept, see `child-photo.md`), `CACHE_TTL_SECONDS` (how long curriculum and published content are kept in memory, default 60, 0 = off), `TRUST_PROXY` (how many proxies sit in front of the API, default 0; set it to the real number behind a load balancer), the session video settings `SESSION_VIDEO_DIR` (the private folder for the encrypted videos, default `private-session-videos`), `SESSION_VIDEO_MAX_MB` (the largest upload, default 1024), `SESSION_VIDEO_LINK_SECONDS` (how long a link to watch one works, default 10800) and `SESSION_VIDEO_RETENTION_DAYS` (how long a video is kept, default 30), the recording settings `AUDIO_RETENTION_DAYS`, `AUDIO_LINK_SECONDS`, `AUDIO_STORE`, `AUDIO_DIR`, `AUDIO_S3_BUCKET`, `AUDIO_S3_REGION` and `AUDIO_S3_ENDPOINT` (see `audio-storage.md`), and the `DATABASE` connection string with the `<PASSWORD>` placeholder.

The AI service (`services/ai`) has no secret: it runs on our own machine and only the API can reach it.

Future secrets must be added to `.env.example` as names only, and listed in the table above.

## JWT_SECRET rules

- It must be at least 32 characters. The server refuses to start otherwise.
- Generate it randomly, for example: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- Use a different value in development, staging and production.
- The placeholder in `.env.example` is deliberately too short, so a copied example file cannot start the server with a known secret.

## Separate environments (OPS-001)

- Development, staging and production each use their own values and their own database.
- `NODE_ENV` selects the environment. It must be `development`, `staging` or `production`.
- `src/shared/settings/env.js` checks the configuration when the server starts. If a variable is missing or invalid, the server prints what is wrong and exits. It never starts with a bad configuration.
- The password is URL-encoded before it is placed in the connection string, so special characters do not break the connection.
- Outside development, `src/shared/settings/envRules.js` also refuses a database connection that is not encrypted or is local (see the next section).

## Encryption of sensitive data (SEC-003)

### In transit

- **Database.** The server connects to MongoDB Atlas over TLS. In staging and production the server refuses to start unless `DATABASE` uses `mongodb+srv://` (TLS is on by default) or `tls=true`, TLS is not turned off (`tls=false`, `ssl=false`), and the host is not local. The rule is in `src/shared/settings/envRules.js` and tested in `tests/shared/envRules.test.js`. Development is not restricted, so a local database still works on a laptop.
- **API.** HTTPS is provided by the hosting platform in front of the container. No host is chosen yet (see `docs/DEPLOYMENT.md`), so this is not verified. The hosting decision must allow HTTPS only. The server already sends the HSTS header (through `helmet`).
- **AI service.** It is internal and never exposed to browsers. On a laptop it is reached over plain HTTP on localhost. For staging and production the connection must stay on a private network or use TLS. This is not decided yet (open question below).

### At rest

- **Passwords** are stored only as bcrypt hashes and are never returned by a query (`select: false`).
- **Email verification codes** are stored only as keyed hashes (HMAC-SHA256, with a key derived from `JWT_SECRET` and the user id mixed in), because a plain hash of 4 digits can be reversed by trying all 10,000. They expire after 10 minutes.
- **Admin sign-in codes** (2-step verification) are kept the same way, with a key of their own, for 10 minutes and 5 tries.
- **Keys entered in Settings** (the PayPal secret and the Resend key) are encrypted with AES-256-GCM and a key made from `JWT_SECRET` (`src/shared/security/secretBox.js`), and never returned. A new `JWT_SECRET` means entering them again.
- **Audio** is not stored without `AUDIO_ENCRYPTION_KEY`. With it, the recordings a teacher reviews are kept for 14 days (`AUDIO_RETENTION_DAYS`), encrypted with AES-256-GCM (`AUDIO_ENCRYPTION_KEY`) before it is written to the bucket or folder (`audio-storage.md`).
- **Database storage.** Encryption at rest is a property of the MongoDB Atlas cluster (ADR-0003). It cannot be checked from the code, so it must be confirmed for the chosen Atlas tier and recorded here.

### Open questions

1. Which Atlas tier is used for staging and production, and is encryption at rest confirmed for it?
2. Which host serves the API, and does it enforce HTTPS only?
3. How is the connection to the AI service protected in staging and production (private network or TLS)?

## Rotation

If a secret is shared by mistake (chat, screenshot, commit, log):

1. Replace it: for the database password, change it in MongoDB Atlas (Database Access, edit the user's password). For `JWT_SECRET`, generate a new random value (then enter the PayPal secret and the Resend key in Settings again, if they were saved there). For `PAYPAL_CLIENT_SECRET`, add a new secret to the app in PayPal's developer site and turn the old one off. For `RESEND_API_KEY`, create a new key in Resend and delete the old one.
2. Update `apps/api/.env` on every machine that uses it.
3. Tell the team.
4. If it was committed to git, treat it as exposed even after the file is deleted, because it stays in the git history.

Rotating `JWT_SECRET` logs everyone out, because old tokens stop being valid. It also makes every unused verification or password reset code stop working; people ask for a new one.

Rotating `AUDIO_TOKEN_SECRET` only stops the listening links of the last few minutes. Rotating `AUDIO_ENCRYPTION_KEY` makes every stored recording unreadable, because old keys are not kept yet (S-19 in `security-review.md`): turn storing off and let the old recordings expire first. Rotating `PHOTO_ENCRYPTION_KEY` makes every stored picture unreadable in the same way, and pictures do not expire: parents would upload them again.

Owner of rotation: Mohammad (Team Leader)

Secrets should also be rotated when a team member who knew them leaves the project.

## Logs

- Never log secrets, tokens, passwords or full request bodies.
- One development-only exception: with no `RESEND_API_KEY`, or for an address that belongs to nobody (such as `@example.com`), `src/shared/email/mailer.js` prints the email, with its code, to the console when `NODE_ENV` is `development`. Tests turn it off with `MAIL_LOG=off`. Staging and production never print a code. The code is also single-use, allows 5 attempts and expires after 10 minutes (15 for a password).
- When Resend refuses an email, only its status and a one-word reason are logged (`src/shared/email/resend.js`), never the address or the code.
- Audit entries only accept `meta` keys from `ALLOWED_META_KEYS`, and only short text values, for this reason (see `authorization-review.md`).

## Checks before every commit

- Run `git status` and confirm `.env` is not listed.
- Never paste real values into code, tests, docs or pull requests.
