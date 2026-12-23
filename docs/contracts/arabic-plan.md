# Arabic plan contract (v2.0)

- Owners: Mousa (the API and the screen).
- Status: proposed, for Qussai to agree.
- Design: none from Ola yet; the screen follows the content admin's pages.
- Code: `apps/api/src/arabic/arabicPlan.js`, `apps/api/src/controllers/arabicPlanController.js`,
  `apps/api/src/Models/ArabicPlan.js`.

The content admin's Arabic plan of each level, as the Quran plan (`/content/quran-plans/:level`,
[child-level.md](child-level.md)). Each level has a stage: beginner letters, intermediate words,
advanced sentences. The plan is a list of days (2026-12-23): each day is the stage's items the
child learns that day, in order.
Only the app's own items can be chosen (`packages/contracts/data/arabic_items.json`): each has its
recordings and its AI check. A level without a plan learns every item of its stage, as before: 3
letters, 5 words or 5 sentences a day.

Every route is for the content team (`content_admin`, `platform_admin`). A plan is saved at once,
with no review: its items are already the app's own. Saving and clearing write an audit event
(`arabic_plan.saved`, `arabic_plan.cleared`).

## Routes

| Route                                        | Body                | Answer                    |
| -------------------------------------------- | ------------------- | ------------------------- |
| `GET /api/v1/content/arabic-plans`           | none                | `plans`: the three levels |
| `PUT /api/v1/content/arabic-plans/:level`    | `{ "days": [...] }` | `plan`: the level's plan  |
| `DELETE /api/v1/content/arabic-plans/:level` | none                | `plan`, with `days: null` |

- `:level` is `beginner`, `intermediate` or `advanced`; any other word is a 404.
- `days`: 1 to 365 days, in order; each day 1 to 10 codes of the level's stage, in the order the
  child learns them. Each code once in the plan, and 3 at least, because a question offers three
  letters, or three words for a gap. Another stage's code, a code twice, an empty day or an unknown
  code is a 400.

## A plan

```json
{
  "level": "beginner",
  "stage": "letters",
  "days": [["L-BA", "L-TA"], ["L-THA"]],
  "updatedAt": "2026-12-20T10:00:00.000Z",
  "options": [{ "code": "L-ALIF", "text": "ا", "meaning": { "ar": "ألف", "en": "Alif" } }]
}
```

- `days` is null where the level has no plan.
- `options` (in `GET` only): every item of the stage, in the app's order, to choose from. `text` is
  the letter, the word or the sentence. `meaning` is the letter's name, the word's meaning or the
  sentence's English (`ar` is null for a sentence).

## Where the content admin sees the lessons

Planets Content shows each level's items in the plan's order ([planet-order.md](planet-order.md)).
Moving one there saves the level's plan in the new order: each day keeps its number of items. The items are not
copied into `Content`: a copy could be edited without changing what children get.

## What follows the plan

- The child's day (`GET /children/:id/arabic/today`): the plan's first day with items not finished
  before today, without the finished ones. So a day left unfinished goes on the next day before
  the plan's next day. Each question offers three choices: the item's own and two of the day's (on
  a day with fewer than three items, the plan's items next to it).
- The day's Arabic task counts the items of that day. A calendar day counts for the streak when the
  child finished as many items as the stage's shortest planned day (its last day left out).
- The progress (`GET /children/:id/arabic/progress`): `items` and `done` count the plan's items.
- The teacher's level-up (`level-up?track=arabic`): `required` is the plan's number of items.
- The child's level bar (`xpNeeded`, [child-level.md](child-level.md)): 5 XP for each of them.

Items done before a plan changed stay done; only the plan's items count. Plans saved before
2026-12-23 (a list of items) are cut into days of 3 letters or 5 words or sentences by
`apps/api/scripts/migrate-plans-to-days.js`.
