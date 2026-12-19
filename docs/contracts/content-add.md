# Add content contract: missions, planet lessons and stories (v1.2)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed on 2026-12-19, waiting for Qussai. v1.1 (2026-12-19) adds Faith and Manners.
  v1.2 (2026-12-19) adds stories, steps 1 and 3.
- Design: tibyan v2, "content admin" · 16 · Add content (`/admin/content/new`): Choose type and Mission.
- The type list has the six types of the Content page: Task, Faith, Manners, Story, Quran and
  Arabic (Mohammad). Task is the mission this page saves as `type: "task"`.
- Code: `apps/api/src/Models/Content.js`, `apps/api/src/validations/contentValidation.js`,
  `apps/api/src/content/contentProblems.js`, `apps/api/src/tasks/missionSchedule.js`,
  `apps/api/src/content/planetLessons.js`, `apps/api/src/content/planetVideos.js`,
  `apps/api/src/controllers/planetVideoController.js`.

Adds to the content editor contract (`content-editor.md`). `POST /api/v1/content` and
`PATCH /api/v1/content/:id` accept the new fields, and the content team gets them back.

```json
{
  "type": "task",
  "title": "Say Bismillah before you eat",
  "taskText": "Say Bismillah out loud before every meal.",
  "arabic": {
    "title": "قل بسم الله قبل أن تأكل",
    "taskText": "قل بسم الله بصوت واضح قبل كل وجبة."
  },
  "ageBand": "6-8",
  "language": "en",
  "domain": "faith",
  "pillars": ["faith", "character"],
  "daily": true,
  "taskDate": "2026-12-22"
}
```

| Field              | Rules                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------- |
| `arabic.title`     | Up to 200 characters. `title` stays the English side, so the list and search still work |
| `arabic.taskText`  | Up to 500 characters. `taskText` stays the English side                                 |
| `daily`            | `true`: every day from `taskDate`. `false` (the default): only on `taskDate`            |
| `level`            | No longer required for a mission (`type: "task"`); still required for everything else   |
| `estimatedMinutes` | The same as `level`                                                                     |

`arabic` and its parts are optional while a mission is a draft; `null` empties a part. A new version
copies `arabic` and `daily`. Parents, teachers and children do not get `daily` or `arabic.taskText`,
as with `taskText` and `taskDate`.

## Sending a mission to review

`PATCH /content/:id/submit-review` answers `409` with every problem at once (Ola's "Fix 3 things"):

| `code`                     | `field`           |
| -------------------------- | ----------------- |
| `task_text_missing`        | `taskText`        |
| `arabic_title_missing`     | `arabic.title`    |
| `arabic_task_text_missing` | `arabic.taskText` |
| `task_date_missing`        | `taskDate`        |

A mission no longer needs a competency id: its competencies are its `pillars` (the design's chips
Arabic, Quran, Faith and Manners). Other content still needs one.

## Decisions (Mousa, 2026-12-19)

1. **A mission has no level and no time,** because Ola's form asks for neither. The task picker reads
   a mission with no level as fitting every level, and one with no time as fitting every age band.
   The Content list shows "—" for its level.
2. **The task picker follows the dates.** A daily mission is given from its start date, a one-day
   mission only on its day, and a task with no date whenever it is chosen, as before. The day is the
   family's day (`FAMILY_TIME_ZONE`). This also applies to the weekly recommendation.
3. **The planet is `domain`,** and it is always one of the `pillars` (`content-editor.md`, decision 2).

## Planet lessons: Faith and Manners (v1.1)

Design: Add content · Planet content (Faith 568-197656, Manners 568-198080). A planet lesson is a
`type: "lesson"` with `domain: "faith"` and a `faith` card, or `domain: "character"` and a
`manners` card. The card is what tells it apart from older lessons.

```json
{
  "type": "lesson",
  "title": "Saying Bismillah",
  "arabic": { "title": "قول بسم الله" },
  "ageBand": "6-8",
  "level": "beginner",
  "language": "en",
  "domain": "faith",
  "pillars": ["faith"],
  "faith": {
    "source": "hadith",
    "reference": "Sahih al-Bukhari 5376",
    "learns": { "en": "We say Bismillah before we eat.", "ar": "نقول بسم الله قبل أن نأكل." }
  },
  "material": { "format": "faith", "title": { "en": "…", "ar": "…" }, "questions": ["…"] }
}
```

| Field                                     | Rules                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `faith.source`                            | `quran` or `hadith`                                                              |
| `faith.reference`                         | Up to 200 characters                                                             |
| `faith.learns`                            | `{ en, ar }`, each up to 500 characters                                          |
| `manners.place`                           | `home`, `school` or `friends`                                                    |
| `manners.situation`, `manners.goodManner` | `{ en, ar }`, each up to 500 characters                                          |
| `material`                                | The questions, as before (`faith` or `character` format). `null` leaves them out |
| `estimatedMinutes`                        | Not needed for a planet lesson                                                   |
| `video`                                   | Read only. Set by `PUT /content/:id/video`                                       |

**Sending to review** also lists `arabic_title_missing`, `faith_source_missing`,
`faith_reference_missing`, `faith_learns_missing`, `manners_place_missing`,
`manners_situation_missing`, `manners_good_manner_missing` and `video_not_ready`. A planet
lesson needs no competency id; its planet is its mapping, as for a mission. That also lets a mission
be published, which v1.0 still stopped.

### The video: `PUT /api/v1/content/:id/video`

- Staff only, for a draft or rejected planet lesson. `multipart/form-data` with `file` and an optional
  `durationSeconds` (the length the browser read).
- Up to 200 MB (413 above). The kind is read from the file's first bytes: MP4, MOV and WebM are kept
  as they are and answer 200 with `video.status: "ready"`.
- AVI and MKV answer 202 with `"processing"`. ffmpeg turns them into MP4 in the background, one at a
  time, then the status becomes `"ready"`, or `"failed"` to upload again. A server with no
  `FFMPEG_PATH` refuses them (415). A restart marks unfinished ones `"failed"`.
- Anything else answers 415. The file is written to a temporary file as it arrives, never held in
  memory, and the temporary file is always removed.
- `GET /api/v1/content/:id/media` plays the lesson's video once it is ready, and answers byte
  ranges (206), so a player can start at once and skip ahead.

## Stories, steps 1 and 3 (v1.2)

Ola's Story form has five steps: Story, Challenge, Mission, Outcomes, Preview (frames 576-235676
and 576-235879). Steps 1 and 3 are drawn and built. Until the other three are drawn, a story is only
kept as a draft: "Send to review" stays off, as in her frames.

**Step 1 · Story** saves the story itself (`POST`/`PATCH /api/v1/content`):

| Field                       | Value                                                              |
| --------------------------- | ------------------------------------------------------------------ |
| `type`                      | `"story"`                                                          |
| `title`, `arabic.title`     | the story title in English and Arabic                              |
| `domain`, `pillars`         | `"future_skills"`: every story is on the Story planet              |
| `ageBand`                   | the story mission's age band, so the two always match              |
| `level`, `estimatedMinutes` | **not required for a story any more**: Ola's form asks for neither |

The optional story video uses the same `PUT /api/v1/content/:id/video` as Faith and Manners, now
also for a story. A ready video counts as the story's video (the `video_missing` check).

**Step 3 · Mission** saves two missions and links them with the existing package,
`PUT /api/v1/stories/:id/task`:

- **The story mission**: a task (`type: "task"`) on `future_skills` plus the competencies chosen,
  with `daily: false` and `taskDate: null`. The child gets it when they finish the story, as the
  package already does. It is the package's `taskId`.
- **The second mission** (optional): a task on the planet and day the author chose, like any dated
  mission. **New:** the package's `secondTaskId` (an id or `null`) links it to the story. Turning it
  off sends `null` and archives that task (`DELETE /api/v1/content/:id`). The second mission must be
  another task. `GET /stories/:id/task` returns `secondTaskId` too.

Saving the package still replaces the whole package, so outcomes, vocabulary and the challenge stay
empty until steps 2 and 4 exist.

## Open questions

1. **Qussai: one item in two languages.** `language` stays required and the screens send `"en"`. Should a
   two-language item get its own value, such as `"both"`?
2. **Ola: missions with a time of day.** The story's mission says "Opens at 6:00 in the child's time
   zone"; the plain mission does not. Until then a mission opens at the start of the family's day.
3. **Children's screens:** they still show only the English side. Showing the Arabic side in the
   child's app language is a later step.
4. **Children's planets:** the Faith and Manners planets still list only lessons with questions, and
   show neither the video nor the Faith or Manners card. That is a later step for the children's
   screens.
5. **Ola: Faith sources.** The design shows only "Hadith". The list is Quran and Hadith until Ola
   says otherwise.
6. **Ola: Story steps 2, 4 and 5.** Challenge, Outcomes and Preview are not drawn. The package's
   challenge is in one language with no correct answer, and it has a vocabulary list that no step
   shows yet.
7. **Ola: a story with no video.** Step 1 has no story text and the video is optional, but the Story
   planet only lists stories with a video. What does the child see without one?
8. **Qussai: the story mission is a task with no date.** A task with no date can still be picked
   as a daily task (as before). Should a package's mission be kept out of the daily picker?
