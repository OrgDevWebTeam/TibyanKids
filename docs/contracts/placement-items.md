# Placement items contract (v1.1)

- Owners: Ismail (the items), Mousa (the API), Osama (the screens).
- Status: agreed with Ismail on 2026-12-22. The API and the screens are built.
- Code: `apps/api/src/features/placement/controllers/placementItemController.js`, `apps/api/src/features/placement/services/placementBank.js`,
  `apps/api/src/features/placement/services/placementItems.js`, `apps/api/src/features/placement/services/bankHealth.js`,
  `apps/api/src/features/placement/models/PlacementItem.js`, `apps/api/src/features/placement/models/PlacementBank.js`.

The content team writes, reviews, publishes and archives the questions of the placement test
(`docs/ai/placement-test-design.md`). The items are in the database. `packages/contracts/data/placement_items.json`
is the seed: release 1 of the bank. Nothing changes for children: the test, its answers and its
privacy rules are the same (`docs/contracts/child-dashboard.md`).

## What the bank holds

| `type`           | What it is                                                                            | `code`             |
| ---------------- | ------------------------------------------------------------------------------------- | ------------------ |
| `question`       | A question: Arabic `choice`, `listen_choice`, `read_word`, or a Quran circle `choice` | `AR-L-1`, `QC-E-1` |
| `passage`        | Ayat read aloud one after the other                                                   | `QP-FALAQ`         |
| `reading_prompt` | What the child is asked before each ayah. There is exactly one                        | `READING-PROMPT`   |

`body` is the item as `placement_items.json` writes it, without its `code`. The schemas of
`placementItems.js` check it. An ayah is only `{ surah, ayah }`. Its text is never saved with an item:
the API takes it from `reference_quran_text.json`.

## Versions and releases

- An item has versions (`version`, `rootId`, `previousVersion`), as content does. The `code` is the
  same in every version and is never given to another item, even an archived one.
- **A published version never changes.** To change it, `POST /placement-items/:id/versions` makes a
  draft from it. Only one version of an item is worked on at a time.
- **A release** is the list of published versions at one moment. Release 1 is the seed. Each publish
  and each archive of a published version makes the next release, in the same transaction.
- **A test is pinned to the release it started with** (`Assessment.placementBank`). Showing the
  item, marking the answer and drawing the next item all read that release. Editing, publishing or
  archiving never changes a test already open. A test from before the bank moved to the database
  has no `placementBank` and uses release 1.
- **Delete means archive.** Nothing is removed: a test may still be pinned to it.
- The API caches each release. A new test takes the latest release, read again after
  `CACHE_TTL_SECONDS`, or at once after a publish or an archive on the same API instance.
- **The order (v1.1).** A release lists its versions in the content admin's order
  (`PUT /placement-items/order`, the codes as on the Quran planet). In each step the test asks the
  first question the child may get in that order, and reads the first passage: every child gets the
  same questions. Codes the order does not name come after it. Saving an order that changes the bank
  makes the next release (`reason: "order"`).
- **The switch (v1.1).** A reviewer may turn a published version off (`inactive: true`), as
  Taxonomy's switch: it stays published but leaves the bank (`reason: "deactivate"`), and comes
  back in its place when turned on (`reason: "activate"`). It is refused with 409 and the bank's
  `problems` when a step would have too few questions. A new version of a turned-off code is
  published turned off.

## The seed

`npm run seed:placement` (in `apps/api`) puts `placement_items.json` in the database as release 1.
The API does the same when it starts, and when it finds no release. It does nothing once release 1
exists. Two API instances starting together make it once: everything is written in one
transaction, and release 1 can be made only once.

## The review

The statuses, the notes and the audit events are content's (`docs/contracts/content-review.md`).
They differ in these ways:

- **Every version needs a reviewer's approval in the app before it is published,** Arabic and Quran
  alike, because each item sets every new child's level (Ismail, 2026-12-22).
- **Nobody approves a version they wrote:** neither its author nor anyone who edited it.
- Approving needs no `publishDate`: publishing is done by hand, and children get it at once.
- No reviewer is chosen and no notification is sent in v1. Reviewers find what waits in the list
  (`status=in_review`).

### The religious reviewer (Gate 18)

Quran items need a reviewer, as Quran content does: any account with the `reviewer` role
(decision 1 of content-review.md). **Gap:** the religious reviewer O-04, a sheikh, has no account
yet. Until he is given a reviewer account (a follow-up), in-app approvals of Quran items are by the
team's other reviewers.

### The seed's approval, given outside the app

O-04 reviewed and approved every item of the seed, Quran and Arabic, by voice, after Ismail showed
them to him. The app records this as it happened, on release 1 and on each seeded version:

```json
"signOff": {
  "by": "O-04 (religious reviewer)",
  "method": "verbal, outside the app",
  "recordedBy": "Ismail",
  "date": "2026-12-22"
}
```

It is not an in-app review: a seeded version has no `approval`, no `reviewedBy` and no `createdBy`.
The screens show it as "Approved by O-04 (outside the app)". A new version of a seeded item has no
`signOff`: it is reviewed in the app.

## Routes

All under `/api/v1/placement-items`. Children, parents and teachers get 403.

| Route                      | Who                                     | Body                   | Answer                                           |
| -------------------------- | --------------------------------------- | ---------------------- | ------------------------------------------------ |
| `GET /`                    | content admin, reviewer, platform admin | none                   | `{ items }`, one row for each item               |
| `GET /health`              | same                                    | none                   | `{ release, problems, counts }`                  |
| `GET /ayat`                | same                                    | none                   | `{ ayat }`                                       |
| `GET /letters`             | same                                    | none                   | `{ recordings, letters }`                        |
| `GET /:id`                 | same                                    | none                   | `{ item }`                                       |
| `GET /:id/versions`        | same                                    | none                   | `{ versions }`, the newest first                 |
| `GET /:id/history?before=` | same                                    | none                   | `{ events, next }`, as content's history         |
| `GET /:id/preview`         | same                                    | none                   | `{ preview }`                                    |
| `GET /:id/problems`        | same                                    | none                   | `{ submit, publish, archive }`                   |
| `POST /`                   | content admin, platform admin           | `{ type, code, body }` | 201 `{ item }`, a draft                          |
| `PATCH /:id`               | content admin, platform admin           | `{ body }`             | `{ item }`. Only a `draft` or `rejected` version |
| `POST /:id/versions`       | content admin, platform admin           | none                   | 201 `{ item }`, a draft of the next version      |
| `PATCH /:id/submit-review` | content admin, platform admin           | none                   | `{ item }`. From `draft`, `rejected`             |
| `PATCH /:id/withdraw`      | content admin, platform admin           | none                   | `{ item }`. From `in_review`, `approved`         |
| `PATCH /:id/approve`       | reviewer, platform admin                | `{ note? }`            | `{ item }`. From `in_review`                     |
| `PATCH /:id/reject`        | reviewer, platform admin                | `{ notes: string[] }`  | `{ item }`. From `in_review`, `approved`         |
| `PATCH /:id/publish`       | content admin, platform admin, reviewer | none                   | `{ item }`. From `approved`                      |
| `DELETE /:id`              | content admin, platform admin           | none                   | `{ item }`, archived                             |
| `PUT /order`               | content admin, platform admin           | `{ codes: string[] }`  | `{ codes }`. v1.1                                |
| `PATCH /:id/active`        | reviewer, platform admin                | `{ active: boolean }`  | `{ item }` with `active`. Only published. v1.1   |

`GET /` takes `type`, `track`, `step`, `difficulty`, `ageBand`, `status` and `q` (part of the code).
Each row is the version being worked on, else the published one, with `published: { id, version }`
and `working: { id, version, status }` (or `null`), and `active`: whether children get the published
version (`null` with none). `status=archived` lists the items that have no published version and
none being worked on. The rows come in the content admin's order (v1.1).

### An item

```json
{
  "id": "6940a1…",
  "code": "QC-E-1",
  "type": "question",
  "version": 1,
  "status": "published",
  "track": "quran",
  "kind": "choice",
  "step": "quran_circle",
  "difficulty": "easy",
  "ageBands": ["6-8", "9-11", "12-14"],
  "ayat": [{ "surah": 114, "ayah": 2 }],
  "body": { "track": "quran", "kind": "choice", "ayah": { "surah": 114, "ayah": 2 }, "…": "…" },
  "rootId": "6940a1…",
  "previousVersion": null,
  "approval": null,
  "signOff": {
    "by": "O-04 (religious reviewer)",
    "method": "verbal, outside the app",
    "recordedBy": "Ismail",
    "date": "2026-12-22"
  },
  "rejection": null,
  "createdBy": null,
  "updatedBy": null,
  "publishedBy": null,
  "createdAt": "…",
  "updatedAt": "…",
  "submittedAt": null,
  "publishedAt": "…",
  "archivedAt": null
}
```

`approval` is `{ by: { id, name }, at, note }` once a reviewer approved it in the app. `rejection` is
`{ notes, by, at }`, for the content team only, as for content. `by` is `null` when the account no
longer exists, and for the seed.

### The ayat and the letters

`GET /ayat` lists the 25 reference ayat: `surah`, `ayah`, `surahName { ar, en }`, `text`, `words
[{ position, text }]`, and `usedBy [{ id, code, type, status }]`, the items being worked on or
published that use it. The text is there to choose from and to pick a right answer from its words.
It is never saved.

`GET /letters` lists the 28 letters of `arabic_items.json`: `code`, `letter`, `name { ar, en }`,
`hasAudio`. `recordings` is `false` where the API has no letter recordings (`LETTER_AUDIO_DIR`):
children there are given no listening question.

### The preview

`GET /:id/preview` answers `{ preview: [item] }`: the item exactly as the child's app gets it, with
its choices in the order written (a child gets them shuffled). A passage, and the reading prompt, are
one `read_ayah` item for each ayah. The reading prompt is shown with the first passage of the bank.

## The checks

**Every save** (`POST /`, `PATCH /:id`) and every submit checks the item on its own, as
`placement_items.json` was checked: the answer is one of the choices, the choice ids are different,
both languages are written, the age bands, the code. And:

- a Quran circle question uses one of the reference ayat, and a right answer that is a word is a
  word of that ayah, in the Uthmani script;
- a listening question plays a letter of `arabic_items.json` that has a recording;
- a word to read is one Arabic word;
- a passage's ayat follow each other and are prototype ayat;
- no ayah text, nor any other field the schema does not know.

A save that fails answers 400 with `errors: [{ field, message }]`, the field inside the body, such as
`body.choices.1.ar`. A submit that fails answers 409 with `problems`.

**Before publish and archive** the whole bank is checked as it would be after it. It is refused (409)
when any of these is found, and nothing changes:

| `code`             | When                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `approval_missing` | publishing a version no reviewer approved                                                                           |
| `item_invalid`     | an item is wrong on its own (`itemCode`, `field`)                                                                   |
| `duplicate_code`   | two items share a code, an item's code is one of a passage's ayat (`QP-FALAQ-1`)                                    |
| `shared_ayah`      | an ayah is in both a circle question and a passage (`codes`, `surah`, `ayah`)                                       |
| `reading_prompt`   | the bank has no reading prompt, or more than one                                                                    |
| `too_few`          | too few items for the test to run (`track`, `step`, `kind`, `difficulty`, `ageBand`, `need`, `have`), or no passage |

What the test needs, in every age band (6-8, 9-11, 12-14):

| Track  | Step         | Needs                                                   |
| ------ | ------------ | ------------------------------------------------------- |
| arabic | letters      | 2 `choice` questions, so it runs without the recordings |
| arabic | words        | 2                                                       |
| arabic | reading      | 2 `hard` words and 1 `spare`                            |
| quran  | quran_circle | 2 `easy` and 1 `hard`                                   |
| quran  | passage      | 1 passage, for every age band                           |

```json
{
  "status": "fail",
  "message": "Archiving it would break the placement test",
  "problems": [
    {
      "code": "too_few",
      "field": null,
      "track": "arabic",
      "step": "words",
      "ageBand": "6-8",
      "need": 2,
      "have": 1,
      "message": "Ages 6-8 need at least 2 arabic words item(s), and have 1"
    }
  ]
}
```

Show your own text for each `code`, and `message` for one you do not know.

`GET /health` answers the current release (`id`, `number`, `reason`, `createdAt`, `items`), its
`problems` (empty when the test can run), and `counts`, the number of versions in each status.

## Errors

| Status | When                                                                                                                                     |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | an item that fails its checks, a code that is not 1 to 40 of `A-Z`, `0-9`, `-`, or `READING-PROMPT` on another type                      |
| 403    | the wrong role, or approving a version you wrote                                                                                         |
| 404    | no such item                                                                                                                             |
| 409    | the status does not allow it, a code already used, a second version being worked on (`working`), or a bank that would break (`problems`) |

## The audit log

The events are content's, with `targetType: "PlacementItem"`: `content.created`, `content.updated`
(with the names of the body's changed fields, never their values), `content.version_created`,
`content.submitted`, `content.approved`, `content.rejected`, `content.published`,
`content.archived`. A refused publish or archive is written with `result: "failure"`. The notes are
never copied to it.

## The screens

In English and Arabic (right to left), on phones too. The id of an item travels in the link's state,
as on the Content editor.

| Page                                | Who           | What                                                                                             |
| ----------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ |
| `/{locale}/admin/placement`         | content admin | Every item, with the bank's health; filters by track, step, ages, status, code                   |
| `/{locale}/admin/placement/new`     | content admin | A new item of a kind. There is no new reading prompt: it is changed by a new version             |
| `/{locale}/admin/placement/edit`    | content admin | One version: change it, send it to review, take it back, publish, archive, or make a new version |
| `/{locale}/review/placement`        | reviewer      | The versions in review, the approved ones, or every item, with the bank's health                 |
| `/{locale}/review/placement/detail` | reviewer      | One version, read-only: approve, ask for changes, or publish an approved one                     |

Each item page shows the item as the child sees it (the child's own parts, choices in the order
written, nothing recorded), its history and its versions. Publish and archive show what would stop
them before they are confirmed. Approving is off for a version the reviewer wrote or edited; the
API refuses it too. A platform admin has no screen for the items in v1: the routes let them, the
screens are in the content and review areas.

## Decisions

1. **Any reviewer is the religious reviewer for now** (Ismail, 2026-12-22). O-04 having an account
   is a follow-up.
2. **The seed is release 1,** made by the script and by the API at start, once.
3. **The seed's approval was given outside the app** and is recorded as such, never as a reviewer
   account's approval.
4. **Every version is reviewed in the app,** Arabic too, and nobody approves what they wrote.
5. **A test keeps its release** from start to end.
6. **The content admin orders the test, and reviewers turn questions off** (Mousa, 2026-12-27, v1.1).
   The order replaced the random draw of each step's question and of the passage.
