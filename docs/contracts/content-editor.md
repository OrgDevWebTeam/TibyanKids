# Content editor contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: proposed on 2026-12-13, waiting for Qussai.
- Code: `apps/api/src/Models/Content.js`, `apps/api/src/validations/contentValidation.js`.

The extra fields of the content editor. `POST /api/v1/content` and `PATCH /api/v1/content/:id` accept
them, and the content routes return them.

```json
{
  "domain": "character",
  "pillars": ["character", "faith"],
  "outcomes": ["Explain why we return things that are not ours"],
  "challenge": { "type": "honest_action", "question": "What should Sham do with the lantern?" },
  "taskText": "Return something you borrowed and say thank you",
  "taskDate": "2026-12-20"
}
```

| Field       | Rules                                                                                 |
| ----------- | ------------------------------------------------------------------------------------- |
| `pillars`   | 1 to 5 domains, each once. Must include `domain`. Left out on create: only `domain`   |
| `outcomes`  | At most 10, each up to 200 characters                                                 |
| `challenge` | `type` is a code (small letters, digits, `_`). `question` is up to 300 characters     |
| `taskText`  | Up to 500 characters. The design calls it "Mission"                                   |
| `taskDate`  | A real day, `YYYY-MM-DD`, with no time. The app works out the name of the day from it |

All are optional. `null` empties `challenge`, `taskText` and `taskDate`, and `[]` empties `outcomes`.
A new version copies them all.

## Decisions

1. **`domain` stays the main one.** The planner, the growth map and the filter use only `domain`. The
   design shows it too ("Domain: Manners").
2. **Changing only `domain`** replaces the old main domain in `pillars`.
3. **A `quran` or `faith` pillar always needs a review,** even when the main domain is another one.
4. **Parents, teachers and children never get `taskText` and `taskDate`.** Nothing holds the task back
   until its day yet.

## Open questions

1. **Ola: the list of challenge types.** The design shows only "Choose the honest action". Until then
   the API checks only the shape of the code.
2. **Ola: which content types need outcomes and a challenge?** The design marks both as required, but
   activities and Quran tasks may not have them. The API does not require them yet.
3. **Maya: a story package has its own outcomes and challenge** (`apps/api/docs/story-tasks.md`).
   For a story, choose one place, so they are not written twice. The quiz questions of the learning
   material (`material`) are something else.
