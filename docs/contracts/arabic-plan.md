# Arabic plan contract (v1.0)

- Owners: Mousa (the API and the screen).
- Status: proposed, for Qussai to agree.
- Design: none from Ola yet; the screen follows the content admin's pages.
- Code: `apps/api/src/arabic/arabicPlan.js`, `apps/api/src/controllers/arabicPlanController.js`,
  `apps/api/src/Models/ArabicPlan.js`.

The content admin's Arabic plan of each level, as the Quran plan (`/content/quran-plans/:level`,
[child-level.md](child-level.md)). Each level has a stage: beginner letters, intermediate words,
advanced sentences. The plan is which of the stage's items the child learns, and in what order.
Only the app's own items can be chosen (`packages/contracts/data/arabic_items.json`): each has its
recordings and its AI check. A level without a plan learns every item of its stage, as before.

Every route is for the content team (`content_admin`, `platform_admin`). A plan is saved at once,
with no review: its items are already the app's own. Saving and clearing write an audit event
(`arabic_plan.saved`, `arabic_plan.cleared`).

## Routes

| Route                                        | Body                 | Answer                     |
| -------------------------------------------- | -------------------- | -------------------------- |
| `GET /api/v1/content/arabic-plans`           | none                 | `plans`: the three levels  |
| `PUT /api/v1/content/arabic-plans/:level`    | `{ "items": [...] }` | `plan`: the level's plan   |
| `DELETE /api/v1/content/arabic-plans/:level` | none                 | `plan`, with `items: null` |

- `:level` is `beginner`, `intermediate` or `advanced`; any other word is a 404.
- `items`: 3 to 100 codes of the level's stage, each once, in the order the child learns them.
  Three at least, because a day's question offers three letters, or three words for a gap.
  Another stage's code, a code twice or an unknown code is a 400.

## A plan

```json
{
  "level": "beginner",
  "stage": "letters",
  "items": ["L-BA", "L-TA", "L-THA"],
  "updatedAt": "2026-12-20T10:00:00.000Z",
  "options": [{ "code": "L-ALIF", "text": "ا", "meaning": { "ar": "ألف", "en": "Alif" } }]
}
```

- `items` is null where the level has no plan.
- `options` (in `GET` only): every item of the stage, in the app's order, to choose from. `text` is
  the letter, the word or the sentence. `meaning` is the letter's name, the word's meaning or the
  sentence's English (`ar` is null for a sentence).

## Where the content admin sees the lessons

Planets Content shows each level's items in the plan's order ([planet-order.md](planet-order.md)).
Moving one there saves the level's plan, with every item it teaches in the new order. The items are not
copied into `Content`: a copy could be edited without changing what children get.

## What follows the plan

- The child's day (`GET /children/:id/arabic/today`): the next items of the plan, and the day's
  question choices among the plan's items.
- The progress (`GET /children/:id/arabic/progress`): `items` and `done` count the plan's items.
- The teacher's level-up (`level-up?track=arabic`): `required` is the plan's number of items.
- The child's level bar (`xpNeeded`, [child-level.md](child-level.md)): 5 XP for each of them.

Items done before a plan changed stay done; only the plan's items count.
