# Add content contract: missions (v1.0)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed on 2026-12-19, waiting for Qussai.
- Design: tibyan v2, "content admin" · 16 · Add content (`/admin/content/new`): Choose type and Mission.
- The type list has the six types of the Content page: Task, Faith, Manners, Story, Quran and
  Arabic (Mohammad). Task is the mission this page saves as `type: "task"`.
- Code: `apps/api/src/Models/Content.js`, `apps/api/src/validations/contentValidation.js`,
  `apps/api/src/content/contentProblems.js`, `apps/api/src/tasks/missionSchedule.js`.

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

## Open questions

1. **Qussai: one item in two languages.** `language` stays required and the screens send `"en"`. Should a
   two-language item get its own value, such as `"both"`?
2. **Ola: missions with a time of day.** The story's mission says "Opens at 6:00 in the child's time
   zone"; the plain mission does not. Until then a mission opens at the start of the family's day.
3. **Children's screens:** they still show only the English side. Showing the Arabic side in the
   child's app language is a later step.
