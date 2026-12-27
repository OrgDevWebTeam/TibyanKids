# Story package contract (v1.0)

- Owners: Mousa (the API and the screens), Ola (the design).
- Status: proposed, waiting for Qussai.
- Code: `apps/api/src/features/tasks/models/StoryTask.js`, `apps/api/src/features/tasks/validation/storyValidation.js`
  (`savePackageSchema`), `apps/api/src/features/tasks/services/storyTaskService.js` (`saveDraftPackage`),
  `apps/api/src/features/tasks/services/storySubmission.js`, `apps/api/src/features/tasks/controllers/storyController.js`.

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

Each outcome counts toward one competency or several: Arabic, Quran, Faith or Manners (Mohammad,
2026-12-25). A story with a task needs at least one outcome; a story without one needs none. `outcomes` stays a list of sentences, so the child's screens are unchanged. **New:**

| Field                 | Rule                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `outcomeCompetencies` | one list per outcome, same order: `arabic`, `quran`, `faith`, `character`; `[]` while not chosen |

- `character` is Manners, as the planets' pillars name it.
- It may be shorter than `outcomes` (older clients send none), never longer (400). One name, or `null`, in place of a
  list is still taken; the answer always has lists.
- `GET /stories/:id/task` for the content team returns it; older packages give `[]`.

### What parents read (Mohammad, 2026-12-25)

The outcomes are what the author tells the **parents** about the story. They are on the story itself
too: `outcomes` and, in the same order, `arabic.outcomes` (`""` for one not written yet) on
`POST`/`PATCH /content`. The reviewer reads and corrects them as `outcome.0`, `outcome.1` … in
`PATCH /content/:id/texts`.

The rows of `GET /children/:id/tasks` and the week's overview have them under the story's task:

```json
"story": {
  "title": { "en": "The lost lantern", "ar": "…" },
  "notes": [{ "en": "Asia gives back what is not hers.", "ar": "…" }]
}
```

`story` is null for any other task. The separate "suggestion for parents" of a story is gone; a family
task is still one (`content-add.md`).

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

| `part`    | `code`                                | When                                       |
| --------- | ------------------------------------- | ------------------------------------------ |
| `story`   | `arabic_title_missing`                | the story has no Arabic title              |
| `story`   | `video_missing`                       | no video, or one that is not ready to play |
| `story`   | `outcome_arabic_missing`              | an outcome without its Arabic              |
| `mission` | the mission codes of `content-add.md` | **except `task_date_missing`**: see below  |
| `second`  | the mission codes of `content-add.md` | including `task_date_missing`              |
| `package` | `outcome_missing`                     | the story has a task and no outcome        |
| `package` | `outcome_competency_missing`          | an outcome with no competency chosen       |
| `package` | `challenge_arabic_missing`            | a challenge without its Arabic question    |
| `package` | `challenge_arabic_choice_missing`     | a choice without its Arabic text           |
| `package` | `challenge_answer_missing`            | a challenge with no correct answer marked  |

The story mission is given out when the child finishes the story, so it has no day of its own (as
`content-add.md` says). That is why the normal `PATCH /content/:id/submit-review` cannot send it,
and why this route exists. Since 2026-12-25 the video is needed to send, not only to publish.

## Writing the steps in any order (Mohammad, 2026-12-25)

The author moves between the steps with nothing filled in; only sending to review waits for everything.
`PUT /stories/:id/task` therefore takes `taskId: null` and keeps the challenge and the outcomes. The key
must be sent, because saving replaces the draft.

## A story without a task (Mohammad, 2026-12-25)

The task is optional ("Add a task" on step 3, off at first). Without one:

- the story needs no outcomes, and is sent and published with its package (`taskId: null`);
- a child who finishes it gets no task, not even one chosen by the rules;
- `GET /stories/:id/task` gives `task: null`.

Turning the task off after it was saved archives it. The second task is part of the task, so it goes too.

## Open questions

1. **Qussai: reviewing a story as one.** The reviewer still approves or rejects the story and its
   missions one by one in the review queue. Should the review screens show them together?
2. **Qussai: publishing.** Ola's forms give the story and its mission no competency ids, so a story made
   there could not be published, and its package never was. Since 2026-12-25 a story of the Story planet needs neither, a package whose story and mission have no ids needs them on the same planet, and the
   package is published by itself once its story and its mission both are. Is that right?
3. **Children's screens:** the child can now be told which choice is right, and read the Arabic
   side. Whether and how is a later step for the children's screens; until then `answer` stays
   with the content team.
4. **Vocabulary:** the package keeps its vocabulary list, which no step of Ola's shows.
