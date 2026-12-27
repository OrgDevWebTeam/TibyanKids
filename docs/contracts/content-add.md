# Add content contract: tasks, planet lessons and stories (v1.5)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed on 2026-12-19, waiting for Qussai. v1.1 (2026-12-19) adds Faith and Manners.
  v1.2 (2026-12-19) adds stories, steps 1 and 3. v1.3 (2026-12-21, Mohammad) changes tasks: chosen
  days in place of a daily switch, starter tasks, several age bands and related content. v1.4
  (2026-12-21, Mohammad) adds questions inside the video, two to four choices, the task after a
  Faith or Manners lesson, and editing until the content is published. v1.5 (2026-12-21, Mohammad)
  says "task" everywhere instead of "mission", and the author chooses a task's planet.
- The author writes one language and the translator the other: `content-translation.md`.
- Design: tibyan v2, "content admin" · 16 · Add content (`/admin/content/new`): Choose type and Task.
- The type list has the four types of the Content page: Task, Faith, Manners and Story (Mohammad,
  2026-12-21). The Quran plans and the Arabic items open from Planets Content.
- Code: `apps/api/src/features/content/models/Content.js`, `apps/api/src/features/content/validation/contentValidation.js`,
  `apps/api/src/features/content/services/contentProblems.js`, `apps/api/src/features/tasks/services/missionSchedule.js`,
  `apps/api/src/features/content/services/planetLessons.js`, `apps/api/src/features/content/services/planetVideos.js`,
  `apps/api/src/features/content/controllers/planetVideoController.js`.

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
  "ageBands": ["6-8", "9-11"],
  "language": "en",
  "domain": "faith",
  "pillars": ["faith", "character"],
  "starter": false,
  "taskDates": ["2026-12-22", "2026-12-24"],
  "link": { "kind": "content", "contentRoot": "6b2967afefc66ffae95644c0" }
}
```

| Field              | Rules                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `arabic.title`     | Up to 200 characters. `title` stays the English side, so the list and search still work                        |
| `arabic.taskText`  | Up to 500 characters. `taskText` stays the English side                                                        |
| `ageBands`         | One or more age bands, for a task only. `ageBand` is the first of them                                         |
| `taskDates`        | Up to 60 days, `YYYY-MM-DD`. Kept in order, each once                                                          |
| `starter`          | `true`: once for each child added after it was published. It has no day                                        |
| `link`             | What completes the task, or `null`: the parent confirms it (below)                                             |
| `daily`            | Not used by the form any more. Older daily tasks keep working until they are edited                            |
| `level`            | The level whose children get the task, or `null` (or left out) for every level. Required for a lesson          |
| `domain`           | The planet, or `null` for a task on no planet: a family task ("Brush your teeth"). `pillars` may then be empty |
| `estimatedMinutes` | Not required for a task                                                                                        |

`arabic` and its parts are optional while a task is a draft; `null` empties a part. A new version
copies all of them. Parents, teachers and children do not get them from the content routes; they read
the task's words in `GET /children/:id/tasks`.

### When a task appears

On each of its days, by the day in the **family's own time zone**, a task is given once to every child
of its age bands and its level. A task linked to a lesson or story goes by that content's level. It is in Today's tasks, the child's and the parent's, until that day ends. A starter task is
given once. Nothing is given before the task is published.

### Family tasks are suggestions for parents

A task on no planet (`domain: null`, no `link`) is a suggestion for the **parent** to do that day
(Mohammad, 2026-12-25). Tasks and family tasks are two types in Add content: the Family task form has no
planet, no competencies and no "How it is completed". It comes with their tasks with `forParent: true`, until
the family's day ends; the pages show it under a heading of its own and count only the child's tasks. The child does not see it, so it gives no meal, XP or evidence and does not count for the
streak. The parent marks it done with `POST /children/:id/tasks/:assignmentId/done` (no body): 200 with
`duplicate`, 409 when its day is over or the task is not a suggestion. `observe` answers 409 for it. Family
tasks given before this change stay as they were.

### What completes a task

| `link`                                          | Done when                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `null`                                          | the parent answers "How did it go?" in Tasks, or marks a family task done |
| `{ "kind": "quran" }` or `{ "kind": "arabic" }` | the child finishes that day's Quran or Arabic lesson                      |
| `{ "kind": "content", "contentRoot": "…" }`     | the child finishes that lesson or story                                   |

- The content must be published and playable on its planet: a lesson with questions, or a story with a
  video. Anything else is refused with `400`.
- A linked task is not given to a child who cannot open the content (age or level) or finished it.
- Nobody marks a linked task: `observe` answers `409`.

## Sending a task to review

`PATCH /content/:id/submit-review` answers `409` with every problem at once (Ola's "Fix 3 things"):

| `code`                     | `field`           |
| -------------------------- | ----------------- |
| `task_text_missing`        | `taskText`        |
| `arabic_title_missing`     | `arabic.title`    |
| `arabic_task_text_missing` | `arabic.taskText` |
| `task_date_missing`        | `taskDates`       |

A task no longer needs a competency id: its competencies are its `pillars` (the design's chips
Arabic, Quran, Faith and Manners). Other content still needs one.

## Decisions (Mousa, 2026-12-19)

1. **A task has no level and no time,** because Ola's form asks for neither. The task picker reads
   a task with no level as fitting every level, and one with no time as fitting every age band.
   The Content list shows "—" for its level.
2. **A task with days is given only on them** (v1.3), never after a lesson or as the weekly
   recommendation. A task with no date is still chosen after a lesson, as before.
3. **The author chooses the planet** (v1.5): `domain` is Arabic, Quran, Faith or Manners
   (`character`), and also for a draft. A task with related content is on that content's planet. The
   planet is always one of the `pillars`.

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
lesson needs no competency id; its planet is its mapping, as for a task. That also lets a task
be published, which v1.0 still stopped.

### Questions in the video, and the task after the lesson

- A question has 2 to 4 choices in the form (the API still takes up to 6, for older lessons).
- `material.questions[].at` (optional) is the second of the video where it stops for that question:
  a number from 0 to 86400. Without it the question comes after the video. The child's video goes on
  after the right answer; a wrong answer is tried again, as in every planet lesson. A moment past the
  end of the video is asked at its end.
- `mission` (optional, `null` for none) is `{ "title": { "en", "ar" }, "task": { "en", "ar" } }`:
  what the child does at home once the lesson is finished. It is only for a lesson with a Faith or
  Manners card, and both texts are needed in both languages before review (`mission_missing`). The
  child gets it once, from `POST /tasks/after-planet` with `lessonId`; the parent confirms it like
  every home task. Readers do not get `mission` with the lesson.
- A lesson with a ready video and no questions is shown to children and finished by
  `POST /children/:id/faith/lesson/complete` (or `/character/`): `child-dashboard.md`.

### Editing before it is published

What waits for the reviewer can still change. The form calls `PATCH /content/:id/withdraw` with the
first change that is saved, not when it opens (`content-review.md`), so the reviewer never approves
words that changed under them. The author then sends it to review again.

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

Ola's Story form has five steps: Story, Challenge, Task, Outcomes, Preview (frames 576-235676
and 576-235879). Steps 1 and 3 are below; steps 2, 4 and 5 and "Send to review" are in
`story-package.md`.

**Step 1 · Story** saves the story itself (`POST`/`PATCH /api/v1/content`):

| Field                   | Value                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`                  | `"story"`                                                                                                                                                |
| `title`, `arabic.title` | the story title in English and Arabic                                                                                                                    |
| `domain`, `pillars`     | `"future_skills"`: every story is on the Story planet                                                                                                    |
| `ageBands`              | one, several or all; the story task has the same ones. `ageBand` becomes the first                                                                       |
| `levels`                | one, several or all, and needed for review: children only get the stories of their level ([planet-order.md](planet-order.md)). `level` becomes the first |
| `estimatedMinutes`      | not required for a story: Ola's form does not ask for it                                                                                                 |

The story video, required before review, uses the same `PUT /api/v1/content/:id/video` as Faith and Manners, now
also for a story. A ready video counts as the story's video (the `video_missing` check).

**Step 3 · Task** saves two tasks and links them with the existing package,
`PUT /api/v1/stories/:id/task`:

- **The story task**: a task (`type: "task"`) on `future_skills` plus the competencies chosen,
  with `daily: false` and `taskDate: null`. The child gets it when they finish the story, even
  with three tasks open, and it stays open as long as the story is published and active. It is the
  package's `taskId`.
- **The second task** (optional): a task on the planet and day the author chose, like any dated
  task. **New:** the package's `secondTaskId` (an id or `null`) links it to the story. Turning it
  off sends `null` and archives that task (`DELETE /api/v1/content/:id`). The second task must be
  another task. `GET /stories/:id/task` returns `secondTaskId` too.

Saving the package still replaces the whole package, so the screens send back the challenge and the
outcomes of steps 2 and 4 with it (`story-package.md`).

## Open questions

1. **Qussai: one item in two languages.** `language` stays required and the screens send `"en"`. Should a
   two-language item get its own value, such as `"both"`?
2. **Ola: tasks with a time of day.** The story's task says "Opens at 6:00 in the child's time
   zone"; the plain task does not. Until then a task opens at the start of the family's day.
3. **Children's screens:** tasks show the app's language; lessons and stories still show only the
   English title. Showing the Arabic side in the
   child's app language is a later step.
4. **Children's planets:** the Faith and Manners planets play the lesson's video (v1.4) but do not show
   its Faith or Manners card. A story's challenge still comes after its video, not inside it. Both are
   later steps.
5. **Ola: Faith sources.** The design shows only "Hadith". The list is Quran and Hadith until Ola
   says otherwise.
6. **Story steps 2, 4 and 5.** Ola drew them (Building a Story, 233-243391); what they add to the
   package, and "Send to review" for a story, are in `story-package.md`.
7. **Ola: a story with no video.** Step 1 has no story text and the video is optional, but the Story
   planet only lists stories with a video. What does the child see without one?
8. **Qussai: the story task is a task with no date.** A task with no date can still be picked
   as a daily task (as before). Should a package's task be kept out of the daily picker?
