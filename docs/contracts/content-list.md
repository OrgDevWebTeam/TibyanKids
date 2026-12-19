# Content list contract (v1.2)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/controllers/contentController.js`, `apps/api/src/content/contentCode.js`,
  `apps/api/src/validations/contentValidation.js`.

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

| Option             | Values                                                   | What it does                                        |
| ------------------ | -------------------------------------------------------- | --------------------------------------------------- |
| `search`           | 1 to 100 characters                                      | Titles that have the words (any case), or the code  |
| `level`            | `beginner`, `intermediate`, `advanced`                   | Only that level                                     |
| `domains`          | 1 to 5 domains, with commas: `faith,character`           | Content in any of them (not together with `domain`) |
| `pillar`           | `faith`, `quran`, `arabic`, `character`, `future_skills` | Content with that competency (pillar)               |
| `editedWithinDays` | `1`, `7`, `30`                                           | Edited in the last day, 7 days or 30 days           |
| `sort`             | `created` (default), `edited`                            | `edited` lists the newest edit first                |

Planets Content (v1.1) asks for `domains=faith,character`: the Faith and Manners planets together.

A wrong value is refused with 400. Families and teachers still see only published content, whatever
they ask for.

## A mission's story (v1.2)

For the content team (Missions page), each task in the list also has `story`: the story it belongs
to, or `null`. `after` is `true` for the mission the child gets after the story, `false` for the
story's second mission. Families and teachers never get `story`.

```json
{ "type": "task", "story": { "id": "…", "title": "The dinner table", "after": true } }
```

## Open questions

1. Ola's other pages show other prefixes (`CP-` planet content, `MS-` missions, `ST-` stories). This
   version uses `CW-` for everything, as the Content page does. Ola and Qussai to confirm.
2. The screen shows the levels as L1, L2 and L3 (1 beginner, 2 intermediate, 3 advanced), as Ola
   drew them. The API keeps the names.
