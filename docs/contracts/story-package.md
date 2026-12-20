# Story package contract (v1.0)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/Models/StoryTask.js`, `apps/api/src/validations/storyValidation.js`
  (`savePackageSchema`), `apps/api/src/tasks/storyTaskService.js` (`saveDraftPackage`),
  `apps/api/src/tasks/storySubmission.js`, `apps/api/src/controllers/storyController.js`.

Ola's Building a Story (tibyan v2, "content admin" · 233-243391) has five steps: Story, Challenge,
Mission, Outcomes, Preview. Steps 1 and 3 are in `content-add.md` ("Stories"). This contract adds
what steps 2, 4 and 5 need. **Every change is an addition**: a client that sends the old body keeps
working, and older packages read back with empty values.

## Step 2 · Challenge (233-243934)

"Optional. Add one question in English and Arabic. The correct answer applies to both languages."
Two or three choices, one marked correct. `PUT /api/v1/stories/:id/task`, `challenge`:

| Field                  | Rule                                                      | New |
| ---------------------- | --------------------------------------------------------- | --- |
| `prompt`               | the English question, 1–300 characters                    |     |
| `arabicPrompt`         | the Arabic question, up to 300; empty or `null` = not yet | yes |
| `options[].text`       | the English choice, 1–120; 2 to 4 choices (Ola: up to 3)  |     |
| `options[].arabicText` | the same choice in Arabic, up to 120; may be empty        | yes |
| `answer`               | the index of the correct choice, or `null` = not yet      | yes |

- `answer` must be a whole number inside `options`, or the save gets a 400.
- **The answer is for the content team only.** `GET /stories/:id/task` for a parent or child
  returns the prompt and the choices (now with `arabicText`), never `answer`.
- Leaving `challenge` out still means "no challenge" (Ola's "Include a challenge" off).

## Step 4 · Outcomes (233-243885)

"What should the child learn? Connect every outcome to a competency: Arabic, Quran, Faith or
Manners." `outcomes` stays a list of sentences, so the child's screens are unchanged. **New:**

| Field                 | Rule                                                                           |
| --------------------- | ------------------------------------------------------------------------------ |
| `outcomeCompetencies` | one per outcome, same order: `arabic`, `quran`, `faith`, `character` or `null` |

- `character` is Manners, as the planets' pillars name it.
- It may be shorter than `outcomes` (older clients send none), never longer (400).
- `GET /stories/:id/task` for the content team returns it; older packages give `[]`.

## Step 5 · Send to review (233-244015, 233-244079, 436-167157)

**New:** `PATCH /api/v1/stories/:id/submit-review`, for content admins and platform admins. No body.

It sends the story, its story mission and its second mission (if any) to review together. The
story must be `draft` or `rejected`, otherwise 409. Each of the three that is `draft` or `rejected`
becomes `in_review` with `submittedAt`, an audit event `content.submitted` each, and one notice to
the reviewers for the story. A mission already in review stays as it is. The package stays a draft
until the story is published (`PATCH /stories/:id/task/publish`, unchanged).

**200**

```json
{ "status": "success", "story": { "id": "…", "status": "in_review", "submittedAt": "…" } }
```

**409** lists everything missing at once. `part` says which step fixes it:

```json
{
  "status": "fail",
  "message": "The story is not ready yet",
  "problems": [
    { "part": "second", "code": "task_date_missing", "field": "taskDate", "message": "…" }
  ]
}
```

| `part`    | `code`                                | When                                      |
| --------- | ------------------------------------- | ----------------------------------------- |
| `story`   | `arabic_title_missing`                | the story has no Arabic title             |
| `mission` | `mission_missing`                     | the story has no package or mission yet   |
| `mission` | the mission codes of `content-add.md` | **except `task_date_missing`**: see below |
| `second`  | the mission codes of `content-add.md` | including `task_date_missing`             |
| `package` | `outcome_missing`                     | no outcome written                        |
| `package` | `outcome_competency_missing`          | an outcome has no competency              |
| `package` | `challenge_arabic_missing`            | a challenge without its Arabic question   |
| `package` | `challenge_arabic_choice_missing`     | a choice without its Arabic text          |
| `package` | `challenge_answer_missing`            | a challenge with no correct answer marked |

The story mission is given out when the child finishes the story, so it has no day of its own (as
`content-add.md` says). That is why the normal `PATCH /content/:id/submit-review` cannot send it,
and why this route exists. The video is not needed to send; it is still needed to publish.

## Open questions

1. **Qussai: reviewing a story as one.** The reviewer still approves or rejects the story and its
   missions one by one in the review queue. Should the review screens show them together?
2. **Qussai: publishing.** `packageProblems` needs the story and its mission to share a
   competency id, but Ola's forms give neither of them competency ids: the story's competencies are
   its outcomes' (step 4) and the mission's are its pillars. Should publishing compare those?
3. **Children's screens:** the child can now be told which choice is right, and read the Arabic
   side. Whether and how is a later step for the children's screens; until then `answer` stays
   with the content team.
4. **Vocabulary:** the package keeps its vocabulary list, which no step of Ola's shows.
