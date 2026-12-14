# Audio Recordings: Purpose, Retention and Deletion (SEC-006)

Date: 2026-12-07 (first written 2026-11-22)
Status: **decided by the PM (Mohammad) on 2026-12-14: children's recordings are not saved.** `AUDIO_RETENTION_DAYS` stays at `0` everywhere. The code can store recordings, but that part stays off. How the storage works, its threat review and its backups are in `audio-storage.md`.

SEC-006: "Audio recitations shall have an explicit purpose, a retention class and a deletion pathway."

## Purpose

A child's recording of one ayah is analysed to give the child preliminary feedback on their recitation (FR-QUR-003 and FR-QUR-004).

When storing is turned on, the recording is also kept so that the child's parent can listen to it again, and later a teacher can review it (FR-QUR-005, FR-QUR-006). It is used for nothing else: not to train a model, not to profile the child, and not for advertising (SEC-009).

## What happens to a recording

| Step                                         | Where                             | What happens                                                                                                                                             |
| -------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The parent's app uploads it               | API (`audioUpload.js`)            | Allowed only for an active child with active consent. At most 5 MB, one file. Held in memory, never written to disk as it is.                            |
| 2. The API sends it to the AI service        | API to AI service (`aiClient.js`) | Sent with an attempt id, the surah, the ayah and the level. No name, date of birth, child id or family id.                                               |
| 3. The AI service decodes it                 | AI service (`app/audio.py`)       | Written to a temporary folder so that `ffmpeg` can read it. The folder is removed as soon as decoding ends.                                              |
| 4. The AI service analyses it                | AI service (`app/pipeline.py`)    | Held in memory. The log entry has the attempt id, surah, ayah, level and timings only. It never has audio or a child id.                                 |
| 5. The API saves the result                  | API (`QuranAttempt`)              | Only the result: findings, model name and version, decision, quality and timing. `QuranAttempt` has no audio field.                                      |
| 6. Only when storing is on: the API keeps it | API (`childRecordings.js`)        | Encrypted (AES-256-GCM) and stored in a private bucket or folder under a random name. `AudioRecording` keeps the owner, the attempt and the delete date. |

## Retention class

It depends on `AUDIO_RETENTION_DAYS`:

| Setting           | Class                                    | Meaning                                                                                                                        |
| ----------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `0` (the default) | **Not retained**                         | Steps 1 to 5 only. The recording exists only for the length of the request.                                                    |
| 1 to 365          | **Retained for a fixed time, encrypted** | Kept until `expiresAt`, set when it is saved and never extended. A later change of the setting applies to new recordings only. |

The decision is `0` (OD-04, the PM, 2026-12-14): class **Not retained**, in every environment that holds real family data.

## Deletion pathway

| When                                       | What deletes it                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| The delete date has passed                 | The cleanup, which runs when the API starts and then every hour (`recordingRemoval.js`)      |
| Consent is withdrawn                       | The consent route, at once. Existing listening links stop working                            |
| The child is archived                      | The archive route, at once                                                                   |
| A deletion failed                          | The next cleanup tries again                                                                 |
| A file was left without a record           | The cleanup, once the file is older than the retention time                                  |
| Storing is turned off (days back to `0`)   | Nothing new is stored. Recordings already stored are still deleted on their own dates        |
| The child or the family is deleted (BE-13) | The delete routes, first, before any record. If a file cannot be removed, nothing is deleted |

The file is deleted before its record, so a failure never leaves a file that nothing points to. **Results** (`QuranAttempt`) are not deleted with the recording: they belong to the child's learning record and are deleted with the child (BE-13).

## What must stay true

1. With the days at `0`, the API keeps no recording: uploads stay in memory and `QuranAttempt` gets no audio field.
2. A stored recording is always encrypted before it is written, under a name the API made, and its key is kept apart from the files and the database.
3. The child's parent can listen, through a short-lived link, and every listening is audited. An assigned teacher can listen too only when `TEACHER_RECORDING_ACCESS=on` (off by default), from one of their session notes, audited with the reason `recitation recording, teacher review`. Neither applies while recordings are not saved.
4. The AI service removes its temporary file when decoding ends, including when decoding fails or times out.
5. No log, error report or analytics event contains audio, a file name, or a child or family id next to an attempt.
6. The AI service is reachable only from the API (finding S-13 in `security-review.md`).

## Decided

1. How many days is a recording kept (OD-04)? **None: children's recordings are not saved** (Mohammad, 2026-12-14). So nobody can listen later, and storing needs no consent of its own.

## Open decisions

1. How does a teacher decide an ayah the AI was not sure about, with no recording to hear (FR-QUR-006)? Proposed: the child recites it again in the next lesson.
2. May the voice of a parent or a teacher be kept (voice messages and comments)? It uses the same setting today, so it is off too.
3. The consent text in the web app still says that recordings are collected, that a teacher may listen, and that live sessions are recorded. It must match the decision.
4. Does the AI team confirm that the AI service keeps no copy of a recording (for example in a cache, a crash dump or a request log)?

## BE-15 close-out (2026-12-07)

| Done when                                 | Proof                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Stored encrypted                          | `audioCipher.js` (AES-256-GCM); `tests/utils/audioCipher.test.js`, `tests/utils/audioStorage.test.js`                                |
| Removed when they expire                  | The hourly cleanup, started in `server.js`; `tests/quran/recording-removal.test.js`                                                  |
| Deleted on withdrawal                     | `consentController`; `tests/quran/recording-removal.test.js`                                                                         |
| Deleted with the child or the family      | BE-13; `tests/api/family-data.test.js`                                                                                               |
| No public storage (gate 13, code side)    | Random names, a private git-ignored folder, nothing served statically, 5-minute signed links; `tests/api/recordings.test.js`         |
| Recordings can be checked after a restore | `scripts/check-recordings.js`: counts only, changes nothing, nothing unlocks with another key; `tests/data/check-recordings.test.js` |

Test run on 2026-12-07 (the six files above): 58 tests, 58 passed, 0 failed.

`scripts/check-recordings.js` was not run against a real database: storing is off everywhere
(`AUDIO_RETENTION_DAYS` is `0`), so there is nothing to check. It is run in backup drill B
(`docs/SECURITY-GATES.md`) once storing is on somewhere.

S-18 was decided on 2026-12-14: nothing is saved. Open only if that ever changes: S-20 (the bucket settings,
gate 13), S-19 (key rotation) and S-23 (a real bucket and iOS playback). `AUDIO_RETENTION_DAYS`
stays at `0` wherever real families are.
