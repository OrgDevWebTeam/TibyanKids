# Audio Storage: Design, Threat Review and Backups (SEC-003, SEC-006, NFR-BACKUP001)

Date: 2026-12-02
Status: built and tested. Decided on 2026-12-19: the recordings a teacher reviews are kept for 14 days. It applies once the host sets `AUDIO_ENCRYPTION_KEY`; without the key nothing is stored. Purpose, retention class and deletion pathway are in `audio-retention.md`.

## What is stored

| What                           | Where                                                                             | Protection                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| The recording                  | A bucket (`AUDIO_STORE=s3`, for example Cloudflare R2), or the folder `AUDIO_DIR` | Encrypted with AES-256-GCM before it leaves the API. Random file name (`<uuid>.bin`)                       |
| Owner, attempt and delete date | `AudioRecording` in MongoDB                                                       | The file name is `select: false`. All fields are immutable. One recording per attempt (unique `attemptId`) |
| The encryption key             | `AUDIO_ENCRYPTION_KEY` in the server's secrets                                    | Never in the bucket, the database or the repository                                                        |
| The signing secret for links   | `AUDIO_TOKEN_SECRET` in the server's secrets                                      | Must differ from `JWT_SECRET`, checked at startup                                                          |

The AI result stays in `QuranAttempt`. Deleting a recording never touches the result.

## How it works

1. **Upload** (`POST /children/:id/recitation-attempts`). After the attempt is saved, `keepRecording` encrypts the audio, stores the file, saves an `AudioRecording` with `expiresAt` = now + `AUDIO_RETENTION_DAYS`, and checks that the child is still active. If anything fails, what was saved is removed and the child still gets the result. "Record again" uploads and repeated uploads keep nothing.
2. **Link** (`POST /children/:id/recitation-attempts/:attemptId/recording-link`, or `POST /teacher/notes/:noteId/recording-link` for an assigned teacher when teacher listening is on). A signed-in parent of an active child gets a token that works for `AUDIO_LINK_SECONDS` (default 300). It holds only the recording id and the user id.
3. **Listen** (`GET /recordings?token=`). No login, because an audio player cannot send one. The user, the family, the recording, its delete date and the child are all checked again. The listening is written to the audit log (`child.data_accessed`) **before** the audio is sent: if that fails, nothing is sent.
4. **Delete.** At once when consent is withdrawn or the child is archived. An hourly cleanup (started in `src/server.js`) removes expired recordings, retries failed deletions, removes recordings of children who are not active, and removes files without a record once they are older than the retention time.

Code: `src/shared/storage/childRecordings.js` (choice of store, keeping), `audioCipher.js`, `audioStorage.js`, `localObjectStore.js`, `s3ObjectStore.js`, `audioToken.js`, `recordingRemoval.js`, `src/features/quran/controllers/recordingController.js`, `src/features/quran/models/AudioRecording.js`.

## Settings

| Setting                                      | Default                     | Notes                                                                                   |
| -------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------- |
| `AUDIO_RETENTION_DAYS`                       | `14` with the key, else `0` | 0 to 365. 0 = no new recording is stored. Old ones are still deleted on their own dates |
| `AUDIO_ENCRYPTION_KEY`                       | none                        | 64 hex characters. Required when the days are above 0                                   |
| `AUDIO_TOKEN_SECRET`                         | none                        | At least 32 characters, not `JWT_SECRET`. Required when the days are above 0            |
| `AUDIO_LINK_SECONDS`                         | `300`                       | 30 to 900                                                                               |
| `AUDIO_STORE`                                | `local`                     | `local` or `s3`. Production refuses `local` when the days are above 0                   |
| `AUDIO_DIR`                                  | `private-audio`             | Only for `local`. Ignored by git and Docker. Never serve it                             |
| `AUDIO_S3_BUCKET`, `AUDIO_S3_REGION`         | none                        | Required for `s3`, also at 0 days. R2 uses the region `auto`                            |
| `AUDIO_S3_ENDPOINT`                          | none                        | R2: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, or `.eu.` in it for an EU bucket   |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | none                        | Read by the AWS SDK. For R2, a token with Object Read and Write on this bucket only     |

Generate the key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### The bucket

These settings are outside the code. Whoever creates the bucket must confirm them (gate 13):

- **Used for recordings only.** Nothing else in it.
- **Public access off.** On R2 it is off by default: no `r2.dev` address and no custom domain.
- **No versioning and no bucket lock.** Either one would keep files that the API deleted.
- **A lifecycle rule** that deletes objects after the longest allowed retention (365 days), as a safety net.
- **The token** can reach this bucket only, and the region or jurisdiction (for example R2's EU jurisdiction) is decided **before** the bucket is created, because it cannot be changed later.

## Threat review

Reviewed against SEC-003 (encryption) and SEC-006 (purpose, retention, deletion). Each row names the test that proves it, or says why it is not tested.

| #    | Threat                                                             | What stops it                                                                                                                                                 | Evidence                                                                                        | Left over                                                                            |
| ---- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A-1  | The bucket or folder is made public, or its files are copied       | Files are encrypted before they are stored, and the key is kept elsewhere. Names are random                                                                   | `tests/shared/audioStorage.test.js` (the audio is never on disk as it is)                       | Bucket settings are outside the code (S-20, gate 13)                                 |
| A-2  | A database backup is stolen                                        | The database holds names, owners and dates, never audio                                                                                                       | `src/features/quran/models/AudioRecording.js`                                                   | Who owns a recording is visible, as for attempts                                     |
| A-3  | The key is stolen                                                  | Useless without the files. It is kept apart from the bucket and the database                                                                                  | Startup refuses storing without a key (`tests/shared/audioRules.test.js`)                       | With both, every recording can be played. The key cannot be rotated yet (S-19)       |
| A-4  | A stored file is changed or swapped with another                   | AES-GCM refuses a changed file, and the file name is bound into the encryption                                                                                | `tests/shared/audioCipher.test.js`, `tests/shared/audioStorage.test.js`                         | None                                                                                 |
| A-5  | A file name from outside reaches the store (`../.env`)             | Only names that the API made itself are accepted                                                                                                              | `tests/shared/audioStorage.test.js`                                                             | None                                                                                 |
| A-6  | Another family's parent asks for a link                            | The child must be in the parent's family. The attempt must belong to that child. 404 and `access.denied`                                                      | `tests/features/quran/recordings.test.js`                                                       | None                                                                                 |
| A-7  | A link is forged or changed                                        | HS256 with its own secret, the algorithm and the purpose are fixed                                                                                            | `tests/shared/audioToken.test.js`                                                               | None                                                                                 |
| A-8  | A link leaks (history, logs, a forwarded message)                  | It works for 5 minutes, for one recording. `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Every use is checked again and audited               | `tests/features/quran/recordings.test.js`                                                       | Within its lifetime anyone holding it can listen. A proxy may log the address (S-21) |
| A-9  | A login token is used as a link, or a link to sign in              | Different secrets and a fixed purpose                                                                                                                         | `tests/features/quran/recordings.test.js`                                                       | None                                                                                 |
| A-10 | Consent is withdrawn, the child archived, or the account suspended | Recordings are deleted at once. Existing links stop working. The cleanup retries a failed deletion                                                            | `tests/features/quran/recording-removal.test.js`, `tests/features/quran/recordings.test.js`     | None                                                                                 |
| A-11 | Consent is withdrawn while a recording is being saved              | The child is checked again **after** the record is saved, so either this check or the deletion finds it                                                       | `tests/features/quran/recording-kept.test.js`                                                   | None                                                                                 |
| A-12 | A recording is kept longer than allowed                            | `expiresAt` is fixed when it is saved and cannot be changed. Expired recordings cannot be played and are deleted within an hour                               | `tests/features/quran/audioRecording.test.js`, `tests/features/quran/recording-removal.test.js` | Up to one hour late. Backups (see below)                                             |
| A-13 | Deleting fails and a file is left behind                           | The file is deleted before its record, so the record stays and the cleanup tries again. Files without a record are removed once older than the retention time | `tests/features/quran/recording-removal.test.js`                                                | None                                                                                 |
| A-14 | The API is connected to the wrong, empty database                  | Files without a record are only removed when older than the retention time, so recent recordings survive                                                      | `tests/features/quran/recording-removal.test.js`                                                | Older ones would be removed, but they are past their date anyway                     |
| A-15 | An unsafe configuration                                            | Startup refuses: storing without a key or secret, the login secret reused, `s3` without a bucket, or a local folder in production                             | `tests/shared/audioRules.test.js`                                                               | None                                                                                 |
| A-16 | Audio, file names or child data in logs                            | Logs carry only ids and error codes, never the message of a storage error                                                                                     | `tests/features/quran/recording-kept.test.js`, `tests/features/quran/recording-removal.test.js` | None                                                                                 |
| A-17 | A stored type that makes a browser run a page (`text/html`)        | Only `audio/...` types are saved. `X-Content-Type-Options: nosniff`                                                                                           | `tests/features/quran/audioRecording.test.js`, `tests/features/quran/recordings.test.js`        | None                                                                                 |
| A-18 | Too many requests                                                  | Uploads have their own per-account limit. Links and listening share the general limit                                                                         | `tests/shared/rate-limits.test.js`                                                              | Listening is not limited per account                                                 |
| A-19 | Someone listens without it being written down                      | The audit event is written before the audio is sent. If it fails, the answer is 500 and nothing is sent                                                       | `tests/features/quran/recordings.test.js`                                                       | None                                                                                 |
| A-20 | The AI service keeps a copy                                        | It decodes in a temporary folder that is removed (`services/ai/app/audio.py`)                                                                                 | Code reading only                                                                               | To be confirmed by the AI team (S-6)                                                 |

## Voice messages

A voice message between a teacher and a parent (`docs/contracts/teacher-messages.md`) uses this same
store, key and retention time. It is a field of `TeacherMessage` (`voice`), not an `AudioRecording`.
The hourly cleanup deletes its file on its date, for a child who is no longer active, and never takes
it for a lost file. The message stays, without its sound. With `AUDIO_RETENTION_DAYS=0` a voice
message is refused (503). It is played with the normal login, not with a link.

## Backups (NFR-BACKUP001)

The text of NFR-BACKUP001 is not in this repository. This section follows gate 12 in `docs/SECURITY-GATES.md` ("a backup can be restored") and must be checked against the requirement.

**What is backed up, and what is not:**

| Part                   | Backed up?                                                       | Why                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `AudioRecording`       | Yes, with the database (Atlas)                                   | It is an ordinary collection                                                                                                     |
| The encrypted files    | **No separate copy.** R2 keeps its own copies inside the service | A second copy would escape the deletions (consent withdrawn, expiry). Recordings are short-lived, and losing one loses no result |
| `AUDIO_ENCRYPTION_KEY` | **Yes, apart from the bucket and the database**                  | Without it every recording is lost. Kept with it, the encryption would protect nothing                                           |

**After a restore,** run the check below, then let the cleanup run (or restart the API). A restored database can bring back records of files that were deleted since the backup (counted as `missingFile`), and can reverse consent withdrawals made since the backup (S-22).

### Drill

Run with synthetic data only, never production, on a test database and a test bucket. It extends drill B in `docs/SECURITY-GATES.md`.

1. With storing on (`AUDIO_RETENTION_DAYS` above 0 and both secrets set), upload a few recordings with a test account.
2. Check, from `apps/api`: `node --env-file=.env scripts/check-recordings.js`. Every recording must be `readable`.
3. Back up and restore the database as in drill B.
4. Check again. The counts must match step 2.
5. Check with a **wrong** `AUDIO_ENCRYPTION_KEY`: every recording must be `unreadable`, and the script must exit with 1. This proves that the key really matters, and that it has to be backed up.
6. Write the date, who ran it and the counts in the sign-off table of `docs/SECURITY-GATES.md` (gate 12).

The script only reads, and prints counts, never names (`tests/features/quran/check-recordings.test.js`).

## Limitations

- **Not tried against a real R2 bucket** or in a real browser. `tests/shared/s3ObjectStore.test.js` has a part that runs against a test bucket when `TEST_S3_BUCKET` is set. iPhones and iPads may need the audio in parts (range requests), which `GET /recordings` does not support: the web app should download it first and then play it.
- **The key cannot be rotated** (S-19). A new key makes every older recording unreadable. Until rotation is built, change the key only by turning storing off and waiting until the old recordings expire.
- **Teacher listening is on when recordings are kept,** unless `TEACHER_RECORDING_ACCESS=off`. On, a teacher assigned to the child now can get a link from one of their session notes (`POST /teacher/notes/:noteId/recording-link`) to decide it (FR-QUR-006). It stays off: with nothing saved there is nothing to hear (`audio-retention.md`).
- **Size and checksum.** Each recording keeps its size (`bytes`) and the SHA-256 of the audio (`sha256`). On listening the audio is checked against it: a recording that does not match is not sent (404) and an error is logged.
- **The web app** does not use these routes yet.

## Open questions for the product manager

Questions 1 to 3 (how many days, who may listen, separate consent) were answered on 2026-12-17 (Mohammad and Qussai): only the recordings a teacher reviews are kept, for 14 days (Mohammad, 2026-12-19; it was 30), and the assigned teacher may listen; parents are told in the consent text. This replaces the answer of 2026-12-14 (nothing saved). Whether parents who agreed before must agree again is open (`audio-retention.md`). The next two now matter: storing is meant to be turned on.

4. **Cloudflare R2:** is it confirmed, in which jurisdiction (EU?), and who creates the bucket and the token?
5. **NFR-BACKUP001:** what does it require exactly (how often, how long backups are kept, how fast a restore must be)?
