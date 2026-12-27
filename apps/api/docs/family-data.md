# Family data: export and deletion (BE-13, SEC-015)

A parent can download all their family's data, delete one child, or delete their whole account.
All three use one list of where a child's data lives: `src/features/accounts/services/childData.js` (`CHILD_DATA`).

## Routes

| Route                            | Body                                    | Answers                                                           |
| -------------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| `GET /api/v1/families/me/export` | none                                    | `200` JSON file (`Content-Disposition: attachment`)               |
| `DELETE /api/v1/children/:id`    | `{ "confirmName": "<child's name>" }`   | `200`, `400` wrong name, `404`, `503` a file could not be removed |
| `DELETE /api/v1/families/me`     | `{ "password": "<parent's password>" }` | `200`, `400`, `403` wrong password, `503`                         |

All three: `authenticate`, `authorize("parent")`, `loadFamily`. The family always comes from the
server, never from the request. Wrong passwords on `DELETE /families/me` count toward the failed
login limit (`loginLimiter`).

## What the export holds

`account`, `family`, `children` (archived ones too), `data` (one key per model in `CHILD_DATA`) and
the parent's own `notifications` and `contentReports`. Never: password, PIN, verification, reset or QR code hashes, the encrypted PIN and QR code, the login token version, photo or recording
file names, or audio. Each export writes `family.data_exported` before the file is sent.

## What a deletion removes and keeps

| Removed                                                                    | Kept                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------- |
| The child's photo, recording and voice message files (first)               | `AuditEvent`: append-only, ids only, no names           |
| Every record in `CHILD_DATA` marked `delete`                               | `ConsentRecord`: proof of consent, until the PM decides |
| The child. For a family also: the parent's notifications, `Family`, `User` |                                                         |
|                                                                            | `ContentReport`, without the person and the text        |

Order: files first (they cannot be part of a transaction). If one cannot be removed, nothing else is
deleted (`503`), and the parent can try again. Then all records and the audit event (`child.deleted`
or `family.deleted`) in one transaction: if the audit write fails, nothing is deleted.

After a family is deleted, the old token gets `401`, because `authenticate` no longer finds the user.

## Rule for new models

A new model with a `childId` must be added to `CHILD_DATA`. `tests/features/accounts/family-data.test.js` fails
otherwise.

## Open for the PM

1. Keep or delete `ConsentRecord` when a child is deleted (decision 3)? Today: kept.
2. Is a JSON file enough for the export, or is a readable format (PDF) needed too?
