# Content list contract (v1.2)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/features/content/controllers/contentController.js`, `apps/api/src/features/content/services/contentCode.js`,
  `apps/api/src/features/content/validation/contentValidation.js`.

The content admin's Content page (tibyan v2, "content admin" · Content dashboard) shows a readable
code under each title, such as "CW-0124". It searches by title or code, filters by level,
competency and when the content was last edited, and lists the newest edit first.

## The code

Every content item the API returns has `code`.

```json
{ "code": "CW-0124" }
```

- The API makes it when content is first created: `CW-` and a number with at least 4 digits, one
  higher each time.
- It never changes, and every version of a piece of content has the same one.
- A request that sends `code` is refused with 400.
- Content from before codes gets one from `scripts/backfill-content-codes.js`, oldest first. Until
  that runs, older content has no `code`.

## New options of `GET /api/v1/content`

All of them can be left out, so nothing that calls the list today changes.

| Option             | Values                                                   | What it does                                            |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------- |
| `search`           | 1 to 100 characters                                      | Titles that have the words (any case), or the code      |
| `level`            | `beginner`, `intermediate`, `advanced`                   | Only that level                                         |
| `domains`          | 1 to 5 domains, with commas: `faith,character`           | Content in any of them (not together with `domain`)     |
| `statuses`         | statuses, with commas: `published,in_review`             | Content in any of them (not together with `status`)     |
| `family`           | `true`, `false`                                          | `true`: only family tasks (on no planet); `false`: none |
| `pillar`           | `faith`, `quran`, `arabic`, `character`, `future_skills` | Content with that competency (pillar)                   |
| `editedWithinDays` | `1`, `7`, `30`                                           | Edited in the last day, 7 days or 30 days               |
| `sort`             | `created` (default), `edited`                            | `edited` lists the newest edit first                    |

Planets Content (v1.1) asks for `domains=faith,character`: the Faith and Manners planets together.

The Content page (Mohammad, 2026-12-21) asks for `statuses=published,in_review,approved,rejected` and
names them Published, Pending (in review, or approved and waiting for its day) and Declined, with the
reviewer's note. Drafts stay on Drafts. Pending and Declined rows have Edit; a published row shows a
lock (`content-review.md`, Taking content back).

A wrong value is refused with 400. Families and teachers still see only published content, whatever
they ask for.

## A task's story (v1.2)

For the content team, each task in the list also has `story`: the story it belongs
to, or `null`. `after` is `true` for the task the child gets after the story, `false` for the
story's second task. Families and teachers never get `story`.

```json
{ "type": "task", "story": { "id": "…", "title": "The dinner table", "after": true } }
```

## A task's plan (2026-12-21)

For the content team, a task also has `ageBands`, `taskDates`, `starter` and `link`
(`content-add.md`). `ageBand=` finds a task when any of its age bands matches. `GET /content/planets`
gives each item `playable`: whether a child can open it, so a task can be related to it.

## Open questions

1. Ola's other pages show other prefixes (`CP-` planet content, `MS-` missions, `ST-` stories). This
   version uses `CW-` for everything, as the Content page does. Ola and Qussai to confirm.
2. The screen shows the levels as Beginner, Intermediate and Advanced (Mohammad, 2026-12-21). Ola drew
   L1, L2 and L3: her design needs the change.
