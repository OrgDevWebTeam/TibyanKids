# Content editor contract (v1.1)

- Owners: Mousa (the API), Osama (the screens), Ola (the design).
- Status: proposed on 2026-12-13, waiting for Qussai. v1.1 (2026-12-19) follows Ola's Content editor
  frame (119-4329): the challenge in Arabic too, with no kind, and the bin on the video.
- Code: `apps/api/src/features/content/models/Content.js`, `apps/api/src/features/content/validation/contentValidation.js`.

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

| Field       | Rules                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------ |
| `pillars`   | 1 to 5 domains, each once. Must include `domain`. Left out on create: only `domain`              |
| `outcomes`  | At most 10, each up to 200 characters                                                            |
| `challenge` | `question` is up to 300 characters. `type`, a code (small letters, digits, `_`), may be left out |
| `taskText`  | Up to 500 characters. The design calls it "Mission"                                              |
| `taskDate`  | A real day, `YYYY-MM-DD`, with no time. Several days: `taskDates` in `content-add.md`            |

All are optional. `null` empties `challenge`, `taskText` and `taskDate`, and `[]` empties `outcomes`.
A new version copies them all.

## v1.1: Ola's Content editor (119-4329)

Ola has drawn the editor for a story. The screen is `/admin/content/:id`; **Edit** on the Content page
opens it for stories, and the other kinds wait for their frames.

- **The challenge in both languages.** `arabic.challengeQuestion` (up to 300 characters, `null`
  empties it) is the Arabic side of `challenge.question`. Ola shows no kind, so `challenge.type` may
  be left out.
- **The story's challenge and outcomes are these fields,** on the story itself. The story package's
  own challenge is the child's decision with two to four choices, which this frame does not show.
  The package keeps its outcomes, vocabulary and challenge as they are when the editor saves the
  missions.
- **`DELETE /api/v1/content/:id/video`** (content team, draft or rejected stories and Faith and
  Manners lessons) takes the video off the draft: the bin on the video row. Its file stays, because a
  published version made from the same draft may still play it. Removing it twice is fine.
- **The Tags:** the age band, which the story's missions follow too, and the level. A story's level
  stays optional for now (open question 4). The editor leaves out "Estimated duration".
- **Only draft and rejected content can be changed.** Anything else opens read-only, until Ola draws
  what editing published content looks like (a new version).
- **Send to review stays off for a story,** as on Add content (`content-add.md`, "Stories").

## Decisions

1. **`domain` stays the main one.** The planner, the growth map and the filter use only `domain`. The
   design shows it too ("Domain: Manners").
2. **Changing only `domain`** replaces the old main domain in `pillars`.
3. **A `quran` or `faith` pillar always needs a review,** even when the main domain is another one.
4. **Parents, teachers and children never get `taskText` and `taskDate` from the content routes.** The
   child's task list gives the words, once the task's day has come.

## Open questions

1. **Ola: the list of challenge types.** The design shows only "Choose the honest action". Until then
   the API checks only the shape of the code.
2. **Ola: which content types need outcomes and a challenge?** The design marks both as required, but
   activities and Quran tasks may not have them. The API does not require them yet.
3. **Maya: a story package has its own outcomes and challenge** (`apps/api/docs/story-tasks.md`).
   For a story, choose one place, so they are not written twice. The quiz questions of the learning
   material (`material`) are something else.
4. **Ola: a story's level and time.** The editor shows "Level" and "Estimated duration: 15 min" for a
   story, but the Add story form asks for neither. Which is right?
5. **Qussai and Maya: sending a story to review.** A story needs taxonomy competencies to go to review,
   while the chips save planets; its mission has no day, which every mission needs; and the package
   needs a shared competency to be published. Until that is settled, a story stays a draft.
6. **Ola: the other kinds in the editor,** editing published content, and the editor on tablets and
   phones.
