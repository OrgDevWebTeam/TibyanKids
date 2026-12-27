# Story Tasks (FR-STORY-001, FR-STORY-002, FR-FAM-001, API-006)

Date: 2026-11-24
Status: working. A content admin links a story to its family task in a package and publishes it once it is complete. A child who finishes the story receives that task.

## What it is

Before this, finishing a story gave the family a task picked by a rule that looks at the child's growth. Nothing said "this story goes with that task". A **story task package** adds that link, plus what the story teaches: its learning outcomes, its vocabulary and a decision challenge. It is the CRS "StoryTask" entity.

| CRS requirement | What it says                                                                                               | Where it is built                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| FR-STORY-001    | A Content Admin converts a story into a task package. It cannot publish without its mappings and approvals | `StoryTask`, `packageProblems`, `saveDraftPackage`, `publishPackage`                                 |
| FR-STORY-002    | A child finishes a story and receives a real-life task in one journey                                      | `POST /children/:id/stories/:storyId/complete` (the challenge is not recorded yet, see below)        |
| FR-FAM-001      | A lesson or story can assign a family task linked to a competency                                          | `assignLinkedTask` in `taskService.js`, with the rules of `selectTask` as the fallback               |
| API-006         | `/content` and `/stories/{id}/task`. Published and age-eligible only for the child                         | `GET /stories/:id/task`, `GET /content?childId=` and `GET /content/:id?childId=`, `eligibleForChild` |

## The package

One `StoryTask` record per story.

| Field                                     | What it holds                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `storyId`                                 | The story (a `Content` of type `story`). It never changes. One package per story                                                              |
| `taskId`                                  | The task the child gets (a `Content` of type `task`). It can change while the package is a draft, and be `null`: a story may come without one |
| `outcomes`                                | What the parents should know about the story, shown under its task: one short sentence each (at most 10, 200 characters each)                 |
| `vocabulary`                              | Words the story teaches: a `word` and a `meaning` (at most 30, each word once)                                                                |
| `challenge`                               | A question (`prompt`) with two to four choices (`options`). **No correct answer is stored**                                                   |
| `status`                                  | `draft`, `published` or `archived`                                                                                                            |
| `createdBy`, `publishedBy`, `publishedAt` | Who made it, who published it, and when                                                                                                       |

The story asset in the CRS is the story `Content` itself, so it has no field of its own. One task can serve several stories.

## The rules

All of them are in `src/features/tasks/services/contentLinking.js`, as plain functions without a database. The CRS gives no numbers, so these are the project's chosen starting rules.

**A package may be published only if `packageProblems` finds nothing wrong:**

| Rule                                                                                                           | Message when it fails                       |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| The story exists, is of type `story` and is published                                                          | "The story must be published" (and similar) |
| The task exists, is of type `task` and is published (a published task has already been approved by a reviewer) | "The task must be published and approved"   |
| The task is for every age band of the story                                                                    | "They must be for the same age band"        |
| Same language                                                                                                  | "They must be in the same language"         |
| At least one competency in common                                                                              | "They must share at least one competency"   |
| At least one outcome with real text                                                                            | "Add at least one learning outcome"         |

A package whose author gave the story no task (`taskId: null`) needs only the first rule. The child then gets no task for that story, not even one chosen by the rules of `selectTask`.

It returns **all** the problems at once, so the admin can fix them in one go.

**Content is suitable for a child (`eligibleForChild`)** when it is published and its age band is the child's age band. The language is not checked: a child may learn Arabic content with another home language.

## How it works

**For the content team**

1. The admin saves the package as a draft (`PUT`). Saving again replaces the draft, and anything left out is cleared. The story may still be a draft at this point.
2. When the story and the task are published and approved, the admin publishes the package (`PATCH .../publish`). If anything is missing, nothing changes and the answer lists the problems.
3. A published package cannot be edited or published again.

**For the family**

1. The parent says the child finished a story (`POST /children/:id/stories/:storyId/complete`). The story is saved as the child's progress, with no score.
2. The hook on `Progress` records the growth evidence, then asks for a task (FR-FAM-001):
   - A story with a **published package** gives the task the package links to, with the reason `RULE_STORY_LINK`.
   - Anything else, or a link that cannot be used, gets the task that `selectTask` chooses, exactly as before.
3. A link cannot be used when the task is no longer published, no longer suits the child, or the child already got it from this story. The limit of open tasks does not apply to it.
4. The task appears in `GET /children/:id/tasks`, and the parent observes it as described in `family-loop.md`.

## The endpoints

| Endpoint                                              | Who                                                                      | What it does                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `PUT /api/v1/stories/:id/task`                        | Content admin, platform admin                                            | Creates the draft (201) or replaces it (200)                                           |
| `PATCH /api/v1/stories/:id/task/publish`              | Content admin, platform admin                                            | Publishes the package, or answers 409 with the list of problems                        |
| `GET /api/v1/stories/:id/task`                        | A parent (with `?childId=`), and content admin, reviewer, platform admin | A parent gets the task for that child. The content team gets the package in any status |
| `POST /api/v1/children/:id/stories/:storyId/complete` | A parent, for their own child                                            | Completes the story, and returns the task that came with it                            |

### Save a package: `PUT /api/v1/stories/:id/task`

```json
{
  "taskId": "...",
  "outcomes": ["The child can explain why telling the truth matters"],
  "vocabulary": [{ "word": "truthful", "meaning": "someone who says what is real" }],
  "challenge": {
    "prompt": "Your friend broke the cup. What do you do?",
    "options": [{ "text": "Say it was me" }, { "text": "Say nothing" }]
  }
}
```

Only `taskId` is required (`null` for a story with no task). Any other field, such as `status`, `createdBy` or `storyId`, is refused with 400, and so is a correct-answer flag on the challenge. The story comes from the URL and the author from the login.

### Publish: `PATCH /api/v1/stories/:id/task/publish`

When the package is not ready:

```json
{
  "status": "fail",
  "message": "The package cannot be published yet",
  "problems": ["The story must be published", "Add at least one learning outcome"]
}
```

### The task of a story: `GET /api/v1/stories/:id/task?childId=...`

A parent must say which child it is for. The child decides the age band. The answer is the story, the task, the outcomes, the vocabulary and the challenge (the question and the choices). It never contains the author, the status or any dates. It is a 404 when there is no published package, or the child's age band does not suit it, with the same answer for both.

### Complete a story: `POST /api/v1/children/:id/stories/:storyId/complete`

No body. The first call answers 201, and repeating it answers 200 with the same result and changes nothing.

```json
{
  "status": "success",
  "created": true,
  "progress": { "id": "...", "storyId": "...", "status": "completed", "completedAt": "..." },
  "task": {
    "assignmentId": "...",
    "expiresAt": "...",
    "reasonRule": "RULE_STORY_LINK",
    "task": {
      "id": "...",
      "title": "...",
      "description": "...",
      "estimatedMinutes": 8,
      "domain": "character",
      "level": 3
    }
  }
}
```

`task` is `null` when no task could be given, for example when the story comes without one.

### Content for a child: `GET /api/v1/content?childId=...`

The content list was already limited to published content for a parent, but it showed every age band. A parent can now add `?childId=` (a child of their own family) to the list, or to one item (`GET /api/v1/content/:id?childId=...`), and then only gets content of **that child's age band**.

- Without `childId`, nothing changes.
- It combines with the other filters and with paging. Asking for another `ageBand` as well gives an empty list.
- For one item, content of another age band, or content that is not published, is a 404, the same as content that does not exist.
- Another family's child is a 404 and is written to the audit log. A bad id is a 400.
- The content team cannot use it (400). They filter with `ageBand`, and they see every status.

### Errors

| Status | When                                                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Invalid input: an extra field, a bad id, a challenge with the wrong number of options, a score in the completion body, a parent without `?childId=` |
| 401    | Not signed in                                                                                                                                       |
| 403    | The wrong role, or (for completion) the child has no active consent                                                                                 |
| 404    | The story, the package or the child does not exist, or belongs to another family, or the story does not suit the child                              |
| 409    | The package is not ready (with the list), is already published, is archived, or already exists                                                      |

## Security and privacy

- **Family scoping (SEC-002).** A parent reaches a story's task or completes a story only for a child of their own family. Another family's child gives 404 and is written to the audit log as `access.denied`.
- **No score from a client.** Completing a story takes an empty body. Only taking part is proven, so a parent cannot raise the Growth Map by sending a high score.
- **No answers to leak.** The challenge stores a question and choices, never a correct answer, so a child's app cannot read one.
- **Consent.** Completing a story needs a child with active consent, like a recording. Reading a task needs none, because a task is content and not child data.
- **Audit (SEC-007).** Creating, replacing and publishing a package each write a `content.created`, `content.updated` or `content.published` event with the target type `StoryTask`, in the same transaction as the change.
- **Nothing half-saved.** If the audit event cannot be written, the package is not published.
- **Never blocks the child.** If linking fails, the child's progress is still saved and the failure is logged with ids only.

## Decisions to confirm with the PM

1. A story links to **one** task.
2. The package needs **no separate reviewer approval**: the story and the task are already approved through the content workflow, and the package may be published only when both are published.
3. **A published package cannot be edited.** Changing a live package would need versions or an archive step.
4. A completed story carries **no score**, so it counts as "partly met" evidence. Should it count for more?
5. The **language** is not part of "suitable for a child".
6. **Reading a task needs no consent**, completing a story does.
7. Outcomes are plain text, each with one or several of the four competencies (`outcomeCompetencies`).

## Where it differs from the CRS

- **The challenge is stored, not answered.** FR-STORY-002 says the child answers a decision challenge. The package stores the question and its choices, but nothing records a child's answer yet.
- **Who completes the story.** The CRS names the Child. No child sign-in exists, so a parent completes the story for the child.
- **FR-STORY-003** (a public story entry point that deep-links into a task) is not built.

## Files and tests

Files: `src/features/tasks/services/contentLinking.js`, `src/features/tasks/models/StoryTask.js`, `src/features/tasks/validation/storyValidation.js`, `src/features/tasks/services/storyTaskService.js`, `src/features/tasks/controllers/storyController.js`, `src/features/tasks/routes/storyRoutes.js`, `src/shared/security/findChildInFamily.js`. Changed: `src/features/tasks/services/taskService.js` (the linked task and the shared open-tasks check), `src/features/children/routes/childrenRoutes.js` and `src/app.js` (the new routes), and `src/features/content/controllers/contentController.js`, `src/features/content/routes/contentRoutes.js` and `src/features/content/validation/contentValidation.js` (`?childId=` on the content list).

Tests: `tests/features/tasks/contentLinking.test.js`, `tests/features/tasks/storyTask.test.js`, `tests/features/tasks/story-validation.test.js`, `tests/features/tasks/storyTaskService.test.js`, `tests/features/tasks/stories.test.js`, `tests/features/tasks/storyLinkAssign.test.js`, `tests/features/tasks/story-completion.test.js`, `tests/features/content/content-age.test.js`.

## Not built yet

- Recording a child's answer to the decision challenge.
- Editing or versioning a published package, and archiving one through the API.
- A child's own sign-in.
- The public story entry point (FR-STORY-003).
- A task's instructions and parent prompt (see `data-dictionary.md`).
