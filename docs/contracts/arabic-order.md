# Arabic order contract (v3.0)

- Owners: Mousa (the API and the screen).
- Status: proposed, for Qussai to agree. It replaces the Arabic plan (Mohammad, 2026-12-25): the days are
  not planned any more.
- Code: `apps/api/src/features/arabic/services/arabicOrder.js`, `apps/api/src/features/arabic/controllers/arabicOrderController.js`,
  `apps/api/src/features/arabic/models/ArabicPlan.js`.

Each level of the Arabic planet has a stage: beginner letters, intermediate words, advanced sentences. A
level teaches **every** item of its stage that is ready, the app's and the content admin's
([arabic-items.md](arabic-items.md)): in sets of 3 letters, or 5 words or sentences. The content admin changes
only their order, by dragging them on Planets Content ([planet-order.md](planet-order.md)).

## Routes

For the content team (`content_admin`, `platform_admin`). An order is saved at once, with no review, and
writes the audit event `planet_order.saved` (`meta.field`: `arabic beginner`).

| Route                                            | Body                 | Answer                     |
| ------------------------------------------------ | -------------------- | -------------------------- |
| `GET /api/v1/content/arabic-levels`              | none                 | `levels`: the three levels |
| `PUT /api/v1/content/arabic-levels/:level/order` | `{ "items": [...] }` | `level`, in its new order  |

- `:level` is `beginner`, `intermediate` or `advanced`; any other word is a 404.
- `items`: the code of every item of the level, each once. 409 when the level's items have changed since:
  load them again. An item twice, or something that is not a code, is a 400.

```json
{
  "level": "beginner",
  "stage": "letters",
  "items": [{ "code": "L-ALIF", "text": "ا", "meaning": { "ar": "ألف", "en": "Alif" } }]
}
```

`text` is the letter, the word or the sentence. `meaning` is the letter's name, the word's meaning or the
sentence's English (`ar` is null for a sentence).

An item added later comes after the others. A plan saved before 2026-12-25 counts as an order: its items
first, in the plan's order, then the ones it left out.

## What follows the order

- The child's next set (`GET /children/:id/arabic/today`): the first set of the order with an unfinished item,
  whole, each item with `finished`. The next set comes as soon as one is finished, also on the same day
  (Mohammad, 2026-12-26); `items` is empty when the level is all done. The day's task is one set. Each question offers three choices: the item's own and two of
  the set's (in a set with fewer than three items, those next to it).
- The progress (`GET /children/:id/arabic/progress`), the teacher's level-up
  (`level-up?track=arabic`, `required`) and the child's level bar (`xpNeeded`,
  [child-level.md](child-level.md)) count every item of the stage. So a new item adds one to finish.
