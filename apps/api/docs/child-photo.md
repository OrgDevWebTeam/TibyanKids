# Child profile picture

A parent can give each of their children one profile picture, see it and delete it.

A child's photo is sensitive personal data, so it follows the same family and consent rules as the rest of the child's data.

A teacher's picture is prepared and stored in the same way, in the same place (`src/shared/storage/profilePhotos.js`). Its routes are in `docs/contracts/teacher-profile.md`.

## Routes

All routes need a signed-in parent. The child must belong to the parent's family.

| Route                               | What it does                      | Success | Needs consent |
| ----------------------------------- | --------------------------------- | ------- | ------------- |
| `PUT /api/v1/children/:id/photo`    | Saves or replaces the picture     | `200`   | Yes           |
| `GET /api/v1/children/:id/photo`    | Sends the picture as `image/webp` | `200`   | Active child  |
| `DELETE /api/v1/children/:id/photo` | Deletes the picture               | `204`   | No            |

`PUT` takes a multipart form with exactly one file, in a field called `photo`, and no text fields. `DELETE` answers `204` when there is no picture too.

`GET` needs the token, so a plain `<img src>` does not work. The web app has to fetch the picture and show it from the answer.

| Status | When                                                                       |
| ------ | -------------------------------------------------------------------------- |
| `400`  | No file, a wrong field name, two files, or not a JPEG, PNG or WebP picture |
| `403`  | Upload for a child without active consent                                  |
| `404`  | Another family's child, a missing or archived child, or no picture to show |
| `413`  | The file is over 8 MB, or the processed picture is over 500 KB             |
| `429`  | Too many requests (see `caching-and-rate-limits.md`)                       |

## How an upload works

1. `photoUpload` reads the file into memory. The original is never written to disk.
2. The controller checks the family and the consent.
3. `processPhoto` reads the content of the file (not its name), turns it upright, crops it to a 512 by 512 square and makes a new WebP. The new file carries no metadata, so a location stored by the phone is removed.
4. The picture is saved under a random name.
5. The name is stored in `Child.photoKey`, and the previous file is deleted.

## Storage

- `PHOTO_STORE=local` (the default) keeps the files in the folder set by `UPLOAD_DIR` (default `uploads`, so `apps/api/uploads` in development).
- `PHOTO_STORE=s3` keeps them in a private bucket, such as Cloudflare R2 (`PHOTO_S3_BUCKET`, `PHOTO_S3_REGION`, and `PHOTO_S3_ENDPOINT` for a provider other than AWS). **Production refuses to start with anything else**: a server's own folder is lost when it is redeployed.
- With `PHOTO_ENCRYPTION_KEY`, required for the bucket, every new picture is encrypted with AES-256-GCM before it is stored, in the same way as recordings. An encrypted file is called `<uuid>.bin`; plain files from before the key (`<uuid>.webp`) can still be read.
- The bucket must not be the recordings bucket (checked at startup): the recordings cleanup deletes every file there that has no recording.
- The bucket must not be public. The API reads the picture and sends it after checking the family, as before.
- The database stores only the file name. The field is `select: false`, so it is not part of the API's answers, and clients cannot set it.
- The folder is listed in `apps/api/.gitignore` and `.dockerignore`. A different `UPLOAD_DIR` inside the repository must be added to both. **Photos must never be committed: the repository is public.**
- The folder must never be served directly (for example with `express.static`).
- Only `src/shared/storage/photoStorage.js` touches the files, and it accepts only names it made itself.

## When a picture is deleted

| Event                     | Result                                        |
| ------------------------- | --------------------------------------------- |
| A new picture is uploaded | The old file is deleted                       |
| The parent deletes it     | The file is deleted and `photoKey` is cleared |
| Consent is withdrawn      | The same, after the withdrawal is saved       |
| The child is archived     | The same, after the child is saved            |

If deleting fails after a withdrawal or an archive, the action still succeeds and the failure is logged with the child id. A picture is shown only for an active child.

## Limitations

- **Not tried against a real bucket.** The store is the one recordings use, tested with a fake S3. Someone still has to create the bucket and its access keys.
- **Pictures in a local folder are not moved** to the bucket when the setting changes: parents upload them again.
- **The container may not be able to write the folder.** The API runs as the `node` user in Docker. Uploading in a container has not been tested.
- **Backups** of the database do not include the pictures.
- **Left-over files are not cleaned up.** If deleting fails, a file can stay on disk. After a withdrawal, `DELETE` can try again. After an archive, or when an old picture could not be removed during a replacement, it has to be removed by hand.
- **No audit event** is written when a picture is uploaded, viewed or deleted. Access to another family's child is logged as `access.denied`.
- **No content check.** Nothing verifies who or what is in the picture.
- **Account or data deletion** (SEC-015) is not built. It must include these files.
- **The web app** does not use these routes yet.

## Open questions for the product manager

1. Does a photo need its own permission, separate from the general consent?
2. The web design mentions an "approved" photo. Who approves it, and what happens before that?
3. Which bucket and region will hold the pictures? Built for any S3 bucket; the recordings use the same provider.
4. Should viewing a child's picture be written to the audit log?

## Tests

`tests/features/children/child-photo.test.js`, `tests/shared/photoUpload.test.js`, `tests/shared/processPhoto.test.js`, `tests/shared/photoStorage.test.js`.
