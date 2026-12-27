# Audio Recordings: Purpose, Retention and Deletion (SEC-006)

Date: 2026-12-17 (first written 2026-11-22)
Status: **decided by Mohammad on 2026-12-19: only the recordings a teacher reviews are kept, for 14 days** (30 days in the decision of 2026-12-17). Session videos are kept 14 days too. This replaces the decision of 2026-12-14 (nothing saved). The code follows the decision once the host sets `AUDIO_ENCRYPTION_KEY`: 14 days, and the reviewing teacher may listen. Without the key nothing is kept. How the storage works, its threat review and its backups are in `audio-storage.md`.

SEC-006: "Audio recitations shall have an explicit purpose, a retention class and a deletion pathway."

## Purpose

A child's recording of one ayah is analysed to give the child preliminary feedback on their recitation (FR-QUR-003 and FR-QUR-004). A recording of an Arabic word or sentence is analysed the same way (FR-ARB-002); it is kept only when a teacher reviews it: the third try without a right reading.

When storing is turned on, a recording is kept only so that the child's teacher can review it (FR-QUR-006): one the AI was not sure about (`uncertain_ayah`), or the last wrong try after the retry limit (`retry_limit`). A correct try is never kept, and the other tries are deleted when the session's notes are made. It is used for nothing else: not to train a model, not to profile the child, and not for advertising (SEC-009).

## What happens to a recording

| Step                                         | Where                             | What happens                                                                                                                                                                              |
| -------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The parent's app uploads it               | API (`audioUpload.js`)            | Allowed only for an active child with active consent. At most 5 MB, one file. Held in memory, never written to disk as it is.                                                             |
| 2. The API sends it to the AI service        | API to AI service (`aiClient.js`) | Sent with an attempt id, the surah, the ayah and the level. No name, date of birth, child id or family id.                                                                                |
| 3. The AI service decodes it                 | AI service (`app/audio.py`)       | Written to a temporary folder so that `ffmpeg` can read it. The folder is removed as soon as decoding ends.                                                                               |
| 4. The AI service analyses it                | AI service (`app/pipeline.py`)    | Held in memory. The log entry has the attempt id, surah, ayah, level and timings only. It never has audio or a child id.                                                                  |
| 5. The API saves the result                  | API (`QuranAttempt`)              | Only the result: findings, model name and version, decision, quality and timing. `QuranAttempt` has no audio field.                                                                       |
| 6. Only when storing is on: the API keeps it | API (`childRecordings.js`)        | Only an `uncertain` or `error` try. Encrypted (AES-256-GCM), stored under a random name in a private bucket or folder. `AudioRecording` keeps the owner, the attempt and the delete date. |
| 7. The session ends                          | API (`sessionNotes.js`)           | Its notes are made, then every kept try that did not become an `uncertain_ayah` or `retry_limit` note is deleted (`dropUnreviewedRecordings`).                                            |

## Retention class

It depends on `AUDIO_RETENTION_DAYS`:

| Setting  | Class                                    | Meaning                                                                                                                        |
| -------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `0`      | **Not retained**                         | Steps 1 to 5 only. The recording exists only for the length of the request.                                                    |
| 1 to 365 | **Retained for a fixed time, encrypted** | Kept until `expiresAt`, set when it is saved and never extended. A later change of the setting applies to new recordings only. |

The decision is `14` (OD-04, Mohammad, 2026-12-19; it was 30): class **Retained for a fixed time, encrypted**, for the recordings a teacher reviews only. Every other recording is **Not retained**.

## Deletion pathway

| When                                       | What deletes it                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| The try did not become a review            | When the session's notes are made (`sessionNotes.js`, every 5 minutes)                       |
| A kept try is a day old with no review     | The hourly cleanup: a try outside a session, or a session whose clean-up failed              |
| The delete date has passed                 | The cleanup, which runs when the API starts and then every hour (`recordingRemoval.js`)      |
| Consent is withdrawn                       | The consent route, at once. Existing listening links stop working                            |
| The child is archived                      | The archive route, at once                                                                   |
| A deletion failed                          | The next cleanup tries again                                                                 |
| A file was left without a record           | The cleanup, once the file is older than the retention time                                  |
| Storing is turned off (days back to `0`)   | Nothing new is stored. Recordings already stored are still deleted on their own dates        |
| The child or the family is deleted (BE-13) | The delete routes, first, before any record. If a file cannot be removed, nothing is deleted |

The file is deleted before its record, so a failure never leaves a file that nothing points to. **Results** (`QuranAttempt`) are not deleted with the recording: they belong to the child's learning record and are deleted with the child (BE-13).

## What must stay true

1. Only a try a teacher reviews is kept; a correct try never is. With the days at `0`, the API keeps no recording: uploads stay in memory and `QuranAttempt` gets no audio field.
2. A stored recording is always encrypted before it is written, under a name the API made, and its key is kept apart from the files and the database.
3. The child's parent can listen, through a short-lived link, and every listening is audited. The teacher who reviews the child (any teacher of the subject while the child has none, without the child's name, `docs/contracts/teacher-reviews.md`) can listen too only when `TEACHER_RECORDING_ACCESS=on` (the default when recordings are kept), from one of their session notes, audited with the reason `recitation recording, teacher review`. The parent plays it on the Quran progress page (2026-12-25), the teacher on the review page.
4. The AI service removes its temporary file when decoding ends, including when decoding fails or times out.
5. No log, error report or analytics event contains audio, a file name, or a child or family id next to an attempt.
6. The AI service is reachable only from the API (finding S-13 in `security-review.md`).

## Decided

1. How many days is a recording kept (OD-04)? **14 days, and only the recordings a teacher reviews** (Mohammad, 2026-12-19; 30 days before). It replaces "none" (Mohammad, 2026-12-14). Parents are told in the consent text and the privacy policy.
2. How does a teacher decide an ayah the AI was not sure about? **By listening to the kept recording.** One the browser cannot play goes back to the family through Cannot assess ("The recording can't be played").

## Open decisions

1. Parents who agreed before 2026-12-17 agreed to text that did not say recordings are kept. Does the consent's `policyVersion` move to `v2`, and must they agree again before storing is turned on? There is no flow for asking again yet.
2. May a parent's voice be kept (voice messages)? It uses the same setting. A teacher's voice comment on a recording was decided on 2026-12-25: it is kept, encrypted, for the same 14 days and deleted the same ways.
3. Does the AI team confirm that the AI service keeps no copy of a recording (for example in a cache, a crash dump or a request log)?

## BE-15 close-out (2026-12-07)

| Done when                                 | Proof                                                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Stored encrypted                          | `audioCipher.js` (AES-256-GCM); `tests/shared/audioCipher.test.js`, `tests/shared/audioStorage.test.js`                                        |
| Removed when they expire                  | The hourly cleanup, started in `server.js`; `tests/features/quran/recording-removal.test.js`                                                   |
| Deleted on withdrawal                     | `consentController`; `tests/features/quran/recording-removal.test.js`                                                                          |
| Deleted with the child or the family      | BE-13; `tests/features/accounts/family-data.test.js`                                                                                           |
| No public storage (gate 13, code side)    | Random names, a private git-ignored folder, nothing served statically, 5-minute signed links; `tests/features/quran/recordings.test.js`        |
| Recordings can be checked after a restore | `scripts/check-recordings.js`: counts only, changes nothing, nothing unlocks with another key; `tests/features/quran/check-recordings.test.js` |

Test run on 2026-12-07 (the six files above): 58 tests, 58 passed, 0 failed.

`scripts/check-recordings.js` was not run against a real database: storing is off everywhere
(`AUDIO_RETENTION_DAYS` is `0`), so there is nothing to check. It is run in backup drill B
(`docs/SECURITY-GATES.md`) once storing is on somewhere.

S-18 was decided on 2026-12-14: nothing is saved. Open only if that ever changes: S-20 (the bucket settings,
gate 13), S-19 (key rotation) and S-23 (a real bucket and iOS playback). `AUDIO_RETENTION_DAYS`
stays at `0` wherever real families are.
